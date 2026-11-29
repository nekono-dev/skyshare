/**
 * アンケート CLI の引数・設定・目録をまとめて固定行を返す。
 * `status` は表全体、それ以外は 1 行を返す。
 */
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { parseSurveyConfig, type SurveyConfig } from "@/lib/survey/definition"
import {
    parseSurveyIndex,
    parseSurveyResult,
    resultMatchesIndexEntry,
    type SurveyIndex,
} from "@/lib/survey/results/schema"
import { parseArgs, type Command, type SurveyEnv } from "./args"
import {
    AccountError,
    createSurveyAccountService,
    type SurveyAccountService,
} from "./account"
import {
    createSurveyDeployTokenService,
    DeployTokenError,
    type SurveyDeployTokenService,
} from "./deploy-token"
import {
    addSurvey,
    byteLength,
    removeSurveys,
    serializeConfig,
    VARIABLE_LIMIT_BYTES,
} from "./config"
import {
    buildStatusRows,
    decidePrune,
    decideRemove,
    formatJst,
    latestReleaseBranch,
    surveyStage,
    type Aggregation,
} from "./lifecycle"
import {
    createSurveyRemote,
    RemoteError,
    type DeployStartResult,
    type SurveyRemote,
    type SurveyRemoteOptions,
} from "./remote"

const VARIABLE_LIMIT_KB = VARIABLE_LIMIT_BYTES / 1000
const NEW_REGISTRATION_REFUSAL =
    "error: refused: この環境に未集計のアンケートがあります。集計を待つか、開始前なら remove、開催中なら締切を前倒しして配備し、集計を待ってください。"
const NOT_AGGREGATED_GUIDANCE =
    " ; see DEVELOP.md 5.4 / survey-run (not-aggregated)"

/** 設定にある識別子と重ならない、dry-run 用の仮の UUID を返す（実際には登録しない）。 */
const dryRunId = (config: SurveyConfig): string => {
    const used = new Set(config.surveys.map(survey => survey.id))
    for (let counter = 0; ; counter += 1) {
        const candidate = `123e4567-e89b-42d3-a456-${counter
            .toString(16)
            .padStart(12, "0")}`
        if (!used.has(candidate)) return candidate
    }
}

export type SurveyCliDependencies = {
    remote?: SurveyRemote
    account?: SurveyAccountService
    deployToken?: SurveyDeployTokenService
    createRemote?: (options: SurveyRemoteOptions) => SurveyRemote
    env?: NodeJS.ProcessEnv
    createId?: () => string
    now?: () => Date
    readFile?: (filePath: string) => string
}

export type SurveyCliResult = { code: 0 | 1; lines: string[] }

export const writeResult = (
    value: SurveyCliResult,
    stdout: (text: string) => unknown,
    stderr: (text: string) => unknown,
): void => {
    const write = value.code === 0 ? stdout : stderr
    for (const line of value.lines) write(`${line}\n`)
}

const result = (code: 0 | 1, line: string): SurveyCliResult => ({
    code,
    lines: [line],
})

const invalid = (message = "設定を読み取れません"): SurveyCliResult =>
    result(1, `error: invalid: ${message}`)

