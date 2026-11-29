/**
 * 環境別設定と R2 操作の呼び出し契約・失敗分類を確認する。
 */
import {
    existsSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs"
import { spawnSync } from "node:child_process"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"

import { describe, expect, it, vi } from "vitest"

import { createSurveyAccountService } from "../../../../hack/survey-cli/account"
import {
    createSurveyRemote,
    runLocal,
    RemoteError,
} from "../../../../hack/survey-cli/remote"
import type {
    CommandResult,
    RunCommand,
} from "../../../../hack/survey-cli/remote"

const id = "survey-123"
const resultBody = {
    schemaVersion: 1,
    id,
    opensAt: "2026-11-01T00:00:00+09:00",
    closesAt: "2026-12-01T00:00:00+09:00",
    questions: [],
}
const indexBody = {
    schemaVersion: 1,
    surveys: [],
}
const makeRunner =
    (
        response: {
            status?: number
            stdout?: string
            stderr?: string
            body?: unknown
        },
        calls: {
            command: string
            args: string[]
            input?: string
            fileBody?: string
        }[],
    ): RunCommand =>
    (command, args, input, options): CommandResult => {
        const call = {
            command,
            args,
            input,
            env: options?.env,
        } as (typeof calls)[number]
        calls.push(call)
        if (command === "wrangler") {
            const file = args[args.indexOf("--file") + 1]
            if ((response.status ?? 0) === 0 && response.body !== undefined) {
                writeFileSync(file!, JSON.stringify(response.body))
            } else if (args[2] === "put") {
                call.fileBody = readFileSync(file!, "utf8")
            }
        }
        return {
            status: response.status ?? 0,
            stdout: response.stdout ?? "",
            stderr: response.stderr ?? "",
        }
    }

const lastTempDir = (calls: { args: string[] }[]): string => {
    const file = calls[0]!.args[calls[0]!.args.indexOf("--file") + 1]!
    return path.dirname(file)
}

const spawnProbe = spawnSync(process.execPath, [
    "-e",
    "process.stdout.write('ok')",
])
const canSpawnChildProcess =
    spawnProbe.status === 0 && spawnProbe.stdout.toString() === "ok"
const spawnSkipReason = `独立した子プロセス確認に失敗: ${spawnProbe.error?.message || spawnProbe.stderr.toString() || `status=${spawnProbe.status}`}`

describe("environment configuration operations", () => {
    it.each([
        ["不正な JSON", "{ BODY-SECRET"],
        ["value 欠落", JSON.stringify({ name: "CONFIG-SECRET" })],
        [
            "文字列でない value",
            JSON.stringify({ value: { secret: "CONFIG-SECRET" } }),
        ],
    ])(
        "classifies a malformed configuration response (%s) as parse",
        async (_label, stdout) => {
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: () => ({ status: 0, stdout, stderr: "" }),
            })
            const failure = await remote
                .readConfigValue("develop")
                .catch(error => error)
            expect(failure).toMatchObject({ kind: "parse" })
            expect(String(failure)).not.toMatch(/BODY-SECRET|CONFIG-SECRET/)
        },
    )

    it.each([
        [
            "readConfigValue",
            "read",
            "HTTP 403: Forbidden STDERR-SECRET",
            "auth",
        ],
        ["readConfigValue", "read", "not logged in STDERR-SECRET", "auth"],
        ["readConfigValue", "read", "offline STDERR-SECRET", "unavailable"],
        [
            "deleteConfigValue",
            "delete",
            "HTTP 403: Forbidden STDERR-SECRET",
            "auth",
        ],
        ["deleteConfigValue", "delete", "not logged in STDERR-SECRET", "auth"],
        ["deleteConfigValue", "delete", "offline STDERR-SECRET", "unavailable"],
    ] as const)(
        "classifies %s failure (%s)",
        async (operation, _label, stderr, kind) => {
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: () => ({
                    status: 1,
                    stdout: "CONFIG-SECRET OUTPUT-SECRET",
                    stderr,
                }),
            })
            const action =
                operation === "readConfigValue"
                    ? remote.readConfigValue("develop")
                    : remote.deleteConfigValue("develop")
            const failure = await action.catch(error => error)
            expect(failure).toMatchObject({ kind })
            expect(String(failure)).not.toMatch(/SECRET|offline|Forbidden/)
            expect(String(failure)).not.toMatch(/CONFIG-SECRET|VALUE-SECRET/)
        },
    )

    it.each(["production", "develop"] as const)(
        "reads SURVEY_CONFIG only from the %s environment",
        async env => {
            const calls: { command: string; args: string[]; input?: string }[] =
                []
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: (command, args, input) => {
                    calls.push({ command, args, input })
                    return {
                        status: 0,
                        stdout: JSON.stringify({ value: "CONFIG-SECRET" }),
                        stderr: "",
                    }
                },
            })

            await expect(remote.readConfigValue(env)).resolves.toBe(
                "CONFIG-SECRET",
            )
            expect(calls).toEqual([
                {
                    command: "gh",
                    args: [
                        "api",
                        `repos/owner/repo/environments/${env}/variables/SURVEY_CONFIG`,
                    ],
                    input: undefined,
                },
            ])
        },
    )

    it("専用トークンがあっても設定の読み書きは gh を使う", async () => {
        const token = "fake-deploy-token-1234"
        const calls: {
            command: string
            args: string[]
            input?: string
            env?: NodeJS.ProcessEnv
        }[] = []
        const fetcher = vi.fn(async () => new Response("unexpected"))
        const remote = createSurveyRemote({
            repo: "owner/repo",
            env: { SURVEY_DEPLOY_TOKEN: token, EXISTING_VALUE: "kept" },
            run: (command, args, input, options) => {
                calls.push({ command, args, input, env: options?.env })
                return {
                    status: 0,
                    stdout: JSON.stringify({ value: "config-value" }),
                    stderr: "",
                }
            },
            fetch: fetcher as typeof fetch,
        })

        await expect(remote.readConfigValue("develop")).resolves.toBe(
            "config-value",
        )
        await remote.writeConfigValue("develop", "written-config")
        expect(calls.map(call => call.command)).toEqual(["gh", "gh"])
        expect(calls[0]!.args).toEqual([
            "api",
            "repos/owner/repo/environments/develop/variables/SURVEY_CONFIG",
        ])
        expect(calls[1]!.args).toEqual([
            "variable",
            "set",
            "SURVEY_CONFIG",
            "--env",
            "develop",
            "-R",
            "owner/repo",
        ])
        expect(calls[1]!.input).toBe("written-config")
        for (const call of calls) {
            expect(call.env).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
            expect(call.env).toHaveProperty("EXISTING_VALUE", "kept")
        }
        expect(fetcher).not.toHaveBeenCalled()
        expect(JSON.stringify(calls)).not.toContain(token)
    })

    it.each([
        ["read", "readConfigValue", "undefined"],
        ["write", "writeConfigValue", "no-environment"],
        ["delete", "deleteConfigValue", "success"],
    ] as const)(
        "handles a missing environment on %s",
        async (_label, operation, expected) => {
            const calls: { command: string; args: string[]; input?: string }[] =
                []
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: (command, args, input) => {
                    calls.push({ command, args, input })
                    return {
                        status: 1,
                        stdout: "OUTPUT-SECRET",
                        stderr: "HTTP 404: Not Found STDERR-SECRET",
                    }
                },
            })
            const action =
                operation === "readConfigValue"
                    ? remote.readConfigValue("develop")
                    : operation === "writeConfigValue"
                      ? remote.writeConfigValue("develop", "VALUE-SECRET")
                      : remote.deleteConfigValue("develop")
            const error = await action.catch(value => value)
            if (expected === "success") expect(error).toBeUndefined()
            else if (expected === "undefined") expect(error).toBeUndefined()
            else expect(error).toMatchObject({ kind: "no-environment" })
            if (expected !== "success" && expected !== "undefined") {
                expect(String(error)).not.toMatch(/SECRET|404/)
            }
            expect(calls).toHaveLength(1)
        },
    )

    it.each([
        ["HTTP 403: Forbidden AUTH-SECRET", "auth"],
        ["not logged in AUTH-SECRET", "auth"],
        ["offline STDERR-SECRET", "unavailable"],
    ] as const)(
        "classifies configuration failure %s without exposing output",
        async (stderr, kind) => {
            const calls: { command: string; args: string[]; input?: string }[] =
                []
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: (command, args, input) => {
                    calls.push({ command, args, input })
                    return { status: 1, stdout: "OUTPUT-SECRET", stderr }
                },
            })
            const error = await remote
                .writeConfigValue("develop", "VALUE-SECRET")
                .catch(value => value)
            expect(error).toMatchObject({ kind })
            expect(String(error)).not.toMatch(/SECRET|offline|Forbidden/)
            expect(calls[0]!.args).toEqual([
                "variable",
                "set",
                "SURVEY_CONFIG",
                "--env",
                "develop",
                "-R",
                "owner/repo",
            ])
            expect(calls[0]!.input).toBe("VALUE-SECRET")
        },
    )

    it("uses environment-scoped set and delete and never targets repository variables", async () => {
        const calls: { command: string; args: string[]; input?: string }[] = []
        const remote = createSurveyRemote({
            repo: "owner/repo",
            run: (command, args, input) => {
                calls.push({ command, args, input })
                return { status: 0, stdout: "", stderr: "" }
            },
        })
        await remote.writeConfigValue("production", "VALUE-SECRET")
        await remote.deleteConfigValue("develop")
        expect(calls).toEqual([
            {
                command: "gh",
                args: [
                    "variable",
                    "set",
                    "SURVEY_CONFIG",
                    "--env",
                    "production",
                    "-R",
                    "owner/repo",
                ],
                input: "VALUE-SECRET",
            },
            {
                command: "gh",
                args: [
                    "variable",
                    "delete",
                    "SURVEY_CONFIG",
                    "--env",
                    "develop",
                    "-R",
                    "owner/repo",
                ],
                input: undefined,
            },
        ])
        expect(
            calls.every(
                call => !call.args.includes("actions/variables/SURVEY_CONFIG"),
            ),
        ).toBe(true)
        expect(calls.every(call => call.args.includes("--env"))).toBe(true)
    })
})

