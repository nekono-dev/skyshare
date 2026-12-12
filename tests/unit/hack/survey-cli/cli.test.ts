/**
 * survey CLI の登録・状態確認の流れと、固定された出力を確認する。
 */
import { describe, expect, it, vi } from "vitest"
import {
    mkdtemp,
    readFile as readFileFromDisk,
    readdir,
    rm,
    stat,
    writeFile,
} from "node:fs/promises"
import { writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { createValidSurveyConfig } from "../../../fixtures/survey/config"
import newDraft from "../../../fixtures/survey-operation/without-id.json"
import updateDraft from "../../../fixtures/survey-operation/with-id.json"
import { run, writeResult } from "../../../../hack/survey-cli/cli"
import {
    AccountError,
    createSurveyAccountService,
    readEnvLine,
    type SurveyAccountService,
    writeEnvLine,
} from "../../../../hack/survey-cli/account"
import {
    createSurveyDeployTokenService,
    DeployTokenError,
    type ResolvedDeployToken,
    type SurveyDeployTokenService,
} from "../../../../hack/survey-cli/deploy-token"
import {
    createSurveyRemote,
    RemoteError,
    type SurveyRemote,
    type SurveyRemoteOptions,
} from "../../../../hack/survey-cli/remote"

const id = "survey-2026-a"
const generatedId = "123e4567-e89b-42d3-a456-426614174000"
const configValue = JSON.stringify(createValidSurveyConfig())
const current = new Date("2026-11-15T12:00:00.000Z")
const persistedToken = "fake-deploy-token-INTEG-1234"
const index = (...ids: string[]) => ({
    schemaVersion: 1 as const,
    surveys: ids.map(id => ({
        id,
        opensAt: "2026-11-01T00:00:00+09:00",
        closesAt: "2026-12-01T00:00:00+09:00",
        outcome: "result" as const,
    })),
})
const validResult = (surveyId: string) => ({
    schemaVersion: 1 as const,
    id: surveyId,
    opensAt: "2026-11-01T00:00:00+09:00",
    closesAt: "2026-12-01T00:00:00+09:00",
    questions: [
        {
            id: "q-purpose",
            kind: "single" as const,
            title: { ja: "主な目的は？", en: "Main purpose?" },
            options: [
                {
                    id: "share",
                    label: { ja: "共有", en: "Share" },
                    percent: 100,
                },
            ],
        },
    ],
})

const makeRemote = (
    overrides: Partial<SurveyRemote> = {},
    calls: string[] = [],
): SurveyRemote => ({
    async readConfigValue(_env) {
        calls.push("config")
        return configValue
    },
    async writeConfigValue(_env, _value) {
        calls.push("write")
    },
    async deleteConfigValue(_env) {
        calls.push("delete")
    },
    async readIndex(env) {
        calls.push(`index:${env}`)
        return undefined
    },
    async readVisibility() {
        return "hidden"
    },
    async readResult() {
        return undefined
    },
    async writeVisibility() {},
    async listReleaseBranches() {
        return []
    },
    async startDeploy() {
        return { route: "gh" as const }
    },
    ...overrides,
})

const deps = (remote: SurveyRemote, extra: Record<string, unknown> = {}) => ({
    remote,
    account: {
        async resolveAccount() {
            return { id: "a".repeat(32), source: "env" as const }
        },
        async persistAccount() {},
    } satisfies SurveyAccountService,
    deployToken: {
        async resolveToken() {
            return undefined
        },
        async persistToken() {},
    } satisfies SurveyDeployTokenService,
    now: () => new Date(current),
    readFile: () => JSON.stringify(newDraft),
    createId: () => generatedId,
    ...extra,
})

describe("survey CLI deploy token orchestration", () => {
    const closedConfig = createValidSurveyConfig()
    closedConfig.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
    closedConfig.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
    const token = {
        token: "TOKEN-FAKE",
        source: "env",
        pendingSave: true,
    } satisfies ResolvedDeployToken

    const visibleRemote = (
        calls: string[],
        startDeploy: SurveyRemote["startDeploy"] = async () => ({
            route: "token",
            status: 204,
        }),
    ): SurveyRemote =>
        makeRemote({
            async readConfigValue() {
                calls.push("config")
                return JSON.stringify(closedConfig)
            },
            async readIndex() {
                calls.push("index")
                return index(id)
            },
            async readVisibility() {
                calls.push("visibility")
                return "hidden"
            },
            async readResult() {
                calls.push("result")
                return validResult(id)
            },
            async writeVisibility() {
                calls.push("write-visibility")
            },
            async listReleaseBranches() {
                calls.push("branches")
                return [
                    {
                        name: "release/current",
                        committedAt: "2026-01-01T00:00:00Z",
                    },
                ]
            },
            async startDeploy(ref) {
                calls.push(`dispatch:${ref}`)
                return startDeploy(ref)
            },
        })

    it.each(["publish", "unpublish"] as const)(
        "%s resolves and persists the token after a token/204 dispatch in either environment",
        async command => {
            for (const env of ["develop", "production"] as const) {
                const calls: string[] = []
                const remote = visibleRemote(calls)
                const account: SurveyAccountService = {
                    async resolveAccount() {
                        calls.push("account:resolve")
                        return { id: "a".repeat(32), source: "env" }
                    },
                    async persistAccount() {
                        calls.push("account:persist")
                    },
                }
                const deployToken: SurveyDeployTokenService = {
                    async resolveToken(options) {
                        calls.push(`token:resolve:${options.checkWritable}`)
                        return token
                    },
                    async persistToken(value) {
                        calls.push(`token:persist:${value?.token}`)
                    },
                }
                const createRemote = vi.fn(options => {
                    calls.push(`remote:create:${options.deployToken}`)
                    return remote
                })

                const result = await run([command, id, "--env", env], {
                    ...deps(remote),
                    remote: undefined,
                    account,
                    deployToken,
                    createRemote,
                })

                expect(result.code).toBe(0)
                expect(result.lines.join(" ")).not.toContain(token.token)
                expect(result.lines.join(" ")).not.toContain(
                    "再配備トークンを .dev.vars に記録しました。",
                )
                expect(calls).toEqual([
                    "account:resolve",
                    "token:resolve:true",
                    "remote:create:TOKEN-FAKE",
                    "config",
                    "index",
                    "visibility",
                    ...(command === "publish" ? ["result"] : []),
                    ...(env === "production" ? ["branches"] : []),
                    ...(command === "publish" ? ["write-visibility"] : []),
                    `dispatch:${env === "develop" ? "develop" : "release/current"}`,
                    "account:persist",
                    "token:persist:TOKEN-FAKE",
                ])
            }
        },
    )

    it("does not persist for gh dispatch, rejected dispatch, dry-run, or account persistence failure", async () => {
        const cases = [
            { name: "gh route", route: async () => ({ route: "gh" as const }) },
            {
                name: "rejected dispatch",
                route: async () => {
                    throw new RemoteError("auth")
                },
            },
        ] as const
        for (const item of cases) {
            const calls: string[] = []
            const remote = visibleRemote(calls, item.route)
            const persistToken = vi.fn(async () => {})
            const result = await run(["publish", id, "--env", "develop"], {
                ...deps(remote),
                deployToken: {
                    async resolveToken() {
                        return token
                    },
                    persistToken,
                },
            })
            expect(result.code).toBe(item.name === "gh route" ? 0 : 1)
            expect(persistToken, item.name).not.toHaveBeenCalled()
        }

        {
            const calls: string[] = []
            const remote = visibleRemote(calls)
            const persistToken = vi.fn(async () => {})
            const createRemote = vi.fn(
                (_options: SurveyRemoteOptions) => remote,
            )
            const result = await run(
                ["publish", id, "--env", "production", "--dry-run"],
                {
                    ...deps(remote),
                    remote: undefined,
                    createRemote,
                    deployToken: {
                        async resolveToken(options) {
                            expect(options.checkWritable).toBe(false)
                            return token
                        },
                        persistToken,
                    },
                },
            )
            expect(result.code).toBe(0)
            expect(persistToken).not.toHaveBeenCalled()
            expect(calls).toContain("branches")
            expect(createRemote.mock.calls[0]?.[0].deployToken).toBe(
                "TOKEN-FAKE",
            )
        }

        {
            const calls: string[] = []
            const remote = visibleRemote(calls)
            const persistToken = vi.fn(async () => {})
            const result = await run(["publish", id, "--env", "develop"], {
                ...deps(remote),
                account: {
                    async resolveAccount() {
                        calls.push("account:resolve")
                        return { id: "a".repeat(32), source: "prompt" }
                    },
                    async persistAccount() {
                        calls.push("account:persist")
                        throw new AccountError("storage-write")
                    },
                },
                deployToken: {
                    async resolveToken() {
                        return token
                    },
                    persistToken,
                },
            })
            expect(result.code).toBe(1)
            expect(persistToken).not.toHaveBeenCalled()
            expect(calls.indexOf("account:persist")).toBeGreaterThan(-1)
            expect(calls).not.toContain("token:persist")
        }
    })

    it("skips token resolution for --no-deploy and non-visibility commands", async () => {
        const resolveToken = vi.fn(async () => token)
        const persistToken = vi.fn(async () => {})
        const deployToken = { resolveToken, persistToken }
        const commands = [
            ["publish", id, "--env", "develop", "--no-deploy"],
            ["status", "--env", "develop"],
            ["add", "--file", "draft.json", "--env", "develop", "--dry-run"],
            ["prune", "--env", "develop", "--dry-run"],
            ["remove", id, "--env", "develop", "--dry-run"],
        ]
        for (const argv of commands) {
            const remote = makeRemote({
                async readConfigValue() {
                    return argv[0] === "add"
                        ? undefined
                        : JSON.stringify(closedConfig)
                },
                async readIndex() {
                    return index(id)
                },
                async readVisibility() {
                    return "hidden"
                },
                async readResult() {
                    return validResult(id)
                },
            })
            await run(argv, {
                ...deps(remote),
                deployToken,
                now: () => new Date("2027-01-01T00:00:00Z"),
            })
        }
        expect(resolveToken).not.toHaveBeenCalled()
        expect(persistToken).not.toHaveBeenCalled()
    })

    it.each([
        [
            "invalid-token",
            "error: invalid: 再配備トークンの指定が正しくありません。SURVEY_DEPLOY_TOKEN の値と .dev.vars の対象行を確認してください。",
        ],
        [
            "storage-read",
            "error: unavailable: 再配備トークンの設定を安全に確認できません。.dev.vars の読み取り権限と対象行を確認してください。",
        ],
        [
            "storage-write",
            "error: unavailable: 再配備トークンを .dev.vars に記録できません。書き込み権限と対象行を確認してください。",
        ],
    ] as const)(
        "maps token resolution %s to its fixed line",
        async (kind, line) => {
            const remote = makeRemote()
            const createRemote = vi.fn(
                (_options: SurveyRemoteOptions) => remote,
            )
            const result = await run(["publish", id, "--env", "develop"], {
                ...deps(remote),
                remote: undefined,
                createRemote,
                deployToken: {
                    async resolveToken() {
                        throw new DeployTokenError(kind)
                    },
                    async persistToken() {},
                },
            })
            expect(result).toEqual({ code: 1, lines: [line] })
            expect(createRemote).not.toHaveBeenCalled()
        },
    )

    it("passes an empty resolved token unchanged and stops before remote creation when resolution fails", async () => {
        const remote = makeRemote()
        const createRemote = vi.fn((_options: SurveyRemoteOptions) => remote)
        const empty = { ...token, token: "" }
        await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            remote: undefined,
            createRemote,
            deployToken: {
                async resolveToken() {
                    return empty
                },
                async persistToken() {},
            },
        })
        expect(createRemote.mock.calls[0]?.[0].deployToken).toBe("")

        const failedCreateRemote = vi.fn(
            (_options: SurveyRemoteOptions) => remote,
        )
        const resolveToken = vi.fn(async () => {
            throw new Error("token failure")
        })
        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            remote: undefined,
            createRemote: failedCreateRemote,
            deployToken: { resolveToken, async persistToken() {} },
        })
        expect(result.code).toBe(1)
        expect(result.lines).toEqual([
            "error: unavailable: 操作を完了できません",
        ])
        expect(failedCreateRemote).not.toHaveBeenCalled()
    })

    it("passes undefined when token resolution selects the gh route", async () => {
        const remote = makeRemote()
        const createRemote = vi.fn((_options: SurveyRemoteOptions) => remote)
        const resolveToken = vi.fn(async () => undefined)
        await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            remote: undefined,
            createRemote,
            deployToken: {
                resolveToken,
                async persistToken() {},
            },
        })
        expect(resolveToken).toHaveBeenCalledWith({ checkWritable: true })
        expect(createRemote.mock.calls[0]?.[0].deployToken).toBeUndefined()
    })

    it("returns a fixed token persistence failure after one dispatch without rollback or retry", async () => {
        const calls: string[] = []
        const remote = visibleRemote(calls)
        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            deployToken: {
                async resolveToken() {
                    return token
                },
                async persistToken() {
                    calls.push("token:persist")
                    throw new DeployTokenError("storage-write")
                },
            },
        })
        expect(result).toEqual({
            code: 1,
            lines: [
                "error: unavailable: 操作と再配備の起動要求は完了しましたが、再配備トークンを .dev.vars に記録できません。書き込み権限と対象行を確認し、必要なら SURVEY_DEPLOY_TOKEN を手動で設定してください。保存のための再配備は不要です。",
            ],
        })
        expect(result.lines.join(" ")).not.toContain("private storage detail")
        expect(result.lines.join(" ")).not.toContain(token.token)
        expect(result.lines.join(" ")).not.toContain(
            "再配備トークンを .dev.vars に記録しました。",
        )
        expect(calls.filter(call => call.startsWith("dispatch:"))).toHaveLength(
            1,
        )
        expect(calls.filter(call => call === "write-visibility")).toHaveLength(
            1,
        )
        expect(calls.at(-1)).toBe("token:persist")
    })
})