const failure = (
    error: unknown,
    accountPhase?: "resolve" | "persist",
    deployTokenPhase?: "resolve" | "persist",
): SurveyCliResult => {
    if (error instanceof DeployTokenError) {
        if (error.kind === "invalid-token")
            return result(
                1,
                "error: invalid: 再配備トークンの指定が正しくありません。SURVEY_DEPLOY_TOKEN の値と .dev.vars の対象行を確認してください。",
            )
        if (error.kind === "storage-read")
            return result(
                1,
                "error: unavailable: 再配備トークンの設定を安全に確認できません。.dev.vars の読み取り権限と対象行を確認してください。",
            )
        if (error.kind === "storage-write")
            return deployTokenPhase === "persist"
                ? result(
                      1,
                      "error: unavailable: 操作と再配備の起動要求は完了しましたが、再配備トークンを .dev.vars に記録できません。書き込み権限と対象行を確認し、必要なら SURVEY_DEPLOY_TOKEN を手動で設定してください。保存のための再配備は不要です。",
                  )
                : result(
                      1,
                      "error: unavailable: 再配備トークンを .dev.vars に記録できません。書き込み権限と対象行を確認してください。",
                  )
    }
    if (error instanceof AccountError) {
        if (error.kind === "non-interactive")
            return result(
                1,
                "error: unavailable: Cloudflare アカウントを選択できません。CLOUDFLARE_ACCOUNT_ID を環境変数または .dev.vars に指定してください。",
            )
        if (error.kind === "cancelled")
            return result(
                1,
                "error: refused: Cloudflare アカウントの選択を中止しました。",
            )
        if (error.kind === "invalid-account")
            return result(
                1,
                "error: invalid: Cloudflare アカウント ID の指定が正しくありません。",
            )
        if (error.kind === "storage-read")
            return result(
                1,
                "error: unavailable: Cloudflare アカウント ID の設定を読み取れません。",
            )
        if (error.kind === "storage-write")
            return accountPhase === "persist"
                ? result(
                      1,
                      "error: unavailable: 操作は完了しましたが、Cloudflare アカウント ID を .dev.vars に記録できません。CLOUDFLARE_ACCOUNT_ID を指定して再実行してください。",
                  )
                : result(
                      1,
                      "error: unavailable: Cloudflare アカウント ID を .dev.vars に記録できません。書き込み権限を確かめるか、CLOUDFLARE_ACCOUNT_ID を指定してください。",
                  )
    }
    if (
        error instanceof RemoteError ||
        (error && typeof error === "object" && "kind" in error)
    ) {
        const kind = (error as { kind?: unknown }).kind
        if (kind === "auth")
            return result(
                1,
                "error: auth: GitHub または Cloudflare の認証または権限が必要です。",
            )
        if (kind === "parse")
            return result(
                1,
                "error: invalid: 外部サービスの応答を読み取れません",
            )
        if (kind === "unavailable")
            return result(1, "error: unavailable: 外部サービスを利用できません")
        if (kind === "no-environment")
            return result(
                1,
                "error: no-environment: GitHub の環境が未作成か、権限が足りません。DEVELOP.md 6.2.1 の手順で環境を作り、gh auth status で権限を確かめてください",
            )
    }
    return result(1, "error: unavailable: 操作を完了できません")
}

const readConfig = async (
    remote: SurveyRemote,
    env: SurveyEnv,
): Promise<SurveyConfig | SurveyCliResult> => {
    const value = await remote.readConfigValue(env)
    if (value === undefined) return { surveys: [] }
    let parsed: unknown
    try {
        parsed = JSON.parse(value)
    } catch {
        return invalid()
    }
    const config = parseSurveyConfig(parsed)
    return config.ok ? config.config : invalid("設定の形式が正しくありません")
}

/** 指定環境の目録を一つ読み、形式を検証する。 */
const loadIndex = async (
    remote: SurveyRemote,
    env: SurveyEnv,
): Promise<SurveyIndex | undefined | SurveyCliResult> => {
    const index = await remote.readIndex(env)
    if (index === undefined) return undefined
    const parsed = parseSurveyIndex(index)
    return parsed.ok ? parsed.value : invalid("目録の形式が正しくありません")
}

const isFailure = (value: unknown): value is SurveyCliResult =>
    value !== null && typeof value === "object" && "code" in value

const indexIds = (index: SurveyIndex | undefined): Set<string> =>
    new Set(index?.surveys.map(entry => entry.id) ?? [])

const formatKilobytes = (bytes: number): string => (bytes / 1000).toFixed(1)