describe("R2 operations", () => {
    it("passes the selected account and snapshot environment to R2 without the deploy token", async () => {
        const calls: {
            command: string
            args: string[]
            env?: NodeJS.ProcessEnv
        }[] = []
        const remote = createSurveyRemote({
            accountId: "cf-account-123",
            env: {
                SURVEY_DEPLOY_TOKEN: "deploy-secret",
                GH_TOKEN: "gh-secret",
                KEEP: "yes",
            },
            run: (command, args, _input, options) => {
                calls.push({ command, args, env: options?.env })
                const file = args[args.indexOf("--file") + 1]
                if (args[2] === "get")
                    writeFileSync(file!, JSON.stringify(indexBody))
                return { status: 0, stdout: "", stderr: "" }
            },
        })

        await remote.readIndex("production")
        await remote.writeVisibility("production", id, true)

        expect(calls).toHaveLength(2)
        for (const call of calls) {
            expect(call.env).toMatchObject({
                CLOUDFLARE_ACCOUNT_ID: "cf-account-123",
                GH_TOKEN: "gh-secret",
                KEEP: "yes",
            })
            expect(call.env).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
        }
        expect(calls.map(call => call.args[2])).toEqual(["get", "put"])
    })

    it("strips the deploy token from gh calls and keeps it for REST dispatch", async () => {
        const calls: { command: string; env?: NodeJS.ProcessEnv }[] = []
        const requests: string[] = []
        const remote = createSurveyRemote({
            repo: "owner/repo",
            env: {
                SURVEY_DEPLOY_TOKEN: "deploy-secret",
                GITHUB_TOKEN: "github-secret",
                GH_TOKEN: "gh-secret",
            },
            deployToken: "deploy-secret",
            run: (command, _args, _input, options) => {
                calls.push({ command, env: options?.env })
                return { status: 0, stdout: "", stderr: "" }
            },
            fetch: (async input => {
                requests.push(String(input))
                const requestUrl = String(input)
                if (requestUrl.includes("matching-refs")) {
                    return new Response("[]", { status: 200 })
                }
                if (requestUrl.includes("dispatches")) {
                    return new Response(null, { status: 204 })
                }
                return new Response("{}", { status: 200 })
            }) as typeof fetch,
        })
        await remote.deleteConfigValue("develop")
        await remote.startDeploy("release/example")
        expect(calls.map(call => call.command)).toEqual(["gh"])
        expect(requests).toEqual([
            "https://api.github.com/repos/owner/repo/actions/workflows/deploy.yaml/dispatches",
        ])
        for (const call of calls) {
            expect(call.env).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
            expect(call.env).toMatchObject({
                GITHUB_TOKEN: "github-secret",
                GH_TOKEN: "gh-secret",
            })
        }
    })

    it.skipIf(!canSpawnChildProcess).each([false, true])(
        `子プロセスの環境から専用トークンを除く（明示 env: %s）${canSpawnChildProcess ? "" : `（skip: ${spawnSkipReason}）`}`,
        explicitEnv => {
            const env = {
                ...process.env,
                SURVEY_DEPLOY_TOKEN: "deploy-secret",
                SURVEY_CHILD_MARKER: "present",
            }
            const saved = { ...process.env }
            if (!explicitEnv) Object.assign(process.env, env)
            let output: ReturnType<typeof runLocal>
            try {
                output = runLocal(
                    process.execPath,
                    [
                        "-e",
                        "process.stdout.write(JSON.stringify({token:process.env.SURVEY_DEPLOY_TOKEN, marker:process.env.SURVEY_CHILD_MARKER}))",
                    ],
                    undefined,
                    explicitEnv ? { env } : undefined,
                )
            } finally {
                for (const key of Object.keys(process.env)) {
                    if (!(key in saved)) delete process.env[key]
                }
                Object.assign(process.env, saved)
            }
            expect(output.status).toBe(0)
            expect(output.stdout).not.toBe("")
            expect(JSON.parse(output.stdout)).toEqual({ marker: "present" })
        },
    )

    it.each([false, true])(
        "すべての子コマンドから専用トークンを除く（明示 env: %s）",
        async explicitEnv => {
            const token = "fake-deploy-token-1234"
            const marker = "preserved-child-value"
            const savedToken = process.env.SURVEY_DEPLOY_TOKEN
            const savedMarker = process.env.SURVEY_CHILD_MARKER
            if (!explicitEnv) {
                process.env.SURVEY_DEPLOY_TOKEN = token
                process.env.SURVEY_CHILD_MARKER = marker
            }
            const calls: {
                command: string
                args: string[]
                env?: NodeJS.ProcessEnv
                fileBody?: string
            }[] = []
            const repoRoot = path.resolve(
                path.dirname(fileURLToPath(import.meta.url)),
                "../../../..",
            )
            const template = path.join(
                repoRoot,
                "config/wrangler.template.jsonc",
            )
            const remote = createSurveyRemote({
                repo: "owner/repo",
                accountId: "c".repeat(32),
                env: explicitEnv
                    ? {
                          SURVEY_DEPLOY_TOKEN: token,
                          SURVEY_CHILD_MARKER: marker,
                      }
                    : undefined,
                run: (command, args, _input, options): CommandResult => {
                    const call = {
                        command,
                        args,
                        env: options?.env,
                    } as (typeof calls)[number]
                    calls.push(call)
                    if (command === "wrangler") {
                        const file = args[args.indexOf("--file") + 1]!
                        if (args[2] === "get") {
                            writeFileSync(
                                file,
                                JSON.stringify(
                                    args[3]!.endsWith("index.json")
                                        ? indexBody
                                        : args[3]!.includes("visibility/")
                                          ? { schemaVersion: 1, visible: false }
                                          : resultBody,
                                ),
                            )
                        } else {
                            call.fileBody = readFileSync(file, "utf8")
                        }
                    }
                    if (command === "git") {
                        return {
                            status: 0,
                            stdout: "https://github.com/owner/repo.git\n",
                            stderr: "",
                        }
                    }
                    if (
                        args[0] === "api" &&
                        args[1]?.includes("matching-refs")
                    ) {
                        return { status: 0, stdout: "[]", stderr: "" }
                    }
                    if (args[0] === "api" && args[1]?.includes("variables/")) {
                        return {
                            status: 0,
                            stdout: JSON.stringify({ value: "{}" }),
                            stderr: "",
                        }
                    }
                    return { status: 0, stdout: "", stderr: "" }
                },
                bucketTemplatePath: template,
                fetch: (async input =>
                    String(input).includes("matching-refs")
                        ? new Response("[]", { status: 200 })
                        : new Response(null, { status: 204 })) as typeof fetch,
            })
            try {
                await remote.readConfigValue("develop")
                await remote.writeConfigValue("develop", "{}")
                await remote.deleteConfigValue("develop")
                await remote.listReleaseBranches()
                await remote.startDeploy("develop")
                await remote.readIndex("develop")
                await remote.readVisibility("develop", id)
                await remote.readResult("develop", id)
                await remote.writeVisibility("develop", id, true)

                const accountService = createSurveyAccountService({
                    env: explicitEnv
                        ? {
                              SURVEY_DEPLOY_TOKEN: token,
                              SURVEY_CHILD_MARKER: marker,
                          }
                        : undefined,
                    readEnvLine: async () => undefined,
                    canPrompt: () => false,
                    run: (command, args, _input, options) => {
                        const call = {
                            command,
                            args,
                            env: options?.env,
                        } as (typeof calls)[number]
                        calls.push(call)
                        return {
                            status: 0,
                            stdout: JSON.stringify({
                                loggedIn: true,
                                accounts: [{ id: "a".repeat(32), name: "one" }],
                            }),
                            stderr: "",
                        }
                    },
                })
                await accountService.resolveAccount()

                const inferredRepoRemote = createSurveyRemote({
                    env: explicitEnv
                        ? {
                              SURVEY_DEPLOY_TOKEN: token,
                              SURVEY_CHILD_MARKER: marker,
                          }
                        : undefined,
                    run: (command, args, input, options) => {
                        const call = {
                            command,
                            args,
                            env: options?.env,
                        } as (typeof calls)[number]
                        calls.push(call)
                        return command === "git"
                            ? {
                                  status: 0,
                                  stdout: "https://github.com/owner/repo.git\n",
                                  stderr: "",
                              }
                            : {
                                  status: 0,
                                  stdout: JSON.stringify({ value: "{}" }),
                                  stderr: "",
                              }
                    },
                })
                await inferredRepoRemote.readConfigValue("develop")

                const noTokenCalls: (typeof calls)[number][] = []
                const fallbackRemote = createSurveyRemote({
                    repo: "owner/repo",
                    env: {
                        ...process.env,
                        SURVEY_DEPLOY_TOKEN: undefined,
                        SURVEY_CHILD_MARKER: marker,
                    },
                    run: (command, args, _input, options) => {
                        noTokenCalls.push({ command, args, env: options?.env })
                        return args[1]?.includes("matching-refs")
                            ? { status: 0, stdout: "[]", stderr: "" }
                            : { status: 0, stdout: "", stderr: "" }
                    },
                })
                await fallbackRemote.listReleaseBranches()
                await fallbackRemote.startDeploy("develop")

                for (const call of calls) {
                    expect(call.env).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
                    expect(call.env).toHaveProperty(
                        "SURVEY_CHILD_MARKER",
                        marker,
                    )
                    if (call.command === "wrangler") {
                        expect(call.env).toHaveProperty(
                            "CLOUDFLARE_ACCOUNT_ID",
                            "c".repeat(32),
                        )
                    }
                }
                expect(calls.map(call => call.command)).toContain("git")
                expect(calls.some(call => call.command === "wrangler")).toBe(
                    true,
                )
                expect(calls.some(call => call.command === "gh")).toBe(true)
                expect(noTokenCalls.map(call => call.args.slice(0, 3))).toEqual(
                    [
                        [
                            "api",
                            "repos/owner/repo/git/matching-refs/heads/release/",
                        ],
                        ["workflow", "run", "deploy.yaml"],
                    ],
                )
                for (const call of noTokenCalls) {
                    expect(call.env).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
                    expect(call.env).toHaveProperty(
                        "SURVEY_CHILD_MARKER",
                        marker,
                    )
                }
            } finally {
                if (savedToken === undefined)
                    delete process.env.SURVEY_DEPLOY_TOKEN
                else process.env.SURVEY_DEPLOY_TOKEN = savedToken
                if (savedMarker === undefined)
                    delete process.env.SURVEY_CHILD_MARKER
                else process.env.SURVEY_CHILD_MARKER = savedMarker
            }
        },
    )

    it("REST の失敗と一時ファイルに専用トークンを残さない", async () => {
        const token = "fake-deploy-token-1234"
        const calls: { command: string; args: string[]; fileBody?: string }[] =
            []
        const remote = createSurveyRemote({
            repo: "owner/repo",
            env: { SURVEY_DEPLOY_TOKEN: token },
            deployToken: token,
            run: (command, args, _input, _options) => {
                calls.push({ command, args })
                if (command === "wrangler") {
                    const file = args[args.indexOf("--file") + 1]!
                    if (args[2] === "put")
                        calls.at(-1)!.fileBody = readFileSync(file, "utf8")
                    else writeFileSync(file, JSON.stringify(indexBody))
                }
                return { status: 0, stdout: "", stderr: "" }
            },
            fetch: (async () => {
                throw new Error(`request failed: ${token}`)
            }) as typeof fetch,
        })
        await expect(remote.readIndex("develop")).resolves.toEqual(indexBody)
        await remote.writeVisibility("develop", id, true)
        const failure = await remote
            .startDeploy("develop")
            .catch(error => error)
        expect(String(failure)).not.toContain(token)
        expect(JSON.stringify(calls)).not.toContain(token)
        expect(calls.every(call => !call.fileBody?.includes(token))).toBe(true)
    })

    it.each([
        ["production", "skyshare-survey-results", "index.json"],
        ["develop", "skyshare-survey-results-develop", "index.json"],
    ] as const)(
        "reads the index from %s with exact wrangler arguments",
        async (env, bucket, key) => {
            const calls: { command: string; args: string[] }[] = []
            const remote = createSurveyRemote({
                run: makeRunner({ body: indexBody }, calls),
            })

            await expect(remote.readIndex(env)).resolves.toEqual(indexBody)
            expect(calls).toHaveLength(1)
            expect(calls[0]!.command).toBe("wrangler")
            expect(calls[0]!.args.slice(0, 5)).toEqual([
                "r2",
                "object",
                "get",
                `${bucket}/${key}`,
                "--remote",
            ])
            expect(calls[0]!.args.slice(5, 7)).toEqual([
                "--file",
                expect.any(String),
            ])
            expect(existsSync(lastTempDir(calls))).toBe(false)
        },
    )

    it.each([
        ["未知の版", { schemaVersion: 999, surveys: [] }],
        ["未知の項目", { schemaVersion: 1, surveys: [], count: 1 }],
        ["配列でない目録", { schemaVersion: 1, surveys: "x" }],
    ])(
        "rejects an index with %s as a parse error without exposing the body",
        async (_name, body) => {
            const calls: { command: string; args: string[] }[] = []
            const remote = createSurveyRemote({
                run: makeRunner({ body }, calls),
            })

            const failure = await remote
                .readIndex("production")
                .catch(error => error)

            expect(failure).toBeInstanceOf(RemoteError)
            expect((failure as RemoteError).kind).toBe("parse")
            expect((failure as RemoteError).message).not.toContain("999")
        },
    )

    it.each([
        [
            "SURVEY_RESULTS の宣言が無い",
            '{ "r2_buckets": [{ "binding": "OTHER", "bucket_name": "x" }] }',
        ],
        [
            "バケット名が空",
            '{ "r2_buckets": [{ "binding": "SURVEY_RESULTS", "bucket_name": "" }] }',
        ],
        ["r2_buckets が無い", "{}"],
        ["テンプレートが読めない", "{ not json"],
    ])(
        "classifies a bad bucket declaration (%s) as parse before running any command",
        async (_name, template) => {
            const directory = mkdtempSync(
                path.join(os.tmpdir(), "survey-template-"),
            )
            const templatePath = path.join(directory, "template.jsonc")
            writeFileSync(templatePath, template)
            const calls: { command: string; args: string[] }[] = []
            const remote = createSurveyRemote({
                run: makeRunner({ body: indexBody }, calls),
                bucketTemplatePath: templatePath,
            })
            try {
                for (const operation of [
                    () => remote.readIndex("production"),
                    () => remote.writeVisibility("develop", id, true),
                ]) {
                    const failure = await operation().catch(error => error)

                    expect(failure).toBeInstanceOf(RemoteError)
                    expect((failure as RemoteError).kind).toBe("parse")
                }
                expect(calls).toHaveLength(0)
            } finally {
                rmSync(directory, { recursive: true, force: true })
            }
        },
    )

    it("reads and validates a result, returning parse for invalid bodies", async () => {
        const okCalls: { command: string; args: string[] }[] = []
        const remote = createSurveyRemote({
            run: makeRunner({ body: resultBody }, okCalls),
        })
        await expect(remote.readResult("develop", id)).resolves.toEqual(
            resultBody,
        )
        expect(okCalls[0]!.args[3]).toBe(
            `skyshare-survey-results-develop/surveys/${id}.json`,
        )

        const invalid = createSurveyRemote({
            run: makeRunner({ body: { secretBody: "BODY-SECRET" } }, []),
        })
        let error: unknown
        try {
            await invalid.readResult("production", id)
        } catch (caught) {
            error = caught
        }
        expect(error).toMatchObject({ kind: "parse" })
        expect(String(error)).not.toContain("BODY-SECRET")
    })

    it.each([
        [undefined, "hidden"],
        [{ schemaVersion: 1, visible: true }, "visible"],
        [{ schemaVersion: 1, visible: false }, "hidden"],
        [{ visible: "bad" }, "invalid"],
    ] as const)("reads visibility state %s as %s", async (body, expected) => {
        const calls: { command: string; args: string[] }[] = []
        const response =
            body === undefined
                ? { status: 1, stderr: "The specified key does not exist" }
                : { body }
        const remote = createSurveyRemote({ run: makeRunner(response, calls) })
        await expect(remote.readVisibility("production", id)).resolves.toBe(
            expected,
        )
        expect(calls[0]!.args[3]).toBe(
            `skyshare-survey-results/visibility/${id}.json`,
        )
    })

    it("writes only a validated visibility object with exact put arguments", async () => {
        const calls: {
            command: string
            args: string[]
            fileBody?: string
        }[] = []
        const remote = createSurveyRemote({ run: makeRunner({}, calls) })
        await remote.writeVisibility("develop", id, true)
        await remote.writeVisibility("production", id, false)
        expect(calls[0]!.args.slice(0, 5)).toEqual([
            "r2",
            "object",
            "put",
            `skyshare-survey-results-develop/visibility/${id}.json`,
            "--remote",
        ])
        expect(calls[0]!.args.slice(5, 7)).toEqual([
            "--file",
            expect.any(String),
        ])
        expect(calls[0]!.args.slice(7)).toEqual([
            "--content-type",
            "application/json",
        ])
        expect(JSON.parse(calls[0]!.fileBody!)).toEqual({
            schemaVersion: 1,
            visible: true,
        })
        expect(calls[1]!.args.slice(0, 5)).toEqual([
            "r2",
            "object",
            "put",
            `skyshare-survey-results/visibility/${id}.json`,
            "--remote",
        ])
        expect(calls[1]!.args.slice(7)).toEqual([
            "--content-type",
            "application/json",
        ])
        expect(JSON.parse(calls[1]!.fileBody!)).toEqual({
            schemaVersion: 1,
            visible: false,
        })
        expect(calls.every(call => /\/visibility\//.test(call.args[3]!))).toBe(
            true,
        )
        expect(
            calls.every(call => !existsSync(path.dirname(call.args[6]!))),
        ).toBe(true)
    })

    it("rejects an invalid id before running a command", async () => {
        const calls: { command: string; args: string[] }[] = []
        const remote = createSurveyRemote({ run: makeRunner({}, calls) })
        await expect(
            remote.writeVisibility("production", "BAD-ID", true),
        ).rejects.toMatchObject({ kind: "parse" })
        expect(calls).toHaveLength(0)
    })

    it("removes the temporary directory when a put fails without exposing command text", async () => {
        const calls: { command: string; args: string[]; fileBody?: string }[] =
            []
        const remote = createSurveyRemote({
            run: makeRunner(
                {
                    status: 1,
                    stdout: "STDOUT-SECRET",
                    stderr: "offline STDERR-SECRET",
                },
                calls,
            ),
        })
        let error: unknown
        try {
            await remote.writeVisibility("production", id, false)
        } catch (caught) {
            error = caught
        }
        expect(error).toMatchObject({ kind: "unavailable" })
        expect(String(error)).not.toMatch(/SECRET|offline/)
        expect(existsSync(lastTempDir(calls))).toBe(false)
    })

    it.each([
        ["The specified key does not exist", undefined],
        ["authentication required AUTH-SECRET", "auth"],
        ["offline STDERR-SECRET", "unavailable"],
    ] as const)("classifies get failure %s", async (stderr, kind) => {
        const remote = createSurveyRemote({
            run: makeRunner({ status: 1, stderr }, []),
        })
        if (kind === undefined) {
            await expect(
                remote.readIndex("production"),
            ).resolves.toBeUndefined()
        } else {
            await expect(remote.readIndex("production")).rejects.toMatchObject({
                kind,
            })
            await expect(remote.readIndex("production")).rejects.not.toThrow(
                /SECRET|offline/,
            )
        }
    })

    it("removes the temporary directory when a get fails and never exposes external text", async () => {
        const calls: { command: string; args: string[] }[] = []
        const remote = createSurveyRemote({
            run: makeRunner(
                {
                    status: 1,
                    stdout: "STDOUT-SECRET",
                    stderr: "offline STDERR-SECRET",
                },
                calls,
            ),
        })
        let error: unknown
        try {
            await remote.readResult("production", id)
        } catch (caught) {
            error = caught
        }
        expect(error).toBeInstanceOf(RemoteError)
        expect(String(error)).not.toMatch(/SECRET|offline/)
        expect(existsSync(lastTempDir(calls))).toBe(false)
    })
})

describe("deployment and release branch operations", () => {
    it("環境変数だけでは配備もブランチ一覧も REST を選ばない", async () => {
        const calls: { command: string; env?: NodeJS.ProcessEnv }[] = []
        const fetcher = vi.fn(async () => new Response(null, { status: 204 }))
        const remote = createSurveyRemote({
            repo: "owner/repo",
            env: { SURVEY_DEPLOY_TOKEN: "env-only-secret" },
            run: (command, _args, _input, options) => {
                calls.push({ command, env: options?.env })
                return {
                    status: 0,
                    stdout: command === "gh" ? "[]" : "",
                    stderr: "",
                }
            },
            fetch: fetcher as typeof fetch,
        })

        await expect(remote.startDeploy("develop")).resolves.toEqual({
            route: "gh",
        })
        await expect(remote.listReleaseBranches()).resolves.toEqual([])
        expect(calls.map(call => call.command)).toEqual(["gh", "gh"])
        for (const call of calls) {
            expect(call.env).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
        }
        expect(fetcher).not.toHaveBeenCalled()
    })

    it("dispatches with the dedicated token using the fixed GitHub API contract", async () => {
        const requests: { url: string; init?: RequestInit }[] = []
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "deploy-secret",
            run: () => {
                throw new Error("gh must not run")
            },
            fetch: (async (input: RequestInfo | URL, init?: RequestInit) => {
                requests.push({ url: String(input), init })
                return new Response(null, { status: 204 })
            }) as typeof fetch,
        })

        await expect(remote.startDeploy("release/2026-11")).resolves.toEqual({
            route: "token",
            status: 204,
        })
        expect(requests).toHaveLength(1)
        expect(requests[0]!.url).toBe(
            "https://api.github.com/repos/owner/repo/actions/workflows/deploy.yaml/dispatches",
        )
        expect(requests[0]!.init).toMatchObject({
            method: "POST",
            redirect: "manual",
            headers: {
                Authorization: "Bearer deploy-secret",
                Accept: "application/vnd.github+json",
                "X-GitHub-Api-Version": expect.any(String),
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                ref: "release/2026-11",
                inputs: { dry_run: "false" },
            }),
        })
        expect(requests[0]!.init?.signal).toBeInstanceOf(AbortSignal)
    })

    it.each([401, 403, 404] as const)(
        "classifies token dispatch HTTP %s as auth without exposing response details",
        async status => {
            const secret = "deploy-secret"
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: secret,
                fetch: (async () =>
                    new Response("BODY-SECRET", {
                        status,
                        headers: { "X-Secret": "HEADER-SECRET" },
                    })) as typeof fetch,
                run: () => {
                    throw new Error("gh fallback")
                },
            })

            const error = await remote
                .startDeploy("develop")
                .catch(value => value)
            expect(error).toMatchObject({ kind: "auth" })
            expect(String(error)).not.toMatch(
                /deploy-secret|BODY-SECRET|HEADER-SECRET|fallback/,
            )
        },
    )

    it.each([302, 422, 429, 500, 503] as const)(
        "classifies token dispatch HTTP %s as unavailable",
        async status => {
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "deploy-secret",
                fetch: (async () =>
                    new Response("BODY-SECRET", { status })) as typeof fetch,
                run: () => {
                    throw new Error("gh fallback")
                },
            })
            const error = await remote
                .startDeploy("develop")
                .catch(value => value)
            expect(error).toMatchObject({ kind: "unavailable" })
            expect(String(error)).not.toMatch(
                /deploy-secret|BODY-SECRET|fallback/,
            )
        },
    )

    it.each([200, 202] as const)(
        "classifies token dispatch HTTP %s as parse because only 204 succeeds",
        async status => {
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "deploy-secret",
                fetch: (async () =>
                    new Response(null, { status })) as typeof fetch,
                run: () => {
                    throw new Error("gh fallback")
                },
            })
            await expect(remote.startDeploy("develop")).rejects.toMatchObject({
                kind: "parse",
            })
        },
    )

    it.each(["network failure", "timeout"] as const)(
        "classifies a token dispatch %s as unavailable",
        async failure => {
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "deploy-secret",
                fetch: (async () => {
                    if (failure === "timeout") {
                        throw new DOMException(
                            "timeout deploy-secret",
                            "AbortError",
                        )
                    }
                    throw new Error("network failure deploy-secret")
                }) as typeof fetch,
                run: () => {
                    throw new Error("gh fallback")
                },
            })
            const error = await remote
                .startDeploy("develop")
                .catch(value => value)
            expect(error).toMatchObject({ kind: "unavailable" })
            expect(String(error)).not.toMatch(
                /deploy-secret|network failure|timeout|fallback/,
            )
        },
    )

    it("treats an explicitly empty token as auth and does not fetch or fall back to gh", async () => {
        const calls: string[] = []
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "",
            fetch: (async () => {
                calls.push("fetch")
                return new Response(null, { status: 204 })
            }) as typeof fetch,
            run: command => {
                calls.push(command)
                return { status: 0, stdout: "", stderr: "" }
            },
        })
        await expect(remote.startDeploy("develop")).rejects.toMatchObject({
            kind: "auth",
        })
        expect(calls).toEqual([])
    })

    it("does not fall back to gh when a configured token dispatch fails", async () => {
        const calls: string[] = []
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "deploy-secret",
            fetch: (async () => {
                calls.push("fetch")
                throw new Error("dispatch failure")
            }) as typeof fetch,
            run: command => {
                calls.push(command)
                return { status: 0, stdout: "", stderr: "" }
            },
        })
        await expect(remote.startDeploy("develop")).rejects.toMatchObject({
            kind: "unavailable",
        })
        expect(calls).toEqual(["fetch"])
    })

    it.each([
        ["option repo", { repo: "owner/repo" }, false],
        ["resolved repo", {}, true],
    ] as const)(
        "starts a real deployment with exact arguments (%s)",
        async (_name, options, resolvesRepo) => {
            const calls: { command: string; args: string[] }[] = []
            const runner: RunCommand = (command, args) => {
                calls.push({ command, args })
                return {
                    status: 0,
                    stdout: resolvesRepo
                        ? "https://github.com/owner/repo.git\n"
                        : "",
                    stderr: "",
                }
            }
            const remote = createSurveyRemote({
                ...options,
                env: {},
                run: runner,
            })
            await expect(
                remote.startDeploy("release/2026-11"),
            ).resolves.toEqual({ route: "gh" })
            expect(calls).toEqual(
                resolvesRepo
                    ? [
                          {
                              command: "git",
                              args: ["remote", "get-url", "origin"],
                          },
                          {
                              command: "gh",
                              args: [
                                  "workflow",
                                  "run",
                                  "deploy.yaml",
                                  "--ref",
                                  "release/2026-11",
                                  "-f",
                                  "dry_run=false",
                                  "-R",
                                  "owner/repo",
                              ],
                          },
                      ]
                    : [
                          {
                              command: "gh",
                              args: [
                                  "workflow",
                                  "run",
                                  "deploy.yaml",
                                  "--ref",
                                  "release/2026-11",
                                  "-f",
                                  "dry_run=false",
                                  "-R",
                                  "owner/repo",
                              ],
                          },
                      ],
            )
        },
    )

    it.each(["", "bad ref", "-danger", "bad\nref"])(
        "rejects invalid deployment ref %j before running commands",
        async ref => {
            const calls: { command: string; args: string[] }[] = []
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: (command, args) => {
                    calls.push({ command, args })
                    return { status: 0, stdout: "", stderr: "" }
                },
                fetch: (async input =>
                    String(input).includes("matching-refs")
                        ? new Response("[]", { status: 200 })
                        : new Response(null, { status: 204 })) as typeof fetch,
            })
            await expect(remote.startDeploy(ref)).rejects.toMatchObject({
                kind: "parse",
            })
            expect(calls).toHaveLength(0)
        },
    )

    it("lists refs and maps each head commit date", async () => {
        const calls: { command: string; args: string[] }[] = []
        const runner: RunCommand = (command, args) => {
            calls.push({ command, args })
            const output = args[1].endsWith("git/matching-refs/heads/release/")
                ? JSON.stringify([
                      {
                          ref: "refs/heads/release/2026-10",
                          object: { sha: "a".repeat(40) },
                      },
                      {
                          ref: "refs/heads/release/2026-11",
                          object: { sha: "b".repeat(40) },
                      },
                  ])
                : JSON.stringify({
                      commit: {
                          committer: {
                              date: args[1].includes("a".repeat(40))
                                  ? "2026-10-01T00:00:00Z"
                                  : "2026-11-01T00:00:00Z",
                          },
                      },
                  })
            return { status: 0, stdout: output, stderr: "" }
        }
        const remote = createSurveyRemote({ repo: "owner/repo", run: runner })
        await expect(remote.listReleaseBranches()).resolves.toEqual([
            { name: "release/2026-10", committedAt: "2026-10-01T00:00:00Z" },
            { name: "release/2026-11", committedAt: "2026-11-01T00:00:00Z" },
        ])
        expect(calls).toEqual([
            {
                command: "gh",
                args: [
                    "api",
                    "repos/owner/repo/git/matching-refs/heads/release/",
                ],
            },
            {
                command: "gh",
                args: ["api", `repos/owner/repo/commits/${"a".repeat(40)}`],
            },
            {
                command: "gh",
                args: ["api", `repos/owner/repo/commits/${"b".repeat(40)}`],
            },
        ])
    })

    it("lists release branches through REST when the deploy token is set", async () => {
        const runCalls: string[] = []
        const requests: { url: string; init?: RequestInit }[] = []
        const shaA = "a".repeat(40)
        const shaB = "b".repeat(40)
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "token-secret",
            run: command => {
                runCalls.push(command)
                return { status: 1, stdout: "", stderr: "unexpected gh" }
            },
            fetch: (async (input, init) => {
                const url = String(input)
                requests.push({ url, init })
                if (url.endsWith("matching-refs/heads/release/")) {
                    return new Response(
                        JSON.stringify([
                            {
                                ref: "refs/heads/release/develop",
                                object: { sha: shaA },
                            },
                            {
                                ref: "refs/heads/release/2026-11",
                                object: { sha: shaB },
                            },
                        ]),
                        { status: 200 },
                    )
                }
                const date = url.endsWith(shaA)
                    ? "2026-11-01T00:00:00Z"
                    : "2026-11-01T00:00:00Z"
                return new Response(
                    JSON.stringify({ commit: { committer: { date } } }),
                    { status: 200 },
                )
            }) as typeof fetch,
        })
        await expect(remote.listReleaseBranches()).resolves.toEqual([
            { name: "release/develop", committedAt: "2026-11-01T00:00:00Z" },
            { name: "release/2026-11", committedAt: "2026-11-01T00:00:00Z" },
        ])
        expect(runCalls).toEqual([])
        expect(requests.map(request => request.url)).toEqual([
            "https://api.github.com/repos/owner/repo/git/matching-refs/heads/release/",
            `https://api.github.com/repos/owner/repo/commits/${shaA}`,
            `https://api.github.com/repos/owner/repo/commits/${shaB}`,
        ])
        for (const request of requests) {
            expect(request.init).toMatchObject({
                method: "GET",
                redirect: "manual",
            })
            expect(
                new Headers(request.init?.headers).get("Authorization"),
            ).toBe("Bearer token-secret")
            expect(new Headers(request.init?.headers).get("Accept")).toBe(
                "application/vnd.github+json",
            )
        }
    })

    it("does not use gh or fetch with an empty deploy token", async () => {
        let ghCalls = 0
        let fetchCalls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "",
            run: () => {
                ghCalls += 1
                return { status: 0, stdout: "[]", stderr: "" }
            },
            fetch: (async () => {
                fetchCalls += 1
                return new Response("[]")
            }) as typeof fetch,
        })
        await expect(remote.listReleaseBranches()).rejects.toMatchObject({
            kind: "auth",
        })
        expect(ghCalls).toBe(0)
        expect(fetchCalls).toBe(0)
    })

    it.each([401, 403, 404, 500] as const)(
        "classifies REST status %i and never falls back to gh",
        async status => {
            let ghCalls = 0
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "fake-deploy-token-1234",
                run: () => {
                    ghCalls += 1
                    return { status: 0, stdout: "[]", stderr: "" }
                },
                fetch: (async () =>
                    new Response("fake-deploy-token-1234", {
                        status,
                    })) as typeof fetch,
            })
            const failure = await remote
                .listReleaseBranches()
                .catch(error => error)
            expect(failure).toMatchObject({
                kind:
                    status === 401 || status === 403 || status === 404
                        ? "auth"
                        : "unavailable",
            })
            expect(String(failure)).not.toContain("fake-deploy-token-1234")
            expect(ghCalls).toBe(0)
        },
    )

    it("rejects malformed REST refs and partial commit failures without returning a partial list", async () => {
        let calls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "token-secret",
            run: () => ({ status: 0, stdout: "[]", stderr: "" }),
            fetch: (async () => {
                calls += 1
                return calls === 1
                    ? new Response(
                          JSON.stringify([
                              {
                                  ref: "refs/heads/other",
                                  object: { sha: "a".repeat(40) },
                              },
                          ]),
                          { status: 200 },
                      )
                    : new Response("", { status: 503 })
            }) as typeof fetch,
        })
        await expect(remote.listReleaseBranches()).rejects.toMatchObject({
            kind: "parse",
        })
        expect(calls).toBe(1)
    })

    it("rejects an invalid REST ref SHA before fetching any commit", async () => {
        let calls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "token-secret",
            fetch: (async () => {
                calls += 1
                return new Response(
                    JSON.stringify([
                        {
                            ref: "refs/heads/release/x",
                            object: { sha: "invalid-sha" },
                        },
                    ]),
                    { status: 200 },
                )
            }) as typeof fetch,
        })

        await expect(remote.listReleaseBranches()).rejects.toMatchObject({
            kind: "parse",
        })
        expect(calls).toBe(1)
    })

    it.each([
        ["refs", "network", new Error("network failure")],
        [
            "refs",
            "timeout",
            Object.assign(new Error("timeout"), { name: "TimeoutError" }),
        ],
        [
            "refs",
            "abort",
            Object.assign(new Error("aborted"), { name: "AbortError" }),
        ],
        ["commit", "network", new Error("network failure")],
        [
            "commit",
            "timeout",
            Object.assign(new Error("timeout"), { name: "TimeoutError" }),
        ],
        [
            "commit",
            "abort",
            Object.assign(new Error("aborted"), { name: "AbortError" }),
        ],
    ] as const)(
        "classifies %s %s failure as unavailable without gh fallback",
        async (stage, _failure, cause) => {
            let calls = 0
            let ghCalls = 0
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "token-secret",
                run: () => {
                    ghCalls += 1
                    return { status: 0, stdout: "[]", stderr: "" }
                },
                fetch: (async () => {
                    calls += 1
                    if (stage === "refs" || calls === 2) throw cause
                    return new Response(
                        JSON.stringify([
                            {
                                ref: "refs/heads/release/x",
                                object: { sha: "a".repeat(40) },
                            },
                        ]),
                        { status: 200 },
                    )
                }) as typeof fetch,
            })

            await expect(remote.listReleaseBranches()).rejects.toMatchObject({
                kind: "unavailable",
            })
            expect(calls).toBe(stage === "refs" ? 1 : 2)
            expect(ghCalls).toBe(0)
        },
    )

    it.each(["refs", "commit"] as const)(
        "classifies %s response body-read failure as unavailable",
        async stage => {
            let calls = 0
            let ghCalls = 0
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "token-secret",
                run: () => {
                    ghCalls += 1
                    return { status: 0, stdout: "[]", stderr: "" }
                },
                fetch: (async () => {
                    calls += 1
                    const response = new Response(
                        calls === 1
                            ? JSON.stringify([
                                  {
                                      ref: "refs/heads/release/x",
                                      object: { sha: "a".repeat(40) },
                                  },
                              ])
                            : JSON.stringify({
                                  commit: {
                                      committer: {
                                          date: "2026-11-01T00:00:00Z",
                                      },
                                  },
                              }),
                        { status: 200 },
                    )
                    if ((stage === "refs" && calls === 1) || calls === 2) {
                        response.text = async () => {
                            throw new Error("body read failed")
                        }
                        response.json = async () => {
                            throw new Error("body read failed")
                        }
                    }
                    return response
                }) as typeof fetch,
            })

            await expect(remote.listReleaseBranches()).rejects.toMatchObject({
                kind: "unavailable",
            })
            expect(calls).toBe(stage === "refs" ? 1 : 2)
            expect(ghCalls).toBe(0)
        },
    )

    it.each(["refs", "commit"] as const)(
        "classifies malformed %s JSON body as parse",
        async stage => {
            let calls = 0
            const remote = createSurveyRemote({
                repo: "owner/repo",
                deployToken: "token-secret",
                fetch: (async () => {
                    calls += 1
                    return new Response(
                        calls === 1 && stage === "refs"
                            ? "not-json"
                            : calls === 1
                              ? JSON.stringify([
                                    {
                                        ref: "refs/heads/release/x",
                                        object: { sha: "a".repeat(40) },
                                    },
                                ])
                              : "not-json",
                        { status: 200 },
                    )
                }) as typeof fetch,
            })

            await expect(remote.listReleaseBranches()).rejects.toMatchObject({
                kind: "parse",
            })
            expect(calls).toBe(stage === "refs" ? 1 : 2)
        },
    )

    it("discards earlier REST branches when a later commit request fails", async () => {
        let calls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "token-secret",
            fetch: (async () => {
                calls += 1
                if (calls === 1) {
                    return new Response(
                        JSON.stringify([
                            {
                                ref: "refs/heads/release/a",
                                object: { sha: "a".repeat(40) },
                            },
                            {
                                ref: "refs/heads/release/b",
                                object: { sha: "b".repeat(40) },
                            },
                        ]),
                        { status: 200 },
                    )
                }
                return calls === 2
                    ? new Response(
                          JSON.stringify({
                              commit: {
                                  committer: { date: "2026-11-01T00:00:00Z" },
                              },
                          }),
                          { status: 200 },
                      )
                    : new Response("", { status: 503 })
            }) as typeof fetch,
        })
        const failure = await remote.listReleaseBranches().catch(error => error)
        expect(failure).toMatchObject({ kind: "unavailable" })
        expect(calls).toBe(3)
    })

    it.each([
        "not-json",
        JSON.stringify({ commit: { committer: { date: "yesterday" } } }),
    ])("classifies malformed successful REST JSON as parse: %s", async body => {
        let calls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "token-secret",
            fetch: (async () => {
                calls += 1
                return calls === 1
                    ? new Response(
                          JSON.stringify([
                              {
                                  ref: "refs/heads/release/date",
                                  object: { sha: "c".repeat(40) },
                              },
                          ]),
                          { status: 200 },
                      )
                    : new Response(body, { status: 200 })
            }) as typeof fetch,
        })
        const failure = await remote.listReleaseBranches().catch(error => error)
        expect(failure).toMatchObject({ kind: "parse" })
        expect(String(failure)).not.toMatch(/yesterday|not-json/)
    })

    it("accepts an empty REST branch list", async () => {
        let calls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            deployToken: "token-secret",
            fetch: (async () => {
                calls += 1
                return new Response("[]", { status: 200 })
            }) as typeof fetch,
        })
        await expect(remote.listReleaseBranches()).resolves.toEqual([])
        expect(calls).toBe(1)
    })

    it("returns an empty branch list and classifies failures without exposing command text", async () => {
        const empty = createSurveyRemote({
            repo: "owner/repo",
            run: () => ({ status: 0, stdout: "[]", stderr: "" }),
        })
        await expect(empty.listReleaseBranches()).resolves.toEqual([])
        for (const [stderr, kind] of [
            ["authentication required SECRET", "auth"],
            ["offline SECRET", "unavailable"],
        ] as const) {
            const remote = createSurveyRemote({
                repo: "owner/repo",
                run: () => ({ status: 1, stdout: "OUTPUT-SECRET", stderr }),
            })
            for (const operation of [
                () => remote.startDeploy("develop"),
                () => remote.listReleaseBranches(),
            ]) {
                const error = await operation().catch(value => value)
                expect(error).toMatchObject({ kind })
                expect(String(error)).not.toMatch(/SECRET|offline|OUTPUT/)
            }
        }
    })

    it.each([
        ["配列でない応答", JSON.stringify({ ref: "refs/heads/release/x" })],
        ["null", "null"],
    ])("rejects a refs response that is %s as parse", async (_name, stdout) => {
        const remote = createSurveyRemote({
            repo: "owner/repo",
            run: () => ({ status: 0, stdout, stderr: "" }),
        })

        await expect(remote.listReleaseBranches()).rejects.toMatchObject({
            kind: "parse",
        })
    })

    it.each([
        ["日付でない", "yesterday"],
        ["実在しない日付", "2026-02-30T00:00:00Z"],
        ["時刻帯が無い", "2026-11-01T00:00:00"],
        ["文字列でない", 20261101],
    ])("rejects a commit date that is %s as parse", async (_name, date) => {
        const remote = createSurveyRemote({
            repo: "owner/repo",
            run: (_command, args) => ({
                status: 0,
                stdout: args[1]!.endsWith("git/matching-refs/heads/release/")
                    ? JSON.stringify([
                          {
                              ref: "refs/heads/release/x",
                              object: { sha: "a".repeat(40) },
                          },
                      ])
                    : JSON.stringify({ commit: { committer: { date } } }),
                stderr: "",
            }),
        })

        await expect(remote.listReleaseBranches()).rejects.toMatchObject({
            kind: "parse",
        })
    })

    it.each([
        "not-json",
        JSON.stringify([
            { ref: "refs/heads/release/x", object: { sha: "short" } },
        ]),
        JSON.stringify([
            { ref: "refs/heads/other", object: { sha: "a".repeat(40) } },
        ]),
    ])("rejects malformed branch data as parse: %s", async stdout => {
        let calls = 0
        const remote = createSurveyRemote({
            repo: "owner/repo",
            run: () => {
                calls += 1
                return { status: 0, stdout, stderr: "BODY-SECRET" }
            },
        })
        await expect(remote.listReleaseBranches()).rejects.toMatchObject({
            kind: "parse",
        })
        expect(calls).toBe(1)
    })
})