describe("survey CLI 実サービスのトークン保存統合", () => {
    const accountId = "b".repeat(32)
    const promptAccountId = "c".repeat(32)

    const makeIntegration = async (
        options: {
            status?: number
            accountFromEnv?: boolean
            tokenInEnv?: boolean
            initial?: string
            failTokenWrite?: boolean
            args?: string[]
        } = {},
    ) => {
        const closedConfig = createValidSurveyConfig()
        closedConfig.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
        closedConfig.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
        const closedIndex = index(id)
        closedIndex.surveys[0]!.opensAt = closedConfig.surveys[0]!.opensAt
        closedIndex.surveys[0]!.closesAt = closedConfig.surveys[0]!.closesAt
        const closedResult = validResult(id)
        closedResult.opensAt = closedConfig.surveys[0]!.opensAt
        closedResult.closesAt = closedConfig.surveys[0]!.closesAt
        const root = await mkdtemp(
            join(tmpdir(), "survey-cli-token-integration-"),
        )
        const file = join(root, ".dev.vars")
        if (options.initial !== undefined || !Object.hasOwn(options, "initial"))
            await writeFile(file, options.initial ?? "OTHER=pre-existing\r\n")
        const trace: string[] = []
        const stdout: string[] = []
        const stderr: string[] = []
        const childCalls: {
            command: string
            args: string[]
            input?: string
            env?: NodeJS.ProcessEnv
        }[] = []
        const fetchCalls: {
            url: string
            method?: string
            body?: string
            authorization?: string
        }[] = []
        const env: NodeJS.ProcessEnv = {
            ...(options.accountFromEnv
                ? { CLOUDFLARE_ACCOUNT_ID: accountId }
                : {}),
            ...(options.tokenInEnv === false
                ? {}
                : { SURVEY_DEPLOY_TOKEN: persistedToken }),
        }
        const runner = (
            command: string,
            args: string[],
            input?: string,
            runOptions?: { env?: NodeJS.ProcessEnv },
        ) => {
            childCalls.push({
                command,
                args: [...args],
                ...(input === undefined ? {} : { input }),
                ...(runOptions?.env ? { env: { ...runOptions.env } } : {}),
            })
            trace.push(`run:${command}:${args.join(" ")}`)
            if (
                command === "npx" &&
                args[0] === "wrangler" &&
                args[1] === "whoami"
            ) {
                return {
                    status: 0,
                    stdout: JSON.stringify({
                        loggedIn: true,
                        accounts: [
                            { id: accountId, name: "Primary" },
                            { id: promptAccountId, name: "Chosen" },
                        ],
                    }),
                    stderr: "",
                }
            }
            if (
                command === "gh" &&
                args[0] === "api" &&
                args[1]?.includes("/variables/SURVEY_CONFIG")
            ) {
                return {
                    status: 0,
                    stdout: JSON.stringify({
                        value: JSON.stringify(closedConfig),
                    }),
                    stderr: "",
                }
            }
            if (
                command === "wrangler" &&
                args[0] === "r2" &&
                args[1] === "object" &&
                args[2] === "get"
            ) {
                const objectKey = args[3] ?? ""
                if (objectKey.endsWith("/index.json")) {
                    const fileIndex = args[args.indexOf("--file") + 1]
                    writeFileSync(fileIndex!, JSON.stringify(closedIndex))
                    return { status: 0, stdout: "", stderr: "" }
                }
                if (objectKey.includes(`/surveys/${id}.json`)) {
                    const resultFile = args[args.indexOf("--file") + 1]
                    writeFileSync(resultFile!, JSON.stringify(closedResult))
                    return { status: 0, stdout: "", stderr: "" }
                }
                return {
                    status: 1,
                    stdout: "",
                    stderr: "The specified key does not exist",
                }
            }
            return { status: 0, stdout: "", stderr: "" }
        }
        const account = createSurveyAccountService({
            root,
            env,
            run: runner,
            canPrompt: () => true,
            chooseAccount: async accounts => {
                trace.push("account:choose")
                expect(accounts).toHaveLength(2)
                return promptAccountId
            },
            readEnvLine,
            writeEnvLine: async (...args) => {
                trace.push(`write:${args[0].key}`)
                return writeEnvLine(...args)
            },
            writeStderr: text => stderr.push(text),
        })
        const tokenService = createSurveyDeployTokenService({
            root,
            env,
            readEnvLine: async (...args) => {
                trace.push(`read:${args[0].key}`)
                return readEnvLine(...args)
            },
            writeEnvLine: async (...args) => {
                trace.push(`write:${args[0].key}`)
                if (options.failTokenWrite)
                    throw new Error(`private ${persistedToken}`)
                return writeEnvLine(...args)
            },
            writeStderr: text => stderr.push(text),
        })
        const fetcher: typeof fetch = async (input, init) => {
            const headers = new Headers(init?.headers)
            fetchCalls.push({
                url: String(input),
                method: init?.method,
                body: typeof init?.body === "string" ? init.body : undefined,
                authorization: headers.get("Authorization") ?? undefined,
            })
            trace.push("fetch:dispatch")
            return new Response(null, { status: options.status ?? 204 })
        }
        const result = await run(
            options.args ?? ["publish", id, "--env", "develop"],
            {
                env,
                account,
                deployToken: tokenService,
                createRemote: remoteOptions =>
                    createSurveyRemote({
                        ...remoteOptions,
                        repo: "owner/repo",
                        run: runner,
                        fetch: fetcher,
                    }),
                now: () => new Date(current),
            },
        )
        writeResult(
            result,
            text => stdout.push(text),
            text => stderr.push(text),
        )
        return {
            root,
            file,
            trace,
            stdout,
            stderr,
            childCalls,
            fetchCalls,
            result,
        }
    }

    const removeRoot = async (root: string) =>
        rm(root, { recursive: true, force: true })

    const assertTokenLeakLocations = async (
        state: Awaited<ReturnType<typeof makeIntegration>>,
        shouldBePersisted: boolean,
    ) => {
        const files: { path: string; contents: string }[] = []
        const collect = async (directory: string) => {
            for (const entry of await readdir(directory, {
                withFileTypes: true,
            })) {
                const path = join(directory, entry.name)
                if (entry.isDirectory()) await collect(path)
                else
                    files.push({
                        path,
                        contents: await readFileFromDisk(path, "utf8"),
                    })
            }
        }
        await collect(state.root)
        const textFiles = files.map(file => file.contents).join("\n")
        const tokenLines = textFiles
            .split(/\r?\n/u)
            .filter(line => line === `SURVEY_DEPLOY_TOKEN='${persistedToken}'`)
        expect(tokenLines).toHaveLength(shouldBePersisted ? 1 : 0)
        expect(
            files.some(file => /\.dev\.vars\..*\.tmp$/u.test(file.path)),
        ).toBe(false)
        expect(
            JSON.stringify({
                result: state.result,
                stdout: state.stdout,
                stderr: state.stderr,
                childCalls: state.childCalls,
                fetchBodiesAndUrls: state.fetchCalls.map(({ url, body }) => ({
                    url,
                    body,
                })),
            }),
        ).not.toContain(persistedToken)
        for (const request of state.fetchCalls) {
            if (request.authorization !== undefined)
                expect(request.authorization).toBe(`Bearer ${persistedToken}`)
        }
        const authCount = state.fetchCalls.filter(
            request => request.authorization === `Bearer ${persistedToken}`,
        ).length
        expect(authCount).toBe(state.fetchCalls.length)
        expect(textFiles.split(persistedToken).length - 1).toBe(
            shouldBePersisted ? 1 : 0,
        )
    }

    it("アカウント選択後に操作・dispatch を完了し token を追記する", async () => {
        const runState = await makeIntegration()
        try {
            expect(
                runState.result.code,
                JSON.stringify({
                    result: runState.result,
                    trace: runState.trace,
                }),
            ).toBe(0)
            expect(
                runState.trace.indexOf("read:SURVEY_DEPLOY_TOKEN"),
            ).toBeLessThan(runState.trace.indexOf("fetch:dispatch"))
            expect(
                runState.trace.lastIndexOf("write:CLOUDFLARE_ACCOUNT_ID"),
            ).toBeGreaterThan(runState.trace.indexOf("fetch:dispatch"))
            expect(
                runState.trace.lastIndexOf("write:SURVEY_DEPLOY_TOKEN"),
            ).toBeGreaterThan(runState.trace.indexOf("fetch:dispatch"))
            const bytes = await readFileFromDisk(runState.file, "utf8")
            expect(bytes.startsWith("OTHER=pre-existing\r\n")).toBe(true)
            expect(bytes).toContain(
                `CLOUDFLARE_ACCOUNT_ID='${promptAccountId}'`,
            )
            expect(bytes).toContain(`SURVEY_DEPLOY_TOKEN='${persistedToken}'`)
            expect(bytes).toContain("OTHER=")
            expect(runState.stderr.join("")).toContain(
                "再配備トークンを .dev.vars に記録しました。",
            )
            expect(runState.result.lines.join(" ")).not.toContain(
                "再配備トークンを .dev.vars に記録しました。",
            )
            expect(runState.fetchCalls[0]?.authorization).toBe(
                `Bearer ${persistedToken}`,
            )
            expect(runState.fetchCalls[0]?.body).not.toContain(persistedToken)
            expect(runState.fetchCalls[0]?.url).not.toContain(persistedToken)
            const tokenLine = bytes
                .split(/\r?\n/u)
                .filter(line => line.startsWith("SURVEY_DEPLOY_TOKEN="))
            expect(tokenLine).toEqual([
                `SURVEY_DEPLOY_TOKEN='${persistedToken}'`,
            ])
            expect(
                runState.childCalls.map(call => JSON.stringify(call)).join(" "),
            ).not.toContain(persistedToken)
            expect(await readdir(runState.root)).not.toContain(".dev.vars.tmp")
            await assertTokenLeakLocations(runState, true)
        } finally {
            await removeRoot(runState.root)
        }
    })

    it("環境指定の account では token のみ追記し次回は file token を使う", async () => {
        const first = await makeIntegration({
            accountFromEnv: true,
            initial: "OTHER=preserved\r\n",
        })
        try {
            expect(first.result.code).toBe(0)
            const beforeSecond = await readFileFromDisk(first.file)
            expect(beforeSecond.toString()).toContain(
                `SURVEY_DEPLOY_TOKEN='${persistedToken}'`,
            )
            expect(beforeSecond.toString()).not.toContain(
                "CLOUDFLARE_ACCOUNT_ID=",
            )
            expect(beforeSecond.toString()).toContain("OTHER=preserved\r\n")
            const second = await makeIntegration({
                accountFromEnv: true,
                tokenInEnv: false,
                initial: beforeSecond.toString(),
            })
            try {
                expect(second.result.code).toBe(0)
                expect(second.fetchCalls[0]?.authorization).toBe(
                    `Bearer ${persistedToken}`,
                )
                expect(await readFileFromDisk(second.file)).toEqual(
                    beforeSecond,
                )
                expect(second.stderr.join("")).not.toContain(
                    "再配備トークンを .dev.vars に記録しました。",
                )
                await assertTokenLeakLocations(second, true)
            } finally {
                await removeRoot(second.root)
            }
        } finally {
            await removeRoot(first.root)
        }
    })

    it("account が環境指定で token から新規作成する .dev.vars は 0600", async () => {
        const state = await makeIntegration({
            accountFromEnv: true,
            initial: undefined,
        })
        try {
            expect(state.result.code).toBe(0)
            expect((await stat(state.file)).mode & 0o777).toBe(0o600)
            expect(await readFileFromDisk(state.file, "utf8")).toContain(
                `SURVEY_DEPLOY_TOKEN='${persistedToken}'`,
            )
        } finally {
            await removeRoot(state.root)
        }
    })

    it("token 保存失敗後も account 行を保ち再操作や再 dispatch をしない", async () => {
        const failed = await makeIntegration({ failTokenWrite: true })
        try {
            expect(failed.result.code).toBe(1)
            expect(failed.result.lines).toContain(
                "error: unavailable: 操作と再配備の起動要求は完了しましたが、再配備トークンを .dev.vars に記録できません。書き込み権限と対象行を確認し、必要なら SURVEY_DEPLOY_TOKEN を手動で設定してください。保存のための再配備は不要です。",
            )
            expect(
                failed.trace.filter(item => item === "fetch:dispatch"),
            ).toHaveLength(1)
            expect(
                failed.trace.filter(
                    item => item === "write:SURVEY_DEPLOY_TOKEN",
                ),
            ).toHaveLength(1)
            const bytes = await readFileFromDisk(failed.file, "utf8")
            expect(bytes).toContain(
                `CLOUDFLARE_ACCOUNT_ID='${promptAccountId}'`,
            )
            expect(bytes).not.toContain("SURVEY_DEPLOY_TOKEN=")
            expect(
                JSON.stringify({
                    failed: failed.result,
                    stdout: failed.stdout,
                    stderr: failed.stderr,
                    childCalls: failed.childCalls,
                    fetchCalls: failed.fetchCalls,
                    bytes,
                }),
            ).not.toContain("private fake-deploy-token")
            await assertTokenLeakLocations(failed, false)
        } finally {
            await removeRoot(failed.root)
        }
    })

    it.each([401, 403])(
        "dispatch の %i 応答では token を保存しない",
        async status => {
            const failed = await makeIntegration({ status })
            try {
                expect(failed.result.code).toBe(1)
                expect(failed.fetchCalls).toHaveLength(1)
                expect(
                    await readFileFromDisk(failed.file, "utf8"),
                ).not.toContain("SURVEY_DEPLOY_TOKEN=")
                expect(failed.trace).not.toContain("write:SURVEY_DEPLOY_TOKEN")
                await assertTokenLeakLocations(failed, false)
            } finally {
                await removeRoot(failed.root)
            }
        },
    )

    it.each([
        ["同じ値", `SURVEY_DEPLOY_TOKEN='${persistedToken}'\n`],
        ["別の値", "SURVEY_DEPLOY_TOKEN='different-token'\n"],
        ["空値", "SURVEY_DEPLOY_TOKEN=\n"],
    ])("既存 token 行の%sを上書きしない", async (_label, line) => {
        const state = await makeIntegration({
            accountFromEnv: true,
            initial: line,
        })
        try {
            expect(state.result.code).toBe(0)
            expect(await readFileFromDisk(state.file, "utf8")).toBe(line)
            expect(state.stderr.join("")).not.toContain(
                "再配備トークンを .dev.vars に記録しました。",
            )
        } finally {
            await removeRoot(state.root)
        }
    })

    it.each([
        ["dry-run", ["publish", id, "--env", "develop", "--dry-run"], true],
        [
            "deploy なし",
            ["publish", id, "--env", "develop", "--no-deploy"],
            true,
        ],
        ["gh route", ["publish", id, "--env", "develop"], false],
    ] as const)(
        "%s では token 行を作らない",
        async (_label, args, tokenInEnv) => {
            const state = await makeIntegration({
                accountFromEnv: true,
                tokenInEnv,
                args: [...args],
            })
            try {
                expect(state.result.code).toBe(0)
                const bytes = await readFileFromDisk(state.file, "utf8")
                expect(bytes).toBe("OTHER=pre-existing\r\n")
                expect(state.stderr.join("")).not.toContain(
                    "再配備トークンを .dev.vars に記録しました。",
                )
                if (_label === "gh route")
                    expect(
                        state.childCalls.some(
                            call =>
                                call.command === "gh" &&
                                call.args[0] === "workflow",
                        ),
                    ).toBe(true)
                else expect(state.fetchCalls).toHaveLength(0)
                await assertTokenLeakLocations(state, false)
            } finally {
                await removeRoot(state.root)
            }
        },
    )
})