const formatAddResult = (
    status: "created" | "updated" | "unchanged",
    id: string,
    config: SurveyConfig,
    dryRun: boolean,
): string => {
    const value = serializeConfig(config)
    const prefix = dryRun ? "[dry-run] " : ""
    return `${prefix}add: ${status} ${id} (surveys ${config.surveys.length}, ${formatKilobytes(byteLength(value))}/${VARIABLE_LIMIT_KB} KB)`
}

const addFailure = (
    outcome: ReturnType<typeof addSurvey>,
): SurveyCliResult | undefined => {
    switch (outcome.status) {
        case "invalid":
            return invalid(
                outcome.issues[0] ?? "下書きの形式が正しくありません",
            )
        case "too-large":
            return result(1, `error: too-large: ${outcome.bytes} bytes`)
        case "not-found":
            return result(1, "error: not-found: 指定したアンケートがありません")
        case "refused":
            return result(1, outcome.line.replace(/[\r\n]+/g, " "))
        default:
            return undefined
    }
}

const runAdd = async (
    command: Extract<Command, { name: "add" }>,
    config: SurveyConfig,
    remote: SurveyRemote,
    dependencies: SurveyCliDependencies,
    now: () => Date,
    readFile: (filePath: string) => string,
): Promise<SurveyCliResult> => {
    let draft: unknown
    try {
        draft = JSON.parse(readFile(command.file))
    } catch {
        return invalid("下書きを読み取れません")
    }

    const hasId =
        draft !== null &&
        typeof draft === "object" &&
        "id" in draft &&
        typeof (draft as { id?: unknown }).id === "string"
    const preflight = addSurvey(
        hasId ? config : { surveys: [] },
        draft,
        now(),
        () => dryRunId(config),
    )
    const preflightError = addFailure(preflight)
    if (preflightError) return preflightError

    const index = await loadIndex(remote, command.env)
    if (isFailure(index)) return index
    const aggregatedIds = indexIds(index)

    const requestedId =
        draft !== null && typeof draft === "object" && "id" in draft
            ? (draft as { id?: unknown }).id
            : undefined
    const existing =
        typeof requestedId === "string"
            ? config.surveys.find(survey => survey.id === requestedId)
            : undefined
    if (requestedId === undefined) {
        const allRecorded = config.surveys.every(survey =>
            aggregatedIds.has(survey.id),
        )
        if (!allRecorded) return result(1, NEW_REGISTRATION_REFUSAL)
    } else if (existing && aggregatedIds.has(existing.id)) {
        const candidate =
            preflight.status === "created" ||
            preflight.status === "updated" ||
            preflight.status === "unchanged"
                ? preflight.config.surveys.find(
                      survey => survey.id === existing.id,
                  )
                : undefined
        if (
            candidate &&
            Date.parse(candidate.closesAt) !== Date.parse(existing.closesAt)
        )
            return result(
                1,
                "error: refused: 集計済みのアンケートの締切は変更できません",
            )
    }

    const createId = dependencies.createId ?? randomUUID
    const outcome = addSurvey(
        config,
        draft,
        now(),
        command.dryRun ? () => dryRunId(config) : createId,
    )
    const outcomeError = addFailure(outcome)
    if (outcomeError) return outcomeError
    if (!("config" in outcome)) return invalid("下書きを検証できません")

    if (!command.dryRun && outcome.status !== "unchanged")
        await remote.writeConfigValue(command.env, outcome.value)
    return result(
        0,
        formatAddResult(
            outcome.status,
            outcome.id,
            outcome.config,
            command.dryRun,
        ),
    )
}

