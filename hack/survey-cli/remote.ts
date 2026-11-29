/**
 * 環境ごとの SURVEY_CONFIG とアンケート結果を GitHub・R2 で管理する。
 *
 * - 外部コマンドの出力や設定値は、例外に含めない。
 */
import { spawnSync } from "node:child_process"
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { idSchema } from "@/lib/api/contract/surveyPath"
import {
    INDEX_KEY,
    isVisible,
    parseSurveyIndex,
    parseSurveyResult,
    parseSurveyVisibility,
    resultKey,
    visibilityKey,
    type SurveyIndex,
    type SurveyResult,
} from "@/lib/survey/results/schema"
import type { VisibilityState } from "./lifecycle"
import type { SurveyEnv } from "./args"

// 配備スクリプトと同じ Git リモート解析・JSONC 解析を再利用する（宣言されていない jsonc-parser は使わない）。
// @ts-ignore JavaScript helper has no declaration file.
import { repositoryFromRemote } from "../../scripts/lib/github.mjs"
// @ts-ignore JavaScript helper has no declaration file.
import { parseJsonc } from "../../scripts/lib/jsonc.mjs"

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..")
const VARIABLE_NAME = "SURVEY_CONFIG"
const DATABASE_CONFIG = path.join(ROOT, "config", "wrangler.template.jsonc")
const SURVEY_RESULTS_BINDING = "SURVEY_RESULTS"
/** R2 のキー不存在応答を判定する文言。 */
const R2_KEY_MISSING_PHRASE = "The specified key does not exist"
const GITHUB_API_BASE = "https://api.github.com"
const GITHUB_API_VERSION = "2022-11-28"
const GITHUB_API_TIMEOUT_MS = 15_000

export type RemoteErrorKind =
    "auth" | "unavailable" | "parse" | "no-environment"

const ERROR_MESSAGES: Record<RemoteErrorKind, string> = {
    auth: "認証が必要です",
    unavailable: "外部サービスを利用できません",
    parse: "外部サービスの応答を読み取れません",
    "no-environment":
        "GitHub の環境が未作成か、権限が足りません。DEVELOP.md 6.2.1 の手順で環境を作り、gh auth status で権限を確かめてください",
}

export class RemoteError extends Error {
    constructor(public kind: RemoteErrorKind) {
        super(ERROR_MESSAGES[kind])
        this.name = "RemoteError"
    }
}

export type CommandResult = {
    status: number | null
    stdout: string
    stderr: string
}

export type CommandRunOptions = { env?: NodeJS.ProcessEnv }

export type RunCommand = (
    command: string,
    args: string[],
    input?: string,
    options?: CommandRunOptions,
) => CommandResult

export type SurveyRemote = {
    readConfigValue(env: SurveyEnv): Promise<string | undefined>
    writeConfigValue(env: SurveyEnv, value: string): Promise<void>
    deleteConfigValue(env: SurveyEnv): Promise<void>
    /** 目録。object が無ければ undefined。形式が不正なら RemoteError("parse") */
    readIndex(env: SurveyEnv): Promise<SurveyIndex | undefined>
    /** 可視フラグ。無ければ hidden、不正な形式なら invalid を返す。 */
    readVisibility(env: SurveyEnv, id: string): Promise<VisibilityState>
    /** 結果。object が無ければ undefined。形式が不正なら RemoteError("parse") */
    readResult(env: SurveyEnv, id: string): Promise<SurveyResult | undefined>
    /** 可視フラグだけを書き込む。 */
    writeVisibility(env: SurveyEnv, id: string, visible: boolean): Promise<void>
    listReleaseBranches(): Promise<{ name: string; committedAt: string }[]>
    startDeploy(ref: string): Promise<DeployStartResult>
}

export type DeployStartResult =
    { route: "token"; status: 204 } | { route: "gh" }

export type SurveyRemoteOptions = {
    run?: RunCommand
    repo?: string
    /** バケット名を読むデプロイ設定のテンプレート。省略時は `config/wrangler.template.jsonc` */
    bucketTemplatePath?: string
    accountId?: string
    env?: NodeJS.ProcessEnv
    deployToken?: string
    fetch?: typeof fetch
}

const validateRepository = (repo: string): string => {
    if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) {
        throw new RemoteError("parse")
    }
    return repo
}

const buildGithubApiUrl = (repo: string, endpoint: string): string =>
    `${GITHUB_API_BASE}/repos/${validateRepository(repo)}/${endpoint}`

const githubAuthHeaders = (token: string, post = false): HeadersInit => ({
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": GITHUB_API_VERSION,
    ...(post ? { "Content-Type": "application/json" } : {}),
})