describe("survey CLI add", () => {
    it("allows an empty config and reads only the selected index", async () => {
        const calls: string[] = []
        const remote = makeRemote(
            {
                async readConfigValue() {
                    calls.push("config")
                    return undefined
                },
                async readIndex(env) {
                    calls.push(`index:${env}`)
                    return undefined
                },
                async writeConfigValue() {
                    calls.push("write")
                },
            },
            calls,
        )
        const createId = vi.fn(() => generatedId)
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(remote),
                createId,
            },
        )
        expect(result.lines[0]).toMatch(/^add: created /)
        expect(calls).toEqual(["config", "index:develop", "write"])
        expect(createId).toHaveBeenCalledOnce()
    })

    it("allows registration when every configured id exists in the selected index", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                const past = createValidSurveyConfig()
                past.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
                past.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
                return JSON.stringify(past)
            },
            async readIndex(env) {
                calls.push(env)
                return index(id)
            },
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote),
        )
        expect(result.code).toBe(0)
        expect(result.lines).toHaveLength(1)
        expect(calls).toEqual(["develop"])
    })

    it("refuses when a before-start configured id is missing from the selected index", async () => {
        const beforeStart = JSON.parse(configValue)
        beforeStart.surveys[0].opensAt = "2026-11-17T00:00:00+09:00"
        beforeStart.surveys[0].closesAt = "2026-11-19T00:00:00+09:00"
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(beforeStart)
            },
            async readIndex(env) {
                return env === "production" ? index(id) : undefined
            },
        })
        const createId = vi.fn(() => generatedId)
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(remote),
                createId,
                readFile: () =>
                    JSON.stringify({ ...newDraft, closesAt: "2026-11-16" }),
            },
        )
        expect(result.lines).toEqual([
            "error: refused: この環境に未集計のアンケートがあります。集計を待つか、開始前なら remove、開催中なら締切を前倒しして配備し、集計を待ってください。",
        ])
        expect(createId).not.toHaveBeenCalled()
    })

    it("treats a zero-response record as aggregated", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                const past = createValidSurveyConfig()
                past.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
                past.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
                return JSON.stringify(past)
            },
            async readIndex() {
                return {
                    schemaVersion: 1 as const,
                    surveys: [
                        {
                            id,
                            opensAt: "2026-10-01T00:00:00+09:00",
                            closesAt: "2026-11-01T00:00:00+09:00",
                            outcome: "empty" as const,
                        },
                    ],
                }
            },
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote),
        )
        expect(result.code).toBe(0)
    })

    it.each(["auth", "unavailable", "parse"] as const)(
        "fails closed on %s index read errors without exposing secrets",
        async kind => {
            const writeConfigValue = vi.fn()
            const remote = makeRemote({
                async readIndex(env) {
                    if (env === "develop")
                        throw Object.assign(new Error("BODY-SECRET"), { kind })
                    return undefined
                },
                writeConfigValue,
            })
            const result = await run(
                ["add", "--file", "draft.json", "--env", "develop"],
                deps(remote),
            )
            expect(result.code).toBe(1)
            expect(result.lines.join(" ")).not.toContain("BODY-SECRET")
            expect(result.lines[0]).toMatch(
                /^error: (auth|unavailable|invalid):/,
            )
            expect(writeConfigValue).not.toHaveBeenCalled()
        },
    )

    it("rejects a returned index that does not pass the shared schema", async () => {
        const writeConfigValue = vi.fn()
        const remote = makeRemote({
            async readIndex() {
                return {
                    schemaVersion: 99,
                    surveys: [],
                    secret: "BODY-SECRET",
                } as never
            },
            writeConfigValue,
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote),
        )
        expect(result.lines[0]).toMatch(/^error: invalid:/)
        expect(result.lines.join(" ")).not.toContain("BODY-SECRET")
        expect(writeConfigValue).not.toHaveBeenCalled()
    })

    it("dry-run reads only the selected index and does not write or issue an id", async () => {
        const calls: string[] = []
        const remote = makeRemote(
            {
                async readConfigValue() {
                    calls.push("config")
                    return undefined
                },
                async readIndex(env) {
                    calls.push(`index:${env}`)
                    return undefined
                },
                async writeConfigValue() {
                    calls.push("write")
                },
            },
            calls,
        )
        const createId = vi.fn(() => generatedId)
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop", "--dry-run"],
            {
                ...deps(remote),
                createId,
            },
        )
        expect(result.lines[0]).toMatch(/^\[dry-run\] add: created /)
        expect(calls).toEqual(["config", "index:develop"])
        expect(createId).not.toHaveBeenCalled()
    })

    it("does not fail a dry-run when an existing configured id equals the first placeholder id", async () => {
        const collidingId = "123e4567-e89b-42d3-a456-000000000000"
        const past = createValidSurveyConfig()
        past.surveys[0]!.id = collidingId
        past.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
        past.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(past)
            },
            async readIndex() {
                return index(collidingId)
            },
        })

        const dryRun = await run(
            ["add", "--file", "draft.json", "--env", "develop", "--dry-run"],
            deps(remote),
        )
        const real = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote),
        )

        expect(dryRun.code).toBe(0)
        expect(dryRun.lines[0]).toMatch(/^\[dry-run\] add: created /)
        expect(dryRun.lines[0]).not.toContain(collidingId)
        expect(real.code).toBe(0)
    })

    it("accepts a specified date deadline and returns exactly one line", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                return undefined
            },
            async readIndex() {
                return undefined
            },
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote),
        )
        expect(result.lines).toHaveLength(1)
        expect(result.code).toBe(0)
    })

    it("returns not-found for an unknown explicit id without creating a survey", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                return configValue
            },
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(remote),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, id: "survey-missing" }),
            },
        )
        expect(result.lines[0]).toMatch(/^error: not-found:/)
    })

    it("refuses a deadline at or after the current deadline", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                return configValue
            },
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(remote),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, closesAt: "2026-12-02" }),
            },
        )
        expect(result.lines[0]).toContain("締切は現在の締切より前の日付")
    })

    it("refuses a deadline at or before opening and uses the fixed no-earlier-midnight sentence", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                return configValue
            },
        })
        const atOpening = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(remote),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, closesAt: "2026-11-01" }),
            },
        )
        expect(atOpening.lines[0]).toMatch(/^error: invalid:/)

        const sameDayConfig = JSON.stringify({
            surveys: [
                {
                    ...createValidSurveyConfig().surveys[0],
                    opensAt: "2026-11-01T00:00:00+09:00",
                    closesAt: "2026-11-02T00:00:00+09:00",
                },
            ],
        })
        const noEarlier = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(
                    makeRemote({
                        async readConfigValue() {
                            return sameDayConfig
                        },
                    }),
                ),
                now: () => new Date("2026-11-01T01:00:00+09:00"),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, closesAt: "2026-11-03" }),
            },
        )
        expect(noEarlier.lines).toEqual([
            "error: refused: 前倒しできません。自然な終了と集計を待ってください。",
        ])
    })

    it("refuses a deadline change only when the selected index contains the id and refuses reopening a closed survey", async () => {
        const aggregated = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(
                    makeRemote({
                        async readConfigValue() {
                            return configValue
                        },
                        async readIndex(env) {
                            return env === "develop" ? index(id) : undefined
                        },
                    }),
                ),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, closesAt: "2026-11-30" }),
            },
        )
        expect(aggregated.lines[0]).toMatch(/^error: refused:/)

        const closed = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(
                    makeRemote({
                        async readConfigValue() {
                            return configValue
                        },
                    }),
                ),
                now: () => new Date("2026-12-02T00:00:00Z"),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, closesAt: "2026-12-31" }),
            },
        )
        expect(closed.lines[0]).toContain(
            "終了済みのアンケートは再開できません",
        )

        const otherEnvironmentOnly = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(
                    makeRemote({
                        async readConfigValue() {
                            return configValue
                        },
                        async readIndex(env) {
                            return env === "production" ? index(id) : undefined
                        },
                    }),
                ),
                readFile: () =>
                    JSON.stringify({ ...updateDraft, closesAt: "2026-11-30" }),
            },
        )
        expect(otherEnvironmentOnly.code).toBe(0)
        expect(otherEnvironmentOnly.lines[0]).toMatch(/^add: updated /)
    })

    it("refuses registration when the configured id is recorded only in the other environment", async () => {
        const past = createValidSurveyConfig()
        past.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
        past.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
        const selectedReads: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(past)
            },
            async readIndex(env) {
                selectedReads.push(env)
                return env === "production" ? undefined : index(id)
            },
        })

        const result = await run(
            ["add", "--file", "draft.json", "--env", "production"],
            deps(remote),
        )

        expect(result.code).toBe(1)
        expect(result.lines[0]).toBe(
            "error: refused: この環境に未集計のアンケートがあります。集計を待つか、開始前なら remove、開催中なら締切を前倒しして配備し、集計を待ってください。",
        )
        expect(selectedReads).toEqual(["production"])
    })

    it("keeps identical drafts and issued identifiers independent across environments", async () => {
        const configReads: string[] = []
        const configs = new Map<string, string | undefined>([
            ["production", undefined],
            ["develop", undefined],
        ])
        const writes: Array<[string, string]> = []
        const remote = makeRemote({
            async readConfigValue(env) {
                configReads.push(env)
                return configs.get(env)
            },
            async readIndex() {
                return undefined
            },
            async writeConfigValue(env, value) {
                writes.push([env, value])
                configs.set(env, value)
            },
        })
        const issueIds = vi
            .fn()
            .mockReturnValueOnce("123e4567-e89b-42d3-a456-426614174001")
            .mockReturnValueOnce("123e4567-e89b-42d3-a456-426614174002")
        const args = ["add", "--file", "draft.json"]

        const production = await run([...args, "--env", "production"], {
            ...deps(remote),
            createId: issueIds,
        })
        const develop = await run([...args, "--env", "develop"], {
            ...deps(remote),
            createId: issueIds,
        })

        expect(production.code).toBe(0)
        expect(develop.code).toBe(0)
        expect(configReads).toEqual(["production", "develop"])
        expect(writes.map(([env]) => env)).toEqual(["production", "develop"])
        expect(JSON.parse(configs.get("production")!).surveys[0].id).toBe(
            "123e4567-e89b-42d3-a456-426614174001",
        )
        expect(JSON.parse(configs.get("develop")!).surveys[0].id).toBe(
            "123e4567-e89b-42d3-a456-426614174002",
        )
    })

    it("rejects a config that exceeds the environment variable byte limit", async () => {
        const oversized = {
            ...newDraft,
            questions: newDraft.questions.map(question => ({
                ...question,
                title: { ja: "調査".repeat(9000), en: "Survey" },
            })),
        }
        const remote = makeRemote({
            async readConfigValue() {
                return undefined
            },
            async readIndex() {
                return undefined
            },
            async writeConfigValue() {
                throw new Error("oversized config must not be written")
            },
        })

        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote, { readFile: () => JSON.stringify(oversized) }),
        )

        expect(result.lines[0]).toMatch(/^error: too-large:/)
    })
})