const runStatus = async (
    env: SurveyEnv,
    config: SurveyConfig,
    remote: SurveyRemote,
    now: () => Date,
): Promise<SurveyCliResult> => {
    const index = await loadIndex(remote, env)
    if (isFailure(index)) return index
    const indexed = new Map<
        string,
        {
            period: { opensAt: string; closesAt: string }
            aggregation: Aggregation
        }
    >()
    for (const entry of index?.surveys ?? []) {
        let aggregation: Aggregation
        if (entry.outcome === "empty") aggregation = { outcome: "empty" }
        else {
            const visibility = await remote.readVisibility(env, entry.id)
            aggregation = { outcome: "result", visibility }
        }
        indexed.set(entry.id, { period: entry, aggregation })
    }
    const rows = buildStatusRows(config, indexed, now())
    const bytes = byteLength(serializeConfig(config))
    if (rows.length === 0)
        return { code: 0, lines: [`status: env=${env} no surveys`] }
    return {
        code: 0,
        lines: [
            `status: env=${env} surveys ${rows.length}, config ${formatKilobytes(bytes)}/${VARIABLE_LIMIT_KB} KB`,
            ...rows.map(
                row =>
                    `  ${row.id}  ${row.stage}  closes ${formatJst(row.closesAt)} JST  ${row.inConfig ? "config" : "r2-only"}${row.invalidVisibility ? " !invalid-visibility" : ""}`,
            ),
        ],
    }
}

const runVisibilitySwitch = async (
    command: Extract<Command, { name: "publish" | "unpublish" }>,
    config: SurveyConfig,
    remote: SurveyRemote,
    now: () => Date,
): Promise<{ outcome: SurveyCliResult; dispatch?: DeployStartResult }> => {
    const complete = (outcome: SurveyCliResult) => ({ outcome })
    const index = await loadIndex(remote, command.env)
    if (isFailure(index)) return complete(index)
    const entry = index?.surveys.find(item => item.id === command.id)
    const survey = config.surveys.find(item => item.id === command.id)
    if (!entry && !survey)
        return complete(
            result(1, "error: not-found: 指定したアンケートがありません"),
        )

    const visibility =
        entry?.outcome === "result"
            ? await remote.readVisibility(command.env, command.id)
            : "hidden"
    const aggregation: Aggregation = !entry
        ? undefined
        : entry.outcome === "empty"
          ? { outcome: "empty" }
          : { outcome: "result", visibility }
    const period = survey ?? entry!
    const stage = surveyStage(period, aggregation, now())
    if (stage !== "hidden" && stage !== "published") {
        const reason =
            stage === "empty"
                ? "nothing to publish"
                : stage === "closed" && !entry
                  ? `not aggregated: ${command.env}`
                  : "results would be lost"
        return complete(
            result(1, `error: refused: ${command.id} is ${stage}: ${reason}`),
        )
    }
    if (command.name === "publish") {
        let rawResult: unknown
        try {
            rawResult = await remote.readResult(command.env, command.id)
        } catch (error) {
            if (!(error instanceof RemoteError) || error.kind !== "parse")
                throw error
        }
        const parsedResult = parseSurveyResult(rawResult)
        if (
            !entry ||
            !parsedResult.ok ||
            !resultMatchesIndexEntry(entry, parsedResult.value)
        )
            return complete(
                result(1, "error: invalid: 結果が目録と一致しません"),
            )
    }

    let deployRef: string | undefined
    if (command.deploy) {
        if (command.env === "develop") deployRef = "develop"
        else {
            const branches = await remote.listReleaseBranches()
            deployRef = latestReleaseBranch(branches)
            if (!deployRef)
                return complete(
                    result(
                        1,
                        "error: no-release: 本番のリリースブランチがありません",
                    ),
                )
        }
    }
    if (command.dryRun) {
        const action = command.name === "publish" ? "publish" : "unpublish"
        const deployLine = command.deploy
            ? `would deploy ${deployRef}`
            : "deploy skipped (--no-deploy)"
        return complete(
            result(
                0,
                `[dry-run] ${action}: would ${action} ${command.id} (${command.env}); ${deployLine}`,
            ),
        )
    }

    const wanted = command.name === "publish"
    const unchanged = visibility === (wanted ? "visible" : "hidden")
    if (!unchanged)
        await remote.writeVisibility(command.env, command.id, wanted)
    let dispatch: DeployStartResult | undefined
    if (command.deploy) {
        try {
            dispatch = await remote.startDeploy(deployRef!)
        } catch (error) {
            return complete(result(1, deployFailure(error)))
        }
    }
    const state = unchanged ? "unchanged" : wanted ? "published" : "hidden"
    const deployLine = command.deploy
        ? `deploy started (${deployRef})`
        : "deploy skipped (--no-deploy)"
    return {
        outcome: result(
            0,
            `${command.name}: ${state} ${command.id} (${command.env}); ${deployLine}`,
        ),
        dispatch,
    }
}