const githubRequestOptions = (
    token: string,
    method: "GET" | "POST",
): RequestInit => ({
    method,
    headers: githubAuthHeaders(token, method === "POST"),
    redirect: "manual",
    signal: AbortSignal.timeout(GITHUB_API_TIMEOUT_MS),
})

const classifyGithubResponse = (
    response: Response,
    success: number | "any-2xx",
): void => {
    if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 404
    ) {
        throw new RemoteError("auth")
    }
    if (!response.ok) throw new RemoteError("unavailable")
    if (success === "any-2xx" || response.status === success) return
    if (response.status >= 200 && response.status < 300) {
        throw new RemoteError("parse")
    }
    throw new RemoteError("unavailable")
}

const requestGithub = async (
    fetcher: typeof fetch,
    url: string,
    init: RequestInit,
): Promise<Response> => {
    try {
        return await fetcher(url, init)
    } catch {
        throw new RemoteError("unavailable")
    }
}

const readGithubJson = async (response: Response): Promise<unknown> => {
    let body: string
    try {
        body = await response.text()
    } catch {
        throw new RemoteError("unavailable")
    }
    try {
        return JSON.parse(body)
    } catch {
        throw new RemoteError("parse")
    }
}

export const runLocal: RunCommand = (command, args, input, options) => {
    const env = { ...(options?.env ?? process.env) }
    delete env.SURVEY_DEPLOY_TOKEN
    const result = spawnSync(command, args, {
        cwd: ROOT,
        env,
        input,
        encoding: "utf8",
    })
    return {
        status: result.status,
        stdout: result.stdout ?? "",
        stderr: result.stderr ?? "",
    }
}

const isAuthFailure = (result: CommandResult): boolean =>
    /not logged in|authentication required|requires authentication|unauthorized|\b401\b|\b403\b|\bgh\s+auth\s+login\b|authentication token/i.test(
        result.stderr,
    )

const remoteErrorFor = (result: CommandResult): RemoteError =>
    new RemoteError(isAuthFailure(result) ? "auth" : "unavailable")

const parseSurveyBucket = (
    env: SurveyEnv,
    templatePath: string = DATABASE_CONFIG,
): string => {
    let bucket: string | undefined
    try {
        const config: {
            r2_buckets?: { binding?: string; bucket_name?: string }[]
        } = parseJsonc(readFileSync(templatePath, "utf8"))
        bucket = config.r2_buckets?.find(
            item =>
                item.binding === SURVEY_RESULTS_BINDING &&
                typeof item.bucket_name === "string" &&
                item.bucket_name.length > 0,
        )?.bucket_name
    } catch {
        throw new RemoteError("parse")
    }
    if (!bucket) throw new RemoteError("parse")
    return env === "develop" ? `${bucket}-develop` : bucket
}

const parseObject = <T>(
    body: unknown,
    parser: (input: unknown) => { ok: true; value: T } | { ok: false },
): T => {
    const parsed = parser(body)
    if (!parsed.ok) throw new RemoteError("parse")
    return parsed.value
}

const parseVariableValue = (output: string): string => {
    try {
        const parsed: unknown = JSON.parse(output)
        if (
            parsed !== null &&
            typeof parsed === "object" &&
            "value" in parsed &&
            typeof parsed.value === "string"
        ) {
            return parsed.value
        }
    } catch {
        // API 応答に含まれる値や解析例外をエラーへ含めない。
    }
    throw new RemoteError("parse")
}

const isValidIsoDate = (value: string): boolean => {
    if (
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(
            value,
        ) ||
        !Number.isFinite(Date.parse(value))
    ) {
        return false
    }
    const date = value.slice(0, 10)
    const parsedDate = new Date(`${date}T00:00:00Z`)
    return (
        Number.isFinite(parsedDate.getTime()) &&
        parsedDate.toISOString().slice(0, 10) === date
    )
}