describe("survey CLI status and output", () => {
    it("reads only the selected environment config and formats its byte size in decimal KB", async () => {
        const selected = createValidSurveyConfig()
        selected.surveys[0]!.questions[0]!.title.ja = "調査".repeat(600)
        const selectedValue = JSON.stringify(selected)
        const configReads: string[] = []
        const remote = makeRemote({
            async readConfigValue(env) {
                configReads.push(env)
                return env === "develop" ? selectedValue : undefined
            },
            async readIndex() {
                return undefined
            },
        })

        const result = await run(["status", "--env", "develop"], deps(remote))

        expect(configReads).toEqual(["develop"])
        expect(result.lines[0]).toBe(
            `status: env=develop surveys 1, config ${(Buffer.byteLength(selectedValue) / 1000).toFixed(1)}/48 KB`,
        )
    })

    it("treats a missing selected environment config as empty", async () => {
        const configReads: string[] = []
        const remote = makeRemote({
            async readConfigValue(env) {
                configReads.push(env)
                return undefined
            },
            async readIndex() {
                return undefined
            },
        })

        const result = await run(
            ["status", "--env", "production"],
            deps(remote),
        )

        expect(configReads).toEqual(["production"])
        expect(result.lines).toEqual(["status: env=production no surveys"])
    })

    it("maps an uncreated environment write to the fixed failure line", async () => {
        const remote = makeRemote({
            async readConfigValue(_env) {
                return JSON.stringify({ surveys: [] })
            },
            async readIndex() {
                return undefined
            },
            async writeConfigValue(_env, _value) {
                throw new RemoteError("no-environment")
            },
        })

        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            deps(remote),
        )

        expect(result).toEqual({
            code: 1,
            lines: [
                "error: no-environment: GitHub の環境が未作成か、権限が足りません。DEVELOP.md 6.2.1 の手順で環境を作り、gh auth status で権限を確かめてください",
            ],
        })
    })

    it("returns the heading and rows for config-only, r2-only, and invalid visibility records", async () => {
        const withConfigOnly = createValidSurveyConfig()
        withConfigOnly.surveys.push({
            ...withConfigOnly.surveys[0]!,
            id: "survey-config-only",
            opensAt: "2026-12-10T00:00:00+09:00",
            closesAt: "2026-12-20T00:00:00+09:00",
        })
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(withConfigOnly)
            },
            async readIndex() {
                return {
                    schemaVersion: 1,
                    surveys: [
                        ...index(id).surveys,
                        {
                            id: "survey-r2-only",
                            opensAt: "2026-10-01T00:00:00+09:00",
                            closesAt: "2026-11-01T00:00:00+09:00",
                            outcome: "result",
                        },
                    ],
                }
            },
            async readVisibility(_env, surveyId) {
                return surveyId === id ? "invalid" : "hidden"
            },
        })
        const result = await run(
            ["status", "--env", "production"],
            deps(remote),
        )
        expect(result.lines[0]).toMatch(
            /^status: env=production surveys 3, config \d+\.\d\/48 KB$/,
        )
        expect(
            result.lines.some(line => line.includes("!invalid-visibility")),
        ).toBe(true)
        expect(result.lines.some(line => line.endsWith("config"))).toBe(true)
        expect(result.lines.some(line => line.endsWith("r2-only"))).toBe(true)
        expect(result.lines.length).toBeGreaterThan(1)
    })

    it("returns the fixed empty heading and fails on an invalid index without exposing its body", async () => {
        const empty = await run(["status", "--env", "develop"], {
            ...deps(
                makeRemote({
                    async readConfigValue() {
                        return undefined
                    },
                    async readIndex() {
                        return undefined
                    },
                }),
            ),
        })
        expect(empty.lines).toEqual(["status: env=develop no surveys"])

        const invalid = await run(["status", "--env", "develop"], {
            ...deps(
                makeRemote({
                    async readIndex() {
                        return {
                            schemaVersion: 99,
                            surveys: [],
                            secret: "BODY-SECRET",
                        } as never
                    },
                }),
            ),
        })
        expect(invalid.lines).toEqual([
            "error: invalid: 目録の形式が正しくありません",
        ])
        expect(invalid.lines.join(" ")).not.toContain("BODY-SECRET")
    })

    it("uses one line for every non-status command and only fixed refusal text", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                return undefined
            },
            async readIndex() {
                return undefined
            },
        })
        const result = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            {
                ...deps(remote),
                readFile: () => "SECRET-DRAFT",
            },
        )
        expect(result.lines).toHaveLength(1)
        expect(result.lines.join(" ")).not.toContain("SECRET-DRAFT")
    })

    it("publishes an indexed result and starts the selected deployment", async () => {
        const calls: string[] = []
        const config = createValidSurveyConfig()
        config.surveys[0]!.closesAt = "2026-11-10T00:00:00+09:00"
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(config)
            },
            async readIndex() {
                calls.push("index")
                return {
                    schemaVersion: 1,
                    surveys: [
                        {
                            id,
                            opensAt: "2026-11-01T00:00:00+09:00",
                            closesAt: "2026-11-10T00:00:00+09:00",
                            outcome: "result",
                        },
                    ],
                }
            },
            async readVisibility() {
                calls.push("visibility")
                return "hidden"
            },
            async readResult() {
                calls.push("result")
                return {
                    schemaVersion: 1,
                    id,
                    opensAt: "2026-11-01T00:00:00+09:00",
                    closesAt: "2026-11-10T00:00:00+09:00",
                    questions: [
                        {
                            id: "q-purpose",
                            kind: "single",
                            title: { ja: "主な目的は？", en: "Main purpose?" },
                            options: [
                                {
                                    id: "share",
                                    label: { ja: "共有", en: "Share" },
                                    percent: 100,
                                },
                            ],
                        },
                    ],
                }
            },
            async writeVisibility(env, surveyId, visible) {
                calls.push(`write:${env}:${surveyId}:${visible}`)
            },
            async startDeploy(ref) {
                calls.push(`deploy:${ref}`)
                return { route: "gh" as const }
            },
        })
        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            now: () => new Date("2026-11-15T12:00:00Z"),
        })
        expect(result).toEqual({
            code: 0,
            lines: [
                "publish: published survey-2026-a (develop); deploy started (develop)",
            ],
        })
        expect(calls).toEqual([
            "index",
            "visibility",
            "result",
            "write:develop:survey-2026-a:true",
            "deploy:develop",
        ])
    })

    it.each([
        [
            "upcoming",
            "2026-11-20T00:00:00+09:00",
            "result",
            "results would be lost",
        ],
        [
            "active",
            "2026-11-15T00:00:00+09:00",
            "result",
            "results would be lost",
        ],
        ["closed", undefined, undefined, "not aggregated: develop"],
        ["empty", "2026-11-10T00:00:00+09:00", "empty", "nothing to publish"],
    ] as const)(
        "refuses a %s survey before writing",
        async (stage, opensAt, outcome, reason) => {
            const calls: string[] = []
            const config = createValidSurveyConfig()
            if (stage !== "closed") {
                config.surveys[0]!.opensAt = opensAt!
                config.surveys[0]!.closesAt = "2026-12-01T00:00:00+09:00"
            }
            const remote = makeRemote({
                async readConfigValue() {
                    return JSON.stringify(config)
                },
                async readIndex() {
                    return outcome
                        ? {
                              schemaVersion: 1,
                              surveys: [
                                  {
                                      id,
                                      opensAt: "2026-11-01T00:00:00+09:00",
                                      closesAt: "2026-11-10T00:00:00+09:00",
                                      outcome,
                                  },
                              ],
                          }
                        : undefined
                },
                async readVisibility() {
                    return "hidden"
                },
                async writeVisibility() {
                    calls.push("write")
                },
                async startDeploy() {
                    calls.push("deploy")
                    return { route: "gh" as const }
                },
            })
            const result = await run(["publish", id, "--env", "develop"], {
                ...deps(remote),
                now: () =>
                    new Date(
                        stage === "upcoming"
                            ? "2026-11-15T00:00:00Z"
                            : stage === "active"
                              ? "2026-11-15T12:00:00Z"
                              : "2027-01-01T00:00:00Z",
                    ),
            })
            expect(result.lines[0]).toContain(`is ${stage}: ${reason}`)
            expect(calls).toEqual([])
        },
    )

    it("refuses an unknown id and invalid or mismatched results without writing", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return { broken: "SECRET" } as never
            },
            async writeVisibility() {
                calls.push("write")
            },
        })
        const lateDeps = {
            ...deps(remote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        }
        const missing = await run(
            ["publish", "survey-2026-b", "--env", "develop"],
            lateDeps,
        )
        expect(missing.lines[0]).toMatch(/^error: not-found:/)
        const invalid = await run(["publish", id, "--env", "develop"], lateDeps)
        expect(invalid.lines).toEqual([
            "error: invalid: 結果が目録と一致しません",
        ])
        expect(invalid.lines.join(" ")).not.toContain("SECRET")
        const mismatchRemote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult("survey-2026-b")
            },
            async writeVisibility() {
                calls.push("write")
            },
        })
        const mismatch = await run(["publish", id, "--env", "develop"], {
            ...deps(mismatchRemote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        })
        expect(mismatch.lines).toEqual([
            "error: invalid: 結果が目録と一致しません",
        ])
        expect(calls).toEqual([])
    })

    it("unpublishes despite a broken result body and overwrites invalid visibility", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "invalid"
            },
            async readResult() {
                calls.push("result")
                throw Object.assign(new Error("SECRET"), { kind: "parse" })
            },
            async writeVisibility(env, surveyId, visible) {
                calls.push(`write:${env}:${surveyId}:${visible}`)
            },
        })
        const result = await run(
            ["unpublish", id, "--env", "develop", "--no-deploy"],
            { ...deps(remote), now: () => new Date("2027-01-01T00:00:00Z") },
        )
        expect(result.lines).toEqual([
            "unpublish: hidden survey-2026-a (develop); deploy skipped (--no-deploy)",
        ])
        expect(calls).toEqual(["write:develop:survey-2026-a:false"])
    })

    it("overwrites invalid visibility when publishing instead of treating it as unchanged", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "invalid"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility(env, surveyId, visible) {
                calls.push(`write:${env}:${surveyId}:${visible}`)
            },
        })
        const result = await run(
            ["publish", id, "--env", "develop", "--no-deploy"],
            { ...deps(remote), now: () => new Date("2027-01-01T00:00:00Z") },
        )
        expect(result.lines).toEqual([
            "publish: published survey-2026-a (develop); deploy skipped (--no-deploy)",
        ])
        expect(calls).toEqual(["write:develop:survey-2026-a:true"])
    })

    it("starts deployment without rewriting an already desired flag", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "visible"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility() {
                calls.push("write")
            },
            async startDeploy(ref) {
                calls.push(`deploy:${ref}`)
                return { route: "gh" as const }
            },
        })
        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        })
        expect(result.lines).toEqual([
            "publish: unchanged survey-2026-a (develop); deploy started (develop)",
        ])
        expect(calls).toEqual(["deploy:develop"])
    })

    it("does not write when production has no release branch", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async listReleaseBranches() {
                return []
            },
            async writeVisibility() {
                calls.push("write")
            },
        })
        const lateDeps = {
            ...deps(remote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        }
        const result = await run(
            ["publish", id, "--env", "production"],
            lateDeps,
        )
        expect(result.lines[0]).toMatch(/^error: no-release:/)
        expect(calls).toEqual([])
    })

    it("reports deploy failure after saving the flag and supports dry-run without side effects", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async listReleaseBranches() {
                return [
                    { name: "release/a", committedAt: "2026-01-01T00:00:00Z" },
                    { name: "release/z", committedAt: "2026-01-01T00:00:00Z" },
                ]
            },
            async writeVisibility() {
                calls.push("write")
            },
            async startDeploy(ref) {
                calls.push(`deploy:${ref}`)
                throw new Error("SECRET")
            },
        })
        const lateDeps = {
            ...deps(remote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        }
        const failed = await run(
            ["publish", id, "--env", "production"],
            lateDeps,
        )
        expect(failed.lines).toEqual([
            "error: deploy: 外部サービスを利用できません。可視フラグは保存済み。同じコマンドの再実行で配備だけを起動できます。",
        ])
        expect(failed.lines.join(" ")).not.toContain("SECRET")
        expect(calls).toEqual(["write", "deploy:release/z"])
        calls.length = 0
        const dryRun = await run(
            ["publish", id, "--env", "production", "--dry-run"],
            lateDeps,
        )
        expect(dryRun.lines).toEqual([
            "[dry-run] publish: would publish survey-2026-a (production); would deploy release/z",
        ])
        expect(calls).toEqual([])
    })

    it("prunes a recorded closed survey using only the selected index and deletes its config", async () => {
        const pastSurvey = createValidSurveyConfig()
        pastSurvey.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
        pastSurvey.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(pastSurvey)
            },
            async readIndex(env) {
                calls.push(`index:${env}`)
                return index(id)
            },
            async writeConfigValue() {
                calls.push("write")
            },
            async deleteConfigValue() {
                calls.push("delete")
            },
        })
        const result = await run(["prune", "--env", "develop"], deps(remote))
        expect(result).toEqual({
            code: 0,
            lines: ["prune: removed survey-2026-a (surveys 1 -> 0)"],
        })
        expect(calls).toEqual(["index:develop", "delete"])
    })

    it("keeps an unaggregated closed survey with the selected environment and guidance", async () => {
        const pastSurvey = createValidSurveyConfig()
        pastSurvey.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
        pastSurvey.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(pastSurvey)
            },
            async readIndex(env) {
                calls.push(`index:${env}`)
                return undefined
            },
            async writeConfigValue() {
                calls.push("write")
            },
            async deleteConfigValue() {
                calls.push("delete")
            },
        })
        const result = await run(["prune", "--env", "develop"], deps(remote))
        expect(result.lines[0]).toContain(
            "kept survey-2026-a(not-aggregated: develop)",
        )
        expect(result.lines[0]).toMatch(
            / ; see DEVELOP\.md 5\.4 \/ survey-run \(not-aggregated\)$/,
        )
        expect(calls).toEqual(["index:develop"])
    })

    it("removes recorded closed surveys, keeps unrecorded closed surveys, and writes the selected config", async () => {
        const config = createValidSurveyConfig()
        config.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
        config.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
        config.surveys.push({
            ...config.surveys[0]!,
            id: "survey-2026-b",
            opensAt: "2026-08-01T00:00:00Z",
            closesAt: "2026-09-01T00:00:00Z",
        })
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(config)
            },
            async readIndex(env) {
                calls.push(`index:${env}`)
                return index(id)
            },
            async writeConfigValue(env, value) {
                calls.push(
                    `write:${env}:${JSON.parse(value)
                        .surveys.map((item: { id: string }) => item.id)
                        .join(",")}`,
                )
            },
            async deleteConfigValue(env) {
                calls.push(`delete:${env}`)
            },
        })
        const result = await run(["prune", "--env", "develop"], deps(remote))
        expect(result.lines[0]).toBe(
            "prune: removed survey-2026-a (surveys 2 -> 1); kept survey-2026-b(not-aggregated: develop) ; see DEVELOP.md 5.4 / survey-run (not-aggregated)",
        )
        expect(calls).toEqual(["index:develop", "write:develop:survey-2026-b"])
    })

    it.each([
        ["before-start", "2026-11-17T00:00:00Z", "2026-11-19T00:00:00Z"],
        ["active", "2026-11-01T00:00:00Z", "2026-12-01T00:00:00Z"],
    ])(
        "does not prune a %s survey even when its id is recorded",
        async (_stage, opensAt, closesAt) => {
            const config = createValidSurveyConfig()
            config.surveys[0]!.opensAt = opensAt
            config.surveys[0]!.closesAt = closesAt
            const calls: string[] = []
            const remote = makeRemote({
                async readConfigValue() {
                    return JSON.stringify(config)
                },
                async readIndex(env) {
                    calls.push(`index:${env}`)
                    return index(id)
                },
                async writeConfigValue() {
                    calls.push("write")
                },
                async deleteConfigValue() {
                    calls.push("delete")
                },
            })
            const result = await run(
                ["prune", "--env", "develop"],
                deps(remote),
            )
            expect(result.lines).toEqual(["prune: nothing to remove"])
            expect(calls).toEqual(["index:develop"])
        },
    )

    it.each(["auth", "unavailable", "parse"] as const)(
        "does not modify config when the %s index read fails for prune or remove",
        async kind => {
            const calls: string[] = []
            const remote = makeRemote({
                async readIndex(env) {
                    calls.push(`index:${env}`)
                    throw Object.assign(new Error("SECRET"), { kind })
                },
                async writeConfigValue() {
                    calls.push("write")
                },
                async deleteConfigValue() {
                    calls.push("delete")
                },
            })
            const prune = await run(["prune", "--env", "develop"], deps(remote))
            const remove = await run(
                ["remove", id, "--env", "develop"],
                deps(remote),
            )
            expect(prune.code).toBe(1)
            expect(remove.code).toBe(1)
            expect(`${prune.lines} ${remove.lines}`).not.toContain("SECRET")
            expect(calls).toEqual(["index:develop", "index:develop"])
        },
    )

    it("removes a configured survey before its start without requiring aggregation", async () => {
        const config = createValidSurveyConfig()
        config.surveys[0]!.opensAt = "2026-11-20T00:00:00Z"
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex(env) {
                calls.push(`index:${env}`)
                return undefined
            },
            async readConfigValue() {
                return JSON.stringify(config)
            },
            async writeConfigValue(env, value) {
                calls.push(`write:${env}:${JSON.parse(value).surveys.length}`)
            },
            async deleteConfigValue(env) {
                calls.push(`delete:${env}`)
            },
        })
        const result = await run(
            ["remove", id, "--env", "develop"],
            deps(remote),
        )
        expect(result).toEqual({
            code: 0,
            lines: ["remove: removed survey-2026-a (surveys 1 -> 0)"],
        })
        expect(calls).toEqual(["index:develop", "delete:develop"])
    })

    it("refuses active removal with a result-loss message and leaves config unchanged", async () => {
        const config = createValidSurveyConfig()
        config.surveys[0]!.opensAt = "2026-11-01T00:00:00Z"
        config.surveys[0]!.closesAt = "2026-12-01T00:00:00Z"
        const writes = vi.fn()
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(config)
            },
            async readIndex() {
                return index(id)
            },
            writeConfigValue: writes,
            deleteConfigValue: writes,
        })
        const active = await run(
            ["remove", id, "--env", "develop"],
            deps(remote),
        )
        expect(active.lines[0]).toContain(
            "error: refused: survey-2026-a is active",
        )
        expect(active.lines[0]).toContain("results would be lost")
        expect(writes).not.toHaveBeenCalled()
    })

    it("refuses unaggregated closed removal with a result-loss message and selected-environment guidance", async () => {
        const config = createValidSurveyConfig()
        config.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
        config.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
        const writes = vi.fn()
        const closedRemote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(config)
            },
            async readIndex() {
                return undefined
            },
            writeConfigValue: writes,
            deleteConfigValue: writes,
        })
        const closed = await run(
            ["remove", id, "--env", "develop"],
            deps(closedRemote),
        )
        expect(closed.lines[0]).toContain(
            "results would be lost; not aggregated: develop",
        )
        expect(closed.lines[0]).toMatch(
            / ; see DEVELOP\.md 5\.4 \/ survey-run \(not-aggregated\)$/,
        )
        expect(writes).not.toHaveBeenCalled()
    })

    it("removes a closed and aggregated survey through deleteConfigValue", async () => {
        const config = createValidSurveyConfig()
        config.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
        config.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(config)
            },
            async readIndex(env) {
                calls.push(`index:${env}`)
                return index(id)
            },
            async writeConfigValue(env) {
                calls.push(`write:${env}`)
            },
            async deleteConfigValue(env) {
                calls.push(`delete:${env}`)
            },
        })
        const result = await run(
            ["remove", id, "--env", "develop"],
            deps(remote),
        )
        expect(result.lines[0]).toBe(
            "remove: removed survey-2026-a (surveys 1 -> 0)",
        )
        expect(calls).toEqual(["index:develop", "delete:develop"])
    })

    it("fails closed on a malformed selected index without touching either config", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readIndex(env) {
                calls.push(`index:${env}`)
                return { schemaVersion: 99, surveys: [] } as never
            },
            async writeConfigValue() {
                calls.push("write")
            },
            async deleteConfigValue() {
                calls.push("delete")
            },
        })
        const prune = await run(["prune", "--env", "develop"], deps(remote))
        const remove = await run(
            ["remove", id, "--env", "develop"],
            deps(remote),
        )
        expect(prune.lines[0]).toMatch(/^error: invalid:/)
        expect(remove.lines[0]).toMatch(/^error: invalid:/)
        expect(calls).toEqual(["index:develop", "index:develop"])
    })

    it("reports missing ids and supports dry-run without writing or deleting", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return JSON.stringify({ surveys: [] })
            },
            async writeConfigValue() {
                calls.push("write")
            },
            async deleteConfigValue() {
                calls.push("delete")
            },
        })
        expect(
            (await run(["remove", id, "--env", "develop"], deps(remote)))
                .lines[0],
        ).toMatch(/^error: not-found:/)
        expect(
            (await run(["prune", "--env", "develop"], deps(remote))).lines,
        ).toEqual(["prune: nothing to remove"])
        const pastSurvey = createValidSurveyConfig()
        pastSurvey.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
        pastSurvey.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
        const dryRemote = makeRemote({
            async readConfigValue() {
                return JSON.stringify(pastSurvey)
            },
            async readIndex() {
                return index(id)
            },
            async writeConfigValue() {
                calls.push("write")
            },
            async deleteConfigValue() {
                calls.push("delete")
            },
        })
        const dryRemove = await run(
            ["remove", id, "--env", "develop", "--dry-run"],
            deps(dryRemote),
        )
        expect(dryRemove.lines[0]).toContain(
            "[dry-run] remove: would remove survey-2026-a",
        )
        const dryPrune = await run(
            ["prune", "--env", "develop", "--dry-run"],
            deps(dryRemote),
        )
        expect(dryPrune.code).toBe(0)
        expect(dryPrune.lines[0]).toBe(
            "[dry-run] prune: would remove survey-2026-a (surveys 1 -> 0)",
        )
        expect(calls).toEqual([])
    })
})