const deployFailure = (error: unknown): string => {
    const kind =
        error instanceof RemoteError
            ? error.kind
            : error && typeof error === "object" && "kind" in error
              ? (error as { kind?: unknown }).kind
              : undefined
    const hint =
        "可視フラグは保存済み。同じコマンドの再実行で配備だけを起動できます。"
    if (kind === "auth")
        return `error: auth: GitHub または Cloudflare の認証または権限が必要です。${hint}`
    if (kind === "parse")
        return `error: deploy: 外部サービスの応答を読み取れません。${hint}`
    return `error: deploy: 外部サービスを利用できません。${hint}`
}

const runPruneOrRemove = async (
    command: Extract<Command, { name: "prune" | "remove" }>,
    config: SurveyConfig,
    remote: SurveyRemote,
    now: () => Date,
): Promise<SurveyCliResult> => {
    if (
        command.name === "remove" &&
        !config.surveys.some(s => s.id === command.id)
    ) {
        return result(1, "error: not-found: 指定したアンケートがありません")
    }
    const index = await loadIndex(remote, command.env)
    if (isFailure(index)) return index
    const aggregated = indexIds(index)
    const before = config.surveys.length
    if (command.name === "prune") {
        const decision = decidePrune(config, aggregated, now())
        const kept = decision.kept.map(
            item => `kept ${item.id}(not-aggregated: ${command.env})`,
        )
        const next = removeSurveys(config, decision.remove)
        const dryPrefix = command.dryRun ? "[dry-run] " : ""
        let line: string
        if (decision.remove.length === 0 && kept.length === 0) {
            line = `${dryPrefix}prune: nothing to remove`
        } else if (decision.remove.length === 0) {
            line = `${dryPrefix}prune: nothing removed; ${kept.join(", ")}${NOT_AGGREGATED_GUIDANCE}`
        } else {
            const action = command.dryRun ? "would remove" : "removed"
            const head = `${dryPrefix}prune: ${action} ${decision.remove.join(", ")} (surveys ${before} -> ${next.surveys.length})`
            line =
                kept.length > 0
                    ? `${head}; ${kept.join(", ")}${NOT_AGGREGATED_GUIDANCE}`
                    : head
        }
        if (!command.dryRun && decision.remove.length > 0) {
            if (next.surveys.length === 0)
                await remote.deleteConfigValue(command.env)
            else
                await remote.writeConfigValue(
                    command.env,
                    serializeConfig(next),
                )
        }
        return result(0, line)
    }

    const survey = config.surveys.find(item => item.id === command.id)!
    const decision = decideRemove(survey, aggregated, now())
    if (decision.kind === "refused") {
        const stage = decision.reason === "active" ? "active" : "closed"
        const reason =
            decision.reason === "active"
                ? "results would be lost"
                : `results would be lost; not aggregated: ${command.env}`
        const guidance =
            decision.reason === "not-aggregated" ? NOT_AGGREGATED_GUIDANCE : ""
        return result(
            1,
            `error: refused: ${command.id} is ${stage} (${reason})${guidance}`,
        )
    }
    const next = removeSurveys(config, [command.id])
    const action = command.dryRun ? "would remove" : "removed"
    const prefix = command.dryRun ? "[dry-run] " : ""
    if (!command.dryRun) {
        if (next.surveys.length === 0)
            await remote.deleteConfigValue(command.env)
        else await remote.writeConfigValue(command.env, serializeConfig(next))
    }
    return result(
        0,
        `${prefix}remove: ${action} ${command.id} (surveys ${before} -> ${next.surveys.length})`,
    )
}