/** Local の認証済みコマンドで設定と結果の保管先を管理する。 */
export const createSurveyRemote = (
    options: SurveyRemoteOptions = {},
): SurveyRemote => {
    const envSnapshot = { ...(options.env ?? process.env) }
    const accountId = options.accountId ?? envSnapshot.CLOUDFLARE_ACCOUNT_ID
    const deployToken = options.deployToken
    const fetcher = options.fetch ?? fetch
    delete envSnapshot.SURVEY_DEPLOY_TOKEN
    const run: RunCommand = (command, args, input, runOptions) => {
        const childEnv = { ...(runOptions?.env ?? envSnapshot) }
        delete childEnv.SURVEY_DEPLOY_TOKEN
        return (options.run ?? runLocal)(command, args, input, {
            ...runOptions,
            env: childEnv,
        })
    }
    let repo = options.repo

    const resolveRepo = (): string => {
        if (repo) return repo
        const result = run("git", ["remote", "get-url", "origin"])
        if (result.status !== 0 || !result.stdout.trim()) {
            throw new RemoteError("unavailable")
        }
        const parsedRepo = repositoryFromRemote(result.stdout)
        if (!parsedRepo) throw new RemoteError("parse")
        repo = parsedRepo
        return parsedRepo
    }

    const withTempFile = async <T>(
        operation: (file: string) => Promise<T>,
    ): Promise<T> => {
        const directory = mkdtempSync(path.join(os.tmpdir(), "survey-cli-"))
        const file = path.join(directory, "object.json")
        try {
            return await operation(file)
        } finally {
            rmSync(directory, { recursive: true, force: true })
        }
    }

    const readObject = async (
        env: SurveyEnv,
        key: string,
    ): Promise<unknown | undefined> => {
        const bucket = parseSurveyBucket(env, options.bucketTemplatePath)
        return withTempFile(async file => {
            const result = run(
                "wrangler",
                [
                    "r2",
                    "object",
                    "get",
                    `${bucket}/${key}`,
                    "--remote",
                    "--file",
                    file,
                ],
                undefined,
                { env: { ...envSnapshot, CLOUDFLARE_ACCOUNT_ID: accountId } },
            )
            if (result.status !== 0) {
                if (result.stderr.includes(R2_KEY_MISSING_PHRASE)) {
                    return undefined
                }
                throw remoteErrorFor(result)
            }
            let body: unknown
            try {
                body = JSON.parse(readFileSync(file, "utf8")) as unknown
            } catch {
                throw new RemoteError("parse")
            }
            return body
        })
    }

    const writeObject = async (
        env: SurveyEnv,
        key: string,
        body: unknown,
    ): Promise<void> => {
        const bucket = parseSurveyBucket(env, options.bucketTemplatePath)
        await withTempFile(async file => {
            writeFileSync(file, JSON.stringify(body), "utf8")
            const result = run(
                "wrangler",
                [
                    "r2",
                    "object",
                    "put",
                    `${bucket}/${key}`,
                    "--remote",
                    "--file",
                    file,
                    "--content-type",
                    "application/json",
                ],
                undefined,
                { env: { ...envSnapshot, CLOUDFLARE_ACCOUNT_ID: accountId } },
            )
            if (result.status !== 0) throw remoteErrorFor(result)
        })
    }

    const variableArgs = (
        action: "set" | "delete",
        env: SurveyEnv,
    ): string[] => [
        "variable",
        action,
        VARIABLE_NAME,
        "--env",
        env,
        "-R",
        resolveRepo(),
    ]

    const gh = (
        action: "set" | "delete",
        env: SurveyEnv,
        input?: string,
    ): CommandResult => run("gh", variableArgs(action, env), input)

    const remote: SurveyRemote = {
        async readConfigValue(env) {
            const result = run("gh", [
                "api",
                `repos/${resolveRepo()}/environments/${env}/variables/${VARIABLE_NAME}`,
            ])
            if (result.status === 0) return parseVariableValue(result.stdout)
            if (/HTTP 404\b/.test(result.stderr)) {
                return undefined
            }
            throw remoteErrorFor(result)
        },

        async writeConfigValue(env, value) {
            const result = gh("set", env, value)
            if (result.status !== 0) {
                if (/HTTP 404\b/.test(result.stderr)) {
                    throw new RemoteError("no-environment")
                }
                throw remoteErrorFor(result)
            }
        },

        async deleteConfigValue(env) {
            const result = gh("delete", env)
            if (result.status !== 0) {
                if (/HTTP 404\b/.test(result.stderr)) {
                    return
                }
                throw remoteErrorFor(result)
            }
        },

        async readIndex(env) {
            const body = await readObject(env, INDEX_KEY)
            return body === undefined
                ? undefined
                : parseObject(body, parseSurveyIndex)
        },

        async readVisibility(env, surveyId) {
            if (!idSchema.safeParse(surveyId).success) return "invalid"
            try {
                const body = await readObject(env, visibilityKey(surveyId))
                if (body === undefined) return "hidden"
                const visibility = parseSurveyVisibility(body)
                if (!visibility.ok) return "invalid"
                return isVisible(visibility.value) ? "visible" : "hidden"
            } catch (error) {
                if (error instanceof RemoteError && error.kind === "parse") {
                    return "invalid"
                }
                throw error
            }
        },

        async readResult(env, surveyId) {
            if (!idSchema.safeParse(surveyId).success)
                throw new RemoteError("parse")
            const body = await readObject(env, resultKey(surveyId))
            return body === undefined
                ? undefined
                : parseObject(body, parseSurveyResult)
        },

        async writeVisibility(env, surveyId, visible) {
            if (!idSchema.safeParse(surveyId).success)
                throw new RemoteError("parse")
            const body = { schemaVersion: 1, visible }
            parseObject(body, parseSurveyVisibility)
            await writeObject(env, visibilityKey(surveyId), body)
        },

        async listReleaseBranches() {
            if (deployToken !== undefined && deployToken.length === 0) {
                throw new RemoteError("auth")
            }
            const repository = resolveRepo()
            let refs: unknown
            if (deployToken !== undefined) {
                const url = buildGithubApiUrl(
                    repository,
                    "git/matching-refs/heads/release/",
                )
                let response: Response
                try {
                    response = await requestGithub(
                        fetcher,
                        url,
                        githubRequestOptions(deployToken, "GET"),
                    )
                } catch (error) {
                    if (error instanceof RemoteError) throw error
                    throw new RemoteError("unavailable")
                }
                classifyGithubResponse(response, 200)
                refs = await readGithubJson(response)
            } else {
                const refsResult = run("gh", [
                    "api",
                    `repos/${repository}/git/matching-refs/heads/release/`,
                ])
                if (refsResult.status !== 0) throw remoteErrorFor(refsResult)
                try {
                    refs = JSON.parse(refsResult.stdout)
                } catch {
                    throw new RemoteError("parse")
                }
            }
            if (!Array.isArray(refs)) throw new RemoteError("parse")

            const branches: { name: string; committedAt: string }[] = []
            for (const item of refs) {
                if (
                    item === null ||
                    typeof item !== "object" ||
                    !("ref" in item) ||
                    typeof item.ref !== "string" ||
                    !item.ref.startsWith("refs/heads/release/") ||
                    !("object" in item) ||
                    item.object === null ||
                    typeof item.object !== "object" ||
                    !("sha" in item.object) ||
                    typeof item.object.sha !== "string" ||
                    !/^[0-9a-f]{40}$/i.test(item.object.sha)
                ) {
                    throw new RemoteError("parse")
                }
                let commit: unknown
                if (deployToken !== undefined) {
                    const url = buildGithubApiUrl(
                        repository,
                        `commits/${item.object.sha}`,
                    )
                    let response: Response
                    try {
                        response = await requestGithub(
                            fetcher,
                            url,
                            githubRequestOptions(deployToken, "GET"),
                        )
                    } catch (error) {
                        if (error instanceof RemoteError) throw error
                        throw new RemoteError("unavailable")
                    }
                    classifyGithubResponse(response, 200)
                    commit = await readGithubJson(response)
                } else {
                    const commitResult = run("gh", [
                        "api",
                        `repos/${repository}/commits/${item.object.sha}`,
                    ])
                    if (commitResult.status !== 0)
                        throw remoteErrorFor(commitResult)
                    try {
                        commit = JSON.parse(commitResult.stdout)
                    } catch {
                        throw new RemoteError("parse")
                    }
                }
                if (
                    commit === null ||
                    typeof commit !== "object" ||
                    !("commit" in commit) ||
                    commit.commit === null ||
                    typeof commit.commit !== "object" ||
                    !("committer" in commit.commit) ||
                    commit.commit.committer === null ||
                    typeof commit.commit.committer !== "object" ||
                    !("date" in commit.commit.committer) ||
                    typeof commit.commit.committer.date !== "string" ||
                    !isValidIsoDate(commit.commit.committer.date)
                ) {
                    throw new RemoteError("parse")
                }
                branches.push({
                    name: item.ref.slice("refs/heads/".length),
                    committedAt: commit.commit.committer.date,
                })
            }
            return branches
        },

        async startDeploy(ref) {
            if (
                !ref ||
                ref.startsWith("-") ||
                /[\s\u0000-\u001f\u007f]/.test(ref)
            ) {
                throw new RemoteError("parse")
            }
            if (deployToken !== undefined) {
                if (deployToken.length === 0) throw new RemoteError("auth")
                const repository = validateRepository(resolveRepo())
                const url = buildGithubApiUrl(
                    repository,
                    "actions/workflows/deploy.yaml/dispatches",
                )
                const request = githubRequestOptions(deployToken, "POST")
                request.body = JSON.stringify({
                    ref,
                    inputs: { dry_run: "false" },
                })
                let response: Response
                try {
                    response = await requestGithub(fetcher, url, request)
                } catch (error) {
                    if (error instanceof RemoteError) throw error
                    throw new RemoteError("unavailable")
                }
                classifyGithubResponse(response, 204)
                return { route: "token", status: 204 }
            }
            const result = run("gh", [
                "workflow",
                "run",
                "deploy.yaml",
                "--ref",
                ref,
                "-f",
                "dry_run=false",
                "-R",
                resolveRepo(),
            ])
            if (result.status !== 0) throw remoteErrorFor(result)
            return { route: "gh" }
        },
    }
    return remote
}