describe("survey CLI environment boundary", () => {
    it.each(["production", "develop"] as const)(
        "records the complete operation scope for every command in %s",
        async env => {
            const past = createValidSurveyConfig()
            past.surveys[0]!.opensAt = "2026-10-01T00:00:00Z"
            past.surveys[0]!.closesAt = "2026-11-01T00:00:00Z"
            const pastValue = JSON.stringify(past)
            const calls: string[] = []
            let activeCommand = ""
            const remote = makeRemote({
                async readConfigValue(selected) {
                    calls.push(`config:read:${selected}`)
                    return activeCommand === "add"
                        ? JSON.stringify({ surveys: [] })
                        : pastValue
                },
                async writeConfigValue(selected) {
                    calls.push(`config:write:${selected}`)
                },
                async deleteConfigValue(selected) {
                    calls.push(`config:delete:${selected}`)
                },
                async readIndex(selected) {
                    calls.push(`index:read:${selected}`)
                    return index(id)
                },
                async readVisibility(selected, surveyId) {
                    calls.push(`visibility:read:${selected}:${surveyId}`)
                    return activeCommand === "unpublish" ? "visible" : "hidden"
                },
                async readResult(selected, surveyId) {
                    calls.push(`result:read:${selected}:${surveyId}`)
                    return validResult(surveyId)
                },
                async writeVisibility(selected, surveyId, visible) {
                    calls.push(
                        `visibility:write:${selected}:${surveyId}:${visible}`,
                    )
                },
                async listReleaseBranches() {
                    calls.push("branches:read")
                    return [
                        {
                            name: "release/current",
                            committedAt: "2026-11-01T00:00:00Z",
                        },
                    ]
                },
                async startDeploy(ref) {
                    calls.push(`deploy:${ref}`)
                    return { route: "gh" as const }
                },
            })
            const commandCases = [
                {
                    name: "add",
                    argv: ["add", "--file", "draft.json", "--env", env],
                    file: JSON.stringify(newDraft),
                    expected: [
                        `config:read:${env}`,
                        `index:read:${env}`,
                        `config:write:${env}`,
                    ],
                },
                {
                    name: "status",
                    argv: ["status", "--env", env, "--repo", "owner/repo"],
                    expected: [
                        `config:read:${env}`,
                        `index:read:${env}`,
                        `visibility:read:${env}:${id}`,
                    ],
                },
                {
                    name: "publish",
                    argv: ["publish", id, "--env", env],
                    expected: [
                        `config:read:${env}`,
                        `index:read:${env}`,
                        `visibility:read:${env}:${id}`,
                        `result:read:${env}:${id}`,
                        ...(env === "production" ? ["branches:read"] : []),
                        `visibility:write:${env}:${id}:true`,
                        env === "production"
                            ? "deploy:release/current"
                            : "deploy:develop",
                    ],
                },
                {
                    name: "unpublish",
                    argv: ["unpublish", id, "--env", env],
                    expected: [
                        `config:read:${env}`,
                        `index:read:${env}`,
                        `visibility:read:${env}:${id}`,
                        ...(env === "production" ? ["branches:read"] : []),
                        `visibility:write:${env}:${id}:false`,
                        env === "production"
                            ? "deploy:release/current"
                            : "deploy:develop",
                    ],
                },
                {
                    name: "prune",
                    argv: ["prune", "--env", env],
                    expected: [
                        `config:read:${env}`,
                        `index:read:${env}`,
                        `config:delete:${env}`,
                    ],
                },
                {
                    name: "remove",
                    argv: ["remove", id, "--env", env],
                    expected: [
                        `config:read:${env}`,
                        `index:read:${env}`,
                        `config:delete:${env}`,
                    ],
                },
            ] as const

            for (const command of commandCases) {
                calls.length = 0
                activeCommand = command.name
                const result = await run(command.argv, {
                    ...deps(remote),
                    remote: undefined,
                    account: {
                        async resolveAccount(options) {
                            calls.push(
                                `account:resolve:${options?.checkWritable}`,
                            )
                            return {
                                id: "e".repeat(32),
                                source: "env" as const,
                            }
                        },
                        async persistAccount() {
                            calls.push("account:persist")
                        },
                    },
                    createRemote(options) {
                        calls.push(`remote:create:${options.accountId}`)
                        expect(options.repo).toBe(
                            command.name === "status"
                                ? "owner/repo"
                                : undefined,
                        )
                        expect(options.env).toEqual(process.env)
                        return remote
                    },
                    ...(command.name === "add"
                        ? { readFile: () => command.file }
                        : {}),
                    now: () =>
                        new Date(
                            command.name === "add"
                                ? current
                                : "2027-01-01T00:00:00Z",
                        ),
                })

                expect(result.code, `${command.name}: ${result.lines}`).toBe(0)
                if (command.name === "status")
                    expect(result.lines[0]).toMatch(
                        /^status: env=(production|develop) surveys 1,/,
                    )
                else expect(result.lines, command.name).toHaveLength(1)
                expect(calls, command.name).toEqual([
                    "account:resolve:true",
                    `remote:create:${"e".repeat(32)}`,
                    ...command.expected,
                    "account:persist",
                ])
            }
        },
    )

    it.each([
        ["add", ["add", "--file", "draft.json"]],
        ["status", ["status"]],
        ["publish", ["publish", id]],
        ["unpublish", ["unpublish", id]],
        ["prune", ["prune"]],
        ["remove", ["remove", id]],
    ] as const)(
        "rejects missing or invalid environment for %s before remote access",
        async (_name, args) => {
            for (const argv of [
                args,
                [...args, "--env", "staging"],
                [...args, "--env", "production", "--env", "develop"],
            ]) {
                const calls: string[] = []
                const remote = makeRemote({
                    async readConfigValue(env) {
                        calls.push(`config:read:${env}`)
                        return "SECRET-CONFIG"
                    },
                    async writeConfigValue(env) {
                        calls.push(`config:write:${env}`)
                    },
                    async deleteConfigValue(env) {
                        calls.push(`config:delete:${env}`)
                    },
                    async readIndex(env) {
                        calls.push(`index:read:${env}`)
                        return undefined
                    },
                    async readVisibility(env, surveyId) {
                        calls.push(`visibility:read:${env}:${surveyId}`)
                        return "hidden"
                    },
                    async writeVisibility(env, surveyId, visible) {
                        calls.push(
                            `visibility:write:${env}:${surveyId}:${visible}`,
                        )
                    },
                    async readResult(env, surveyId) {
                        calls.push(`result:read:${env}:${surveyId}`)
                        return undefined
                    },
                    async listReleaseBranches() {
                        calls.push("branches:read")
                        return []
                    },
                    async startDeploy(ref) {
                        calls.push(`deploy:${ref}`)
                        return { route: "gh" as const }
                    },
                })
                const result = await run(argv, deps(remote))

                expect(result.code).toBe(1)
                expect(result.lines).toHaveLength(1)
                expect(result.lines[0]).toMatch(/^error: usage:/)
                expect(result.lines.join(" ")).not.toContain("SECRET")
                expect(calls).toEqual([])
            }
        },
    )
})