/** 引数を解析し、設定と必要な目録を順番に読み取って結果を返す。 */
export const run = async (
    argv: readonly string[],
    dependencies: SurveyCliDependencies = {},
): Promise<SurveyCliResult> => {
    const parsed = parseArgs(argv)
    if (!parsed.ok) return result(1, parsed.usage)
    const env = { ...(dependencies.env ?? process.env) }
    const now = dependencies.now ?? (() => new Date())
    const readFile =
        dependencies.readFile ??
        ((filePath: string) => readFileSync(filePath, "utf8"))
    try {
        const account =
            dependencies.account ?? createSurveyAccountService({ env })
        let resolvedAccount
        try {
            resolvedAccount = await account.resolveAccount({
                checkWritable:
                    parsed.command.name === "status" || !parsed.command.dryRun,
            })
        } catch (error) {
            return failure(error, "resolve")
        }
        const command = parsed.command
        const resolvesDeployToken =
            (command.name === "publish" || command.name === "unpublish") &&
            command.deploy
        const deployTokenService = resolvesDeployToken
            ? (dependencies.deployToken ??
              createSurveyDeployTokenService({ env }))
            : undefined
        let resolvedDeployToken
        try {
            resolvedDeployToken = deployTokenService
                ? await deployTokenService.resolveToken({
                      checkWritable: !("dryRun" in command && command.dryRun),
                  })
                : undefined
        } catch (error) {
            return failure(error, undefined, "resolve")
        }
        const remote =
            dependencies.remote ??
            (dependencies.createRemote ?? createSurveyRemote)({
                repo: parsed.repo,
                accountId: resolvedAccount.id,
                env,
                deployToken: resolvedDeployToken?.token,
            })
        const config = await readConfig(remote, parsed.command.env)
        if (isFailure(config)) return config
        let outcome: SurveyCliResult
        let dispatch: DeployStartResult | undefined
        if (command.name === "add")
            outcome = await runAdd(
                command,
                config,
                remote,
                dependencies,
                now,
                readFile,
            )
        else if (command.name === "status")
            outcome = await runStatus(command.env, config, remote, now)
        else if (command.name === "publish" || command.name === "unpublish") {
            const switched = await runVisibilitySwitch(
                command,
                config,
                remote,
                now,
            )
            outcome = switched.outcome
            dispatch = switched.dispatch
        } else if (command.name === "prune" || command.name === "remove")
            outcome = await runPruneOrRemove(command, config, remote, now)
        else return result(1, "error: invalid: コマンドを処理できません")
        if (outcome.code === 0 && !("dryRun" in command && command.dryRun)) {
            try {
                await account.persistAccount(resolvedAccount)
            } catch (error) {
                return failure(error, "persist")
            }
        }
        if (
            deployTokenService &&
            outcome.code === 0 &&
            !("dryRun" in command && command.dryRun) &&
            dispatch?.route === "token" &&
            dispatch.status === 204
        ) {
            try {
                await deployTokenService.persistToken(resolvedDeployToken)
            } catch (error) {
                return failure(error, undefined, "persist")
            }
        }
        return outcome
    } catch (error) {
        return failure(error)
    }
}

const currentFile = fileURLToPath(import.meta.url)
if (process.argv[1] && path.resolve(process.argv[1]) === currentFile) {
    run(process.argv.slice(2)).then(value => {
        writeResult(
            value,
            process.stdout.write.bind(process.stdout),
            process.stderr.write.bind(process.stderr),
        )
        process.exitCode = value.code
    })
}