describe("survey CLI account integration", () => {
    const commands = (env: "production" | "develop") =>
        [
            ["status", ["status", "--env", env]],
            ["add", ["add", "--file", "draft.json", "--env", env]],
            ["publish", ["publish", id, "--env", env]],
            ["unpublish", ["unpublish", id, "--env", env]],
            ["prune", ["prune", "--env", env]],
            ["remove", ["remove", id, "--env", env]],
        ] as const

    it.each(["production", "develop"] as const)(
        "resolves the account before creating the scoped remote and reading for %s",
        async env => {
            for (const [name, argv] of commands(env)) {
                const calls: string[] = []
                const account = {
                    async resolveAccount(options?: {
                        checkWritable?: boolean
                    }) {
                        calls.push(`account:${options?.checkWritable}`)
                        return { id: "b".repeat(32), source: "env" as const }
                    },
                    async persistAccount() {
                        calls.push("persist")
                    },
                }
                const remote = makeRemote({
                    async readConfigValue(selected) {
                        calls.push(`config:${selected}`)
                        return undefined
                    },
                    async readIndex(selected) {
                        calls.push(`index:${selected}`)
                        return undefined
                    },
                })
                const createRemote = vi.fn(options => {
                    calls.push(`remote:${options.accountId}:${options.repo}`)
                    return remote
                })
                const deployToken = "fake-deploy-token-1234"
                const resolvedToken = {
                    token: deployToken,
                    source: "env" as const,
                    pendingSave: true,
                }
                const resolvesToken = name === "publish" || name === "unpublish"
                const result = await run(argv, {
                    account,
                    createRemote,
                    deployToken: {
                        async resolveToken(options) {
                            calls.push(`token:${options.checkWritable}`)
                            return resolvesToken ? resolvedToken : undefined
                        },
                        async persistToken() {},
                    },
                    env: {
                        SAMPLE_ENV: "snapshot",
                        SURVEY_DEPLOY_TOKEN: deployToken,
                    },
                    readFile: () => JSON.stringify(newDraft),
                    now: () => new Date("2027-01-01T00:00:00Z"),
                })

                expect(calls.slice(0, resolvesToken ? 4 : 3)).toEqual([
                    "account:true",
                    ...(resolvesToken ? ["token:true"] : []),
                    "remote:" + "b".repeat(32) + ":undefined",
                    `config:${env}`,
                ])
                expect(createRemote).toHaveBeenCalledWith({
                    repo: undefined,
                    accountId: "b".repeat(32),
                    env: {
                        SAMPLE_ENV: "snapshot",
                        SURVEY_DEPLOY_TOKEN: deployToken,
                    },
                    deployToken: resolvesToken ? deployToken : undefined,
                })
                expect(calls.includes("persist")).toBe(result.code === 0)
                if (result.code === 0) expect(calls.at(-1)).toBe("persist")
            }
        },
    )

    it.each(commands("develop"))(
        "does not resolve an account or construct a remote for invalid %s arguments",
        async (_name, argv) => {
            const account = {
                resolveAccount: vi.fn(async () => ({
                    id: "b".repeat(32),
                    source: "env" as const,
                })),
                persistAccount: vi.fn(async () => {}),
            }
            const createRemote = vi.fn(() => makeRemote())
            const readFile = vi.fn(() => "{}")
            const result = await run([...argv, "--bad-option"], {
                account,
                createRemote,
                readFile,
            })

            expect(result.code).toBe(1)
            expect(result.lines[0]).toMatch(/^error: usage:/)
            expect(account.resolveAccount).not.toHaveBeenCalled()
            expect(createRemote).not.toHaveBeenCalled()
            expect(readFile).not.toHaveBeenCalled()
        },
    )

    it("uses injected remote after account resolution and persists a prompted account only after success", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue(env) {
                calls.push(`config:${env}`)
                return undefined
            },
            async readIndex(env) {
                calls.push(`index:${env}`)
                return undefined
            },
        })
        const account = {
            async resolveAccount() {
                calls.push("resolve")
                return { id: "c".repeat(32), source: "prompt" as const }
            },
            async persistAccount() {
                calls.push("persist")
            },
        }
        const result = await run(["status", "--env", "develop"], {
            ...deps(remote),
            account,
        })

        expect(result.code).toBe(0)
        expect(calls).toEqual([
            "resolve",
            "config:develop",
            "index:develop",
            "persist",
        ])
    })

    it.each([
        [
            "config read",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        throw new Error("secret")
                    },
                }),
            ["status", "--env", "develop"],
        ],
        [
            "invalid config",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        return "not-json"
                    },
                }),
            ["status", "--env", "develop"],
        ],
        [
            "R2 read",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        return undefined
                    },
                    async readIndex() {
                        throw new RemoteError("unavailable")
                    },
                }),
            ["status", "--env", "develop"],
        ],
        [
            "unknown remote kind",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        throw Object.assign(new RemoteError("unavailable"), {
                            kind: "unknown",
                        })
                    },
                }),
            ["status", "--env", "develop"],
        ],
        [
            "config write",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        return undefined
                    },
                    async readIndex() {
                        return undefined
                    },
                    async writeConfigValue() {
                        throw new Error("secret")
                    },
                }),
            ["add", "--file", "draft.json", "--env", "develop"],
        ],
        [
            "registration refusal",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        return configValue
                    },
                    async readIndex() {
                        return undefined
                    },
                }),
            ["add", "--file", "draft.json", "--env", "develop"],
        ],
        [
            "R2 write",
            async () =>
                makeRemote({
                    async readConfigValue() {
                        return JSON.stringify({
                            surveys: [
                                {
                                    ...createValidSurveyConfig().surveys[0]!,
                                    opensAt: "2026-10-01T00:00:00Z",
                                    closesAt: "2026-11-01T00:00:00Z",
                                },
                            ],
                        })
                    },
                    async readIndex() {
                        return index(id)
                    },
                    async readVisibility() {
                        return "visible"
                    },
                    async writeVisibility() {
                        throw new Error("secret")
                    },
                }),
            ["unpublish", id, "--env", "develop"],
        ],
    ] as const)(
        "does not persist a prompt-selected ID after %s failure",
        async (_name, make, argv) => {
            const account = {
                async resolveAccount() {
                    return { id: "d".repeat(32), source: "prompt" as const }
                },
                persistAccount: vi.fn(async () => {}),
            }
            const remote = await make()
            const result = await run(argv, {
                ...deps(remote),
                account,
                ...(argv[0] === "add"
                    ? { readFile: () => JSON.stringify(newDraft) }
                    : {}),
            })

            expect(result.code).toBe(1)
            expect(result.lines[0]).toMatch(/^error:/)
            expect(account.persistAccount).not.toHaveBeenCalled()
        },
    )

    it("does not create a remote when account precheck fails", async () => {
        const account = {
            async resolveAccount() {
                throw new AccountError("storage-write")
            },
            persistAccount: vi.fn(async () => {}),
        }
        const createRemote = vi.fn(() => makeRemote())
        const result = await run(["status", "--env", "develop"], {
            account,
            createRemote,
        })

        expect(result.code).toBe(1)
        expect(result.lines[0]).toMatch(/^error:/)
        expect(createRemote).not.toHaveBeenCalled()
        expect(account.persistAccount).not.toHaveBeenCalled()
    })
})

describe("survey CLI deployment dispatch", () => {
    const publishIndex = index(id)
    const closedConfig = createValidSurveyConfig()
    closedConfig.surveys[0]!.opensAt = "2026-10-01T00:00:00+09:00"
    closedConfig.surveys[0]!.closesAt = "2026-11-01T00:00:00+09:00"
    const publishConfigValue = JSON.stringify(closedConfig)

    it("dry-run 対応コマンドごとにアカウント確認と変更・永続化を制御する", async () => {
        const commands = [
            "add",
            "publish",
            "unpublish",
            "prune",
            "remove",
        ] as const

        for (const name of commands) {
            for (const dryRun of [true, false] as const) {
                const calls: string[] = []
                const pastValue = publishConfigValue
                const remote = makeRemote({
                    async readConfigValue() {
                        calls.push("config:read")
                        return name === "add" ? undefined : pastValue
                    },
                    async readIndex() {
                        calls.push("index:read")
                        return name === "add" ? undefined : publishIndex
                    },
                    async writeConfigValue() {
                        calls.push("config:write")
                    },
                    async deleteConfigValue() {
                        calls.push("config:delete")
                    },
                    async readVisibility() {
                        calls.push("visibility:read")
                        return name === "unpublish" ? "visible" : "hidden"
                    },
                    async readResult() {
                        calls.push("result:read")
                        return validResult(id)
                    },
                    async writeVisibility() {
                        calls.push("visibility:write")
                    },
                    async listReleaseBranches() {
                        calls.push("branches:list")
                        return [
                            {
                                name: "release/dry-run-check",
                                committedAt: "2026-01-01T00:00:00Z",
                            },
                        ]
                    },
                    async startDeploy(ref) {
                        calls.push(`deploy:${ref}`)
                        return { route: "gh" as const }
                    },
                })
                const account = {
                    async resolveAccount(options?: {
                        checkWritable?: boolean
                    }) {
                        calls.push(`account:resolve:${options?.checkWritable}`)
                        return {
                            id: "7".repeat(32),
                            source: "prompt" as const,
                        }
                    },
                    async persistAccount() {
                        calls.push("account:persist")
                    },
                }
                const argv =
                    name === "add"
                        ? ["add", "--file", "draft.json", "--env", "develop"]
                        : name === "publish" || name === "unpublish"
                          ? [name, id, "--env", "develop", "--no-deploy"]
                          : name === "prune"
                            ? ["prune", "--env", "develop"]
                            : ["remove", id, "--env", "develop"]
                const result = await run(
                    [...argv, ...(dryRun ? ["--dry-run"] : [])],
                    {
                        ...deps(remote),
                        account,
                        ...(name === "add"
                            ? { readFile: () => JSON.stringify(newDraft) }
                            : {}),
                        now: () =>
                            new Date(
                                name === "add"
                                    ? current
                                    : "2027-01-01T00:00:00Z",
                            ),
                    },
                )

                expect(
                    result.code,
                    `${name} dryRun=${dryRun}: ${result.lines}`,
                ).toBe(0)
                expect(calls[0]).toBe(
                    `account:resolve:${dryRun ? "false" : "true"}`,
                )
                const mutations = calls.filter(call =>
                    [
                        "config:write",
                        "config:delete",
                        "visibility:write",
                    ].includes(call),
                )
                expect(
                    calls.filter(call => call.startsWith("deploy:")),
                ).toEqual([])
                if (dryRun) {
                    expect(mutations, name).toEqual([])
                    expect(calls).not.toContain("account:persist")
                } else {
                    expect(
                        calls.filter(call => call === "account:persist"),
                    ).toHaveLength(1)
                    expect(calls.at(-1)).toBe("account:persist")
                }
            }
        }
    })

    it.each(["auth", "unavailable", "parse", "no-environment"] as const)(
        "本番のリリース一覧で %s が起きたら変更や永続化をせず停止する",
        async kind => {
            const calls: string[] = []
            const remote = makeRemote({
                async readConfigValue() {
                    calls.push("config:read")
                    return publishConfigValue
                },
                async readIndex() {
                    calls.push("index:read")
                    return publishIndex
                },
                async readVisibility() {
                    calls.push("visibility:read")
                    return "hidden"
                },
                async readResult() {
                    calls.push("result:read")
                    return validResult(id)
                },
                async listReleaseBranches() {
                    calls.push("branches:list")
                    throw new RemoteError(kind)
                },
                async writeVisibility() {
                    calls.push("visibility:write")
                },
                async writeConfigValue() {
                    calls.push("config:write")
                },
                async deleteConfigValue() {
                    calls.push("config:delete")
                },
                async startDeploy() {
                    calls.push("deploy")
                    return { route: "gh" as const }
                },
            })
            const account = {
                async resolveAccount() {
                    calls.push("account:resolve")
                    return { id: "e".repeat(32), source: "prompt" as const }
                },
                async persistAccount() {
                    calls.push("account:persist")
                },
            }

            const result = await run(["publish", id, "--env", "production"], {
                ...deps(remote),
                account,
            })

            expect(result.code).toBe(1)
            expect(result.lines[0]).toMatch(/^error:/)
            expect(calls).toEqual([
                "account:resolve",
                "config:read",
                "index:read",
                "visibility:read",
                "result:read",
                "branches:list",
            ])
        },
    )

    it.each(["auth", "unavailable", "parse", "no-environment"] as const)(
        "develop の配備で %s が起きたらフラグ保存後に停止し永続化しない",
        async kind => {
            const calls: string[] = []
            const remote = makeRemote({
                async readConfigValue() {
                    calls.push("config:read")
                    return publishConfigValue
                },
                async readIndex() {
                    calls.push("index:read")
                    return publishIndex
                },
                async readVisibility() {
                    calls.push("visibility:read")
                    return "hidden"
                },
                async readResult() {
                    calls.push("result:read")
                    return validResult(id)
                },
                async writeVisibility() {
                    calls.push("visibility:write")
                },
                async listReleaseBranches() {
                    calls.push("branches:list")
                    return []
                },
                async startDeploy(ref) {
                    calls.push(`deploy:${ref}`)
                    throw new RemoteError(kind)
                },
            })
            const account = {
                async resolveAccount() {
                    calls.push("account:resolve")
                    return { id: "f".repeat(32), source: "prompt" as const }
                },
                async persistAccount() {
                    calls.push("account:persist")
                },
            }

            const result = await run(["publish", id, "--env", "develop"], {
                ...deps(remote),
                account,
            })

            expect(result.code).toBe(1)
            expect(result.lines[0]).toMatch(
                kind === "auth" ? /^error: auth:/ : /^error: deploy:/,
            )
            expect(calls).toEqual([
                "account:resolve",
                "config:read",
                "index:read",
                "visibility:read",
                "result:read",
                "visibility:write",
                "deploy:develop",
            ])
        },
    )

    it("環境ごとの配備先と同時刻ブランチの返却順を保ち repo を転送する", async () => {
        for (const env of ["develop", "production"] as const) {
            const calls: string[] = []
            const remote = makeRemote({
                async readConfigValue() {
                    return publishConfigValue
                },
                async readIndex() {
                    return publishIndex
                },
                async readVisibility() {
                    return "hidden"
                },
                async readResult() {
                    return validResult(id)
                },
                async listReleaseBranches() {
                    calls.push("branches:list")
                    return [
                        {
                            name: "release/first",
                            committedAt: "2026-01-01T00:00:00Z",
                        },
                        {
                            name: "release/second",
                            committedAt: "2026-01-01T00:00:00Z",
                        },
                    ]
                },
                async writeVisibility() {
                    calls.push("visibility:write")
                },
                async startDeploy(ref) {
                    calls.push(`deploy:${ref}`)
                    return { route: "gh" as const }
                },
            })
            const createRemote = vi.fn(() => remote)
            const account = {
                async resolveAccount() {
                    return { id: "9".repeat(32), source: "env" as const }
                },
                async persistAccount() {},
            }
            const result = await run(
                ["publish", id, "--env", env, "--repo", "owner/repo"],
                { ...deps(remote), remote: undefined, account, createRemote },
            )

            expect(result.code).toBe(0)
            expect(calls).toEqual([
                ...(env === "production" ? ["branches:list"] : []),
                "visibility:write",
                `deploy:${env === "develop" ? "develop" : "release/second"}`,
            ])
            expect(createRemote).toHaveBeenCalledWith({
                repo: "owner/repo",
                accountId: "9".repeat(32),
                env: process.env,
                deployToken: undefined,
            })
        }
    })

    it("本番のリリース一覧が空なら変更や永続化をしない", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return publishConfigValue
            },
            async readIndex() {
                return publishIndex
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async listReleaseBranches() {
                calls.push("branches:list")
                return []
            },
            async writeVisibility() {
                calls.push("visibility:write")
            },
            async startDeploy() {
                calls.push("deploy")
                return { route: "gh" as const }
            },
        })
        const account = {
            async resolveAccount() {
                return { id: "8".repeat(32), source: "prompt" as const }
            },
            persistAccount: vi.fn(async () => {}),
        }

        const result = await run(["publish", id, "--env", "production"], {
            ...deps(remote),
            account,
        })

        expect(result.lines[0]).toMatch(/^error: no-release:/)
        expect(calls).toEqual(["branches:list"])
        expect(account.persistAccount).not.toHaveBeenCalled()
    })

    it("no-deploy skips branch listing and deployment while persisting after success", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                calls.push("config")
                return publishConfigValue
            },
            async readIndex() {
                calls.push("index")
                return publishIndex
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility() {
                calls.push("write")
            },
            async listReleaseBranches() {
                calls.push("branches")
                return []
            },
            async startDeploy() {
                calls.push("deploy")
                return { route: "gh" as const }
            },
        })
        const account = {
            async resolveAccount() {
                calls.push("resolve")
                return { id: "f".repeat(32), source: "prompt" as const }
            },
            async persistAccount() {
                calls.push("persist")
            },
        }

        const result = await run(
            ["publish", id, "--env", "production", "--no-deploy"],
            { ...deps(remote), account },
        )

        expect(result.code).toBe(0)
        expect(result.lines[0]).toContain("deploy skipped (--no-deploy)")
        expect(calls).toEqual([
            "resolve",
            "config",
            "index",
            "write",
            "persist",
        ])
    })

    it("does not change visibility or persist when production branch listing fails", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return publishConfigValue
            },
            async readIndex() {
                return publishIndex
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility() {
                calls.push("write")
            },
            async listReleaseBranches() {
                calls.push("branches")
                throw new RemoteError("unavailable")
            },
            async startDeploy() {
                calls.push("deploy")
                return { route: "gh" as const }
            },
        })
        const account = {
            async resolveAccount() {
                return { id: "1".repeat(32), source: "prompt" as const }
            },
            persistAccount: vi.fn(async () => {}),
        }

        const result = await run(["publish", id, "--env", "production"], {
            ...deps(remote),
            account,
        })

        expect(result.code).toBe(1)
        expect(calls).toEqual(["branches"])
        expect(account.persistAccount).not.toHaveBeenCalled()
    })

    it("saves the develop visibility flag before deploy failure and does not persist the account", async () => {
        const calls: string[] = []
        const remote = makeRemote({
            async readConfigValue() {
                return publishConfigValue
            },
            async readIndex() {
                return publishIndex
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility() {
                calls.push("write")
            },
            async listReleaseBranches() {
                calls.push("branches")
                return []
            },
            async startDeploy() {
                calls.push("deploy")
                throw new RemoteError("unavailable")
            },
        })
        const account = {
            async resolveAccount() {
                return { id: "2".repeat(32), source: "prompt" as const }
            },
            persistAccount: vi.fn(async () => {}),
        }

        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            account,
        })

        expect(result.code).toBe(1)
        expect(calls).toEqual(["write", "deploy"])
        expect(account.persistAccount).not.toHaveBeenCalled()
    })

    it("does not persist an account when production has no release branch", async () => {
        const account = {
            async resolveAccount() {
                return { id: "3".repeat(32), source: "prompt" as const }
            },
            persistAccount: vi.fn(async () => {}),
        }
        const remote = makeRemote({
            async readConfigValue() {
                return publishConfigValue
            },
            async readIndex() {
                return publishIndex
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility() {
                throw new Error("must not write")
            },
            async listReleaseBranches() {
                return []
            },
        })

        const result = await run(["publish", id, "--env", "production"], {
            ...deps(remote),
            account,
        })

        expect(result.lines[0]).toMatch(/^error: no-release:/)
        expect(account.persistAccount).not.toHaveBeenCalled()
    })

    it("forwards --repo to the scoped remote used for deploy dispatch", async () => {
        const remote = makeRemote({
            async readConfigValue() {
                return publishConfigValue
            },
            async readIndex() {
                return publishIndex
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
        })
        const createRemote = vi.fn(() => remote)
        const account = {
            resolveAccount: vi.fn(async () => {
                return { id: "4".repeat(32), source: "env" as const }
            }),
            async persistAccount() {},
        }

        const result = await run(
            ["publish", id, "--env", "develop", "--repo", "owner/repo"],
            { ...deps(remote), remote: undefined, account, createRemote },
        )

        expect(result.code).toBe(0)
        expect(createRemote).toHaveBeenCalledWith({
            repo: "owner/repo",
            accountId: "4".repeat(32),
            env: process.env,
            deployToken: undefined,
        })
        expect(account.resolveAccount).toHaveBeenCalledWith({
            checkWritable: true,
        })
    })

    it.each([
        [
            "non-interactive",
            "error: unavailable: Cloudflare アカウントを選択できません。CLOUDFLARE_ACCOUNT_ID を環境変数または .dev.vars に指定してください。",
        ],
        [
            "cancelled",
            "error: refused: Cloudflare アカウントの選択を中止しました。",
        ],
        [
            "invalid-account",
            "error: invalid: Cloudflare アカウント ID の指定が正しくありません。",
        ],
        [
            "storage-read",
            "error: unavailable: Cloudflare アカウント ID の設定を読み取れません。",
        ],
    ] as const)("resolveAccount の %s を固定行にする", async (kind, line) => {
        const account = {
            async resolveAccount() {
                throw new AccountError(kind)
            },
            async persistAccount() {},
        }
        const result = await run(["status", "--env", "develop"], {
            ...deps(makeRemote()),
            account,
        })
        expect(result).toEqual({ code: 1, lines: [line] })
    })

    it("maps resolveAccount storage-write to the preflight row", async () => {
        const account = {
            async resolveAccount() {
                throw new AccountError("storage-write")
            },
            async persistAccount() {},
        }
        const result = await run(["status", "--env", "develop"], {
            ...deps(makeRemote()),
            account,
        })
        expect(result).toEqual({
            code: 1,
            lines: [
                "error: unavailable: Cloudflare アカウント ID を .dev.vars に記録できません。書き込み権限を確かめるか、CLOUDFLARE_ACCOUNT_ID を指定してください。",
            ],
        })
    })

    it.each([
        [
            "auth",
            "error: auth: GitHub または Cloudflare の認証または権限が必要です。",
        ],
        ["unavailable", "error: unavailable: 外部サービスを利用できません"],
        ["parse", "error: invalid: 外部サービスの応答を読み取れません"],
        [
            "no-environment",
            "error: no-environment: GitHub の環境が未作成か、権限が足りません。DEVELOP.md 6.2.1 の手順で環境を作り、gh auth status で権限を確かめてください",
        ],
    ] as const)("変更前の %s を固定行にする", async (kind, line) => {
        const remote = makeRemote({
            async readConfigValue() {
                throw new RemoteError(kind)
            },
        })
        const result = await run(["status", "--env", "develop"], deps(remote))
        expect(result).toEqual({ code: 1, lines: [line] })
    })

    it("returns only the post-operation account recording failure instead of the status table", async () => {
        const account = {
            async resolveAccount() {
                return { id: "a".repeat(32), source: "prompt" as const }
            },
            async persistAccount() {
                throw new AccountError("storage-write")
            },
        }
        const result = await run(["status", "--env", "develop"], {
            ...deps(makeRemote()),
            account,
        })
        expect(result).toEqual({
            code: 1,
            lines: [
                "error: unavailable: 操作は完了しましたが、Cloudflare アカウント ID を .dev.vars に記録できません。CLOUDFLARE_ACCOUNT_ID を指定して再実行してください。",
            ],
        })
    })

    it.each([
        [
            "auth",
            "error: auth: GitHub または Cloudflare の認証または権限が必要です。可視フラグは保存済み。同じコマンドの再実行で配備だけを起動できます。",
        ],
        [
            "unavailable",
            "error: deploy: 外部サービスを利用できません。可視フラグは保存済み。同じコマンドの再実行で配備だけを起動できます。",
        ],
        [
            "parse",
            "error: deploy: 外部サービスの応答を読み取れません。可視フラグは保存済み。同じコマンドの再実行で配備だけを起動できます。",
        ],
    ] as const)("保存後の %s 配備失敗を固定行にする", async (kind, line) => {
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "hidden"
            },
            async readResult() {
                return validResult(id)
            },
            async writeVisibility() {},
            async startDeploy() {
                throw new RemoteError(kind)
            },
        })
        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        })
        expect(result).toEqual({ code: 1, lines: [line] })
    })

    it("uses the saved-state deploy failure row when the desired state was already present", async () => {
        const remote = makeRemote({
            async readIndex() {
                return index(id)
            },
            async readVisibility() {
                return "visible"
            },
            async readResult() {
                return validResult(id)
            },
            async startDeploy() {
                throw new RemoteError("unavailable")
            },
        })
        const result = await run(["publish", id, "--env", "develop"], {
            ...deps(remote),
            now: () => new Date("2027-01-01T00:00:00Z"),
        })
        expect(result).toEqual({
            code: 1,
            lines: [
                "error: deploy: 外部サービスを利用できません。可視フラグは保存済み。同じコマンドの再実行で配備だけを起動できます。",
            ],
        })
    })

    it("writes successful results to stdout and failures to stderr without mixing notices into result lines", () => {
        const stdout: string[] = []
        const stderr: string[] = [
            "Cloudflare アカウントを選択してください（番号）: ",
        ]
        writeResult(
            { code: 0, lines: ["status table"] },
            text => stdout.push(text),
            text => stderr.push(text),
        )
        writeResult(
            { code: 1, lines: ["error: refused: 固定行"] },
            text => stdout.push(text),
            text => stderr.push(text),
        )
        expect(stdout).toEqual(["status table\n"])
        expect(stderr).toEqual([
            "Cloudflare アカウントを選択してください（番号）: ",
            "error: refused: 固定行\n",
        ])
    })

    it("成功・失敗・dry-run の結果行に専用トークンを含めない", async () => {
        const token = "fake-deploy-token-1234"
        const env = { SURVEY_DEPLOY_TOKEN: token }
        const emptyRemote = makeRemote({
            async readConfigValue() {
                return undefined
            },
        })
        const success = await run(
            ["add", "--file", "draft.json", "--env", "develop", "--dry-run"],
            { ...deps(emptyRemote), env },
        )
        const normalSuccess = await run(
            ["add", "--file", "draft.json", "--env", "develop"],
            { ...deps(emptyRemote), env },
        )
        const failedRemote = makeRemote({
            async readConfigValue() {
                throw new Error(`response contained ${token}`)
            },
        })
        const failure = await run(["status", "--env", "develop"], {
            ...deps(failedRemote),
            env,
        })
        const stdout: string[] = []
        const stderr: string[] = []
        writeResult(
            success,
            text => stdout.push(text),
            text => stderr.push(text),
        )
        writeResult(
            normalSuccess,
            text => stdout.push(text),
            text => stderr.push(text),
        )
        writeResult(
            failure,
            text => stdout.push(text),
            text => stderr.push(text),
        )

        expect(success.code).toBe(0)
        expect(success.lines[0]).toMatch(/^\[dry-run\] add:/)
        expect(normalSuccess.code).toBe(0)
        expect(normalSuccess.lines[0]).toMatch(/^add: created /)
        expect(failure.code).toBe(1)
        expect(failure.lines[0]).toMatch(/^error: unavailable:/)
        expect(
            JSON.stringify({ success, normalSuccess, failure, stdout, stderr }),
        ).not.toContain(token)
    })
})
