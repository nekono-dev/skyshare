/**
 * 再配備トークンの取得元選択と保存前確認を検証する。
 */
import { chmod, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import {
    createSurveyDeployTokenService,
    DeployTokenError,
} from "../../../../hack/survey-cli/deploy-token"
import {
    accountEnvLineRule,
    EnvLineError,
    readEnvLine,
    writeEnvLine,
} from "../../../../hack/survey-cli/account"

const validToken = "token-value_123"

describe("再配備トークンの解決", () => {
    it("環境変数を優先しつつ常にファイル行を検証する", async () => {
        const read = vi.fn(async () => "file-token")
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: validToken },
            readEnvLine: read,
        })
        await expect(
            service.resolveToken({ checkWritable: false }),
        ).resolves.toEqual({
            token: validToken,
            source: "env",
            pendingSave: false,
        })
        expect(read).toHaveBeenCalledOnce()
    })

    it("環境変数の空文字をファイルへ切り替えず返す", async () => {
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: "" },
            readEnvLine: async () => "file-token",
        })
        await expect(
            service.resolveToken({ checkWritable: true }),
        ).resolves.toEqual({
            token: "",
            source: "env",
            pendingSave: false,
        })
    })

    it.each([
        [
            "ファイル値",
            "file-token",
            { token: "file-token", source: "file", pendingSave: false },
        ],
        ["空行", "", undefined],
        ["行なし", undefined, undefined],
    ] as const)(
        "環境変数が無い場合の%sを扱う",
        async (_label, value, expected) => {
            const service = createSurveyDeployTokenService({
                env: {},
                readEnvLine: async () => value,
            })
            await expect(
                service.resolveToken({ checkWritable: false }),
            ).resolves.toEqual(expected)
        },
    )

    it("環境変数があり対象行が無ければ pendingSave を固定する", async () => {
        const check = vi.fn(async () => {})
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: validToken },
            readEnvLine: async () => undefined,
            checkEnvLineWritable: check,
        })
        await expect(
            service.resolveToken({ checkWritable: false }),
        ).resolves.toMatchObject({
            pendingSave: true,
        })
        expect(check).not.toHaveBeenCalled()
    })

    it.each(["別値", "", "同値"])(
        "環境変数があっても対象行「%s」があれば保存保留にしない",
        async value => {
            const service = createSurveyDeployTokenService({
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine: async () => value,
            })
            await expect(
                service.resolveToken({ checkWritable: true }),
            ).resolves.toMatchObject({
                pendingSave: false,
            })
        },
    )

    it.each([
        ["重複・不正な行", new EnvLineError("invalid"), "invalid-token"],
        ["読めないファイル", new EnvLineError("storage-read"), "storage-read"],
    ] as const)(
        "環境変数が有効でも%sを先に失敗として返す",
        async (_label, error, kind) => {
            const service = createSurveyDeployTokenService({
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine: async () => {
                    throw error
                },
            })
            await expect(
                service.resolveToken({ checkWritable: false }),
            ).rejects.toMatchObject({
                kind,
                message: kind,
            })
        },
    )

    it.each([
        "'",
        '"',
        "\n",
        "\r",
        "\u0000",
        "\u000b",
        "\u007f",
        "\u0085",
        "\u2028",
        "\u2029",
    ])("環境変数に禁止文字 %j があれば拒否する", async character => {
        const token = `prefix${character}suffix`
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: token },
            readEnvLine: async () => undefined,
        })
        await expect(
            service.resolveToken({ checkWritable: false }),
        ).rejects.toMatchObject({
            kind: "invalid-token",
            message: "invalid-token",
        })
    })

    it("環境変数の前後の空白を trim せず保つ", async () => {
        const token = " token with spaces "
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: token },
            readEnvLine: async () => "existing",
        })
        await expect(
            service.resolveToken({ checkWritable: false }),
        ).resolves.toMatchObject({ token })
    })

    it("書き込み事前確認は checkWritable と pendingSave の両方が真の時だけ行う", async () => {
        const check = vi.fn(async () => {})
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: validToken },
            readEnvLine: async () => undefined,
            checkEnvLineWritable: check,
        })
        await service.resolveToken({ checkWritable: false })
        await service.resolveToken({ checkWritable: true })
        await expect(
            createSurveyDeployTokenService({
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine: async () => "present",
                checkEnvLineWritable: check,
            }).resolveToken({ checkWritable: true }),
        ).resolves.toMatchObject({ pendingSave: false })
        expect(check).toHaveBeenCalledOnce()
    })

    it("書き込み事前確認の失敗は storage-write に分類し値を含めない", async () => {
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: validToken },
            readEnvLine: async () => undefined,
            checkEnvLineWritable: async () => {
                throw new Error(`private ${validToken}`)
            },
        })
        const error = await service
            .resolveToken({ checkWritable: true })
            .catch(value => value)
        expect(error).toBeInstanceOf(DeployTokenError)
        expect(error).toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
        expect(error.message).not.toContain(validToken)
    })

    it("resolve は書き込みも stderr 出力もしない", async () => {
        const write = vi.fn()
        const stderr = vi.fn()
        const service = createSurveyDeployTokenService({
            env: { SURVEY_DEPLOY_TOKEN: validToken },
            readEnvLine: async () => undefined,
            checkEnvLineWritable: async () => {},
            writeEnvLine: write,
            writeStderr: stderr,
        })
        await service.resolveToken({ checkWritable: true })
        expect(write).not.toHaveBeenCalled()
        expect(stderr).not.toHaveBeenCalled()
    })

    it("未知の読取例外も固定の storage-read として返す", async () => {
        const read = async () => {
            throw new Error("secret")
        }
        const kind = "storage-read"
        const service = createSurveyDeployTokenService({
            env: {},
            readEnvLine: read,
        })
        const error = await service
            .resolveToken({ checkWritable: false })
            .catch(value => value)
        expect(error).toBeInstanceOf(DeployTokenError)
        expect(error).toMatchObject({ kind, message: kind })
        expect(error.message).not.toContain("secret")
    })

    it("実ファイルから空行と対象行の重複を識別する", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-token-read-"))
        try {
            await writeFile(
                join(root, ".dev.vars"),
                "SURVEY_DEPLOY_TOKEN=\n",
                "utf8",
            )
            const empty = createSurveyDeployTokenService({
                root,
                env: {},
                readEnvLine,
            })
            await expect(
                empty.resolveToken({ checkWritable: false }),
            ).resolves.toBeUndefined()
            await writeFile(
                join(root, ".dev.vars"),
                'SURVEY_DEPLOY_TOKEN="token\'with-quote"\n',
                "utf8",
            )
            const invalidWithEnv = createSurveyDeployTokenService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine,
            })
            await expect(
                invalidWithEnv.resolveToken({ checkWritable: false }),
            ).rejects.toMatchObject({
                kind: "invalid-token",
                message: "invalid-token",
            })
            await writeFile(
                join(root, ".dev.vars"),
                "SURVEY_DEPLOY_TOKEN=one\nSURVEY_DEPLOY_TOKEN=two\n",
                "utf8",
            )
            const duplicate = createSurveyDeployTokenService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine,
            })
            await expect(
                duplicate.resolveToken({ checkWritable: false }),
            ).rejects.toMatchObject({
                kind: "invalid-token",
                message: "invalid-token",
            })
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("実ファイルが存在しない場合は未設定として扱う", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-token-absent-"))
        try {
            const service = createSurveyDeployTokenService({
                root,
                env: {},
                readEnvLine,
            })
            await expect(
                service.resolveToken({ checkWritable: false }),
            ).resolves.toBeUndefined()
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("実ファイルの展開・実行らしい記法は文字列のまま解決する", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-token-literal-"))
        try {
            const literal = "${HOME}$(whoami)abc"
            await writeFile(
                join(root, ".dev.vars"),
                `SURVEY_DEPLOY_TOKEN='${literal}'\n`,
            )
            const service = createSurveyDeployTokenService({
                root,
                env: {},
                readEnvLine,
            })
            await expect(
                service.resolveToken({ checkWritable: false }),
            ).resolves.toEqual({
                token: literal,
                source: "file",
                pendingSave: false,
            })
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it.each([
        ["片側の開始引用符", "SURVEY_DEPLOY_TOKEN='abc\n"],
        ["片側の終了引用符", "SURVEY_DEPLOY_TOKEN=abc'\n"],
        ["対応しない引用符", "SURVEY_DEPLOY_TOKEN='abc\"\n"],
        ["引用値の CR 改行", "SURVEY_DEPLOY_TOKEN='ab\r\ncd'\n"],
        ["引用値の LF 改行", "SURVEY_DEPLOY_TOKEN='ab\ncd'\n"],
        ["C1 制御文字 U+0085", "SURVEY_DEPLOY_TOKEN='ab\u0085cd'\n"],
        ["C1 制御文字 U+009F", "SURVEY_DEPLOY_TOKEN='ab\u009fcd'\n"],
        ["Unicode 行区切り U+2028", "SURVEY_DEPLOY_TOKEN='ab\u2028cd'\n"],
        ["Unicode 段落区切り U+2029", "SURVEY_DEPLOY_TOKEN='ab\u2029cd'\n"],
        ["重複行", "SURVEY_DEPLOY_TOKEN=one\nSURVEY_DEPLOY_TOKEN=two\n"],
    ])(
        "%s は環境変数があっても固定エラーで拒否し bytes を変えない",
        async (_label, contents) => {
            const root = await mkdtemp(
                join(tmpdir(), "survey-token-file-invalid-"),
            )
            try {
                const path = join(root, ".dev.vars")
                const original = Buffer.from(contents)
                await writeFile(path, original)
                const service = createSurveyDeployTokenService({
                    root,
                    env: { SURVEY_DEPLOY_TOKEN: validToken },
                    readEnvLine,
                })
                await expect(
                    service.resolveToken({ checkWritable: false }),
                ).rejects.toMatchObject({
                    kind: "invalid-token",
                    message: "invalid-token",
                })
                expect(await readFile(path)).toEqual(original)
            } finally {
                await rm(root, { recursive: true, force: true })
            }
        },
    )
})

describe("再配備トークンの保存", () => {
    const notice = "再配備トークンを .dev.vars に記録しました。\n"

    it("env 由来で保存保留の時だけ append-if-absent で記録して通知する", async () => {
        const write = vi.fn(async () => "written" as const)
        const stderr = vi.fn()
        const service = createSurveyDeployTokenService({
            root: "/tmp/survey-token-root",
            writeEnvLine: write,
            writeStderr: stderr,
        })
        await service.persistToken({
            token: validToken,
            source: "env",
            pendingSave: true,
        })
        expect(write).toHaveBeenCalledOnce()
        expect(write).toHaveBeenCalledWith(
            expect.objectContaining({ key: "SURVEY_DEPLOY_TOKEN" }),
            validToken,
            { mode: "append-if-absent", root: "/tmp/survey-token-root" },
        )
        expect(stderr).toHaveBeenCalledExactlyOnceWith(notice)
    })

    it.each([
        ["未定義", undefined],
        [
            "file source",
            { token: validToken, source: "file", pendingSave: true },
        ],
        [
            "保存保留なし",
            { token: validToken, source: "env", pendingSave: false },
        ],
        ["空の env token", { token: "", source: "env", pendingSave: true }],
    ] as const)("%s の場合は何もしない", async (_label, token) => {
        const write = vi.fn()
        const stderr = vi.fn()
        const service = createSurveyDeployTokenService({
            writeEnvLine: write,
            writeStderr: stderr,
        })
        await service.persistToken(token)
        expect(write).not.toHaveBeenCalled()
        expect(stderr).not.toHaveBeenCalled()
    })

    it("行が既にあれば値によらず成功・無通知", async () => {
        const stderr = vi.fn()
        const service = createSurveyDeployTokenService({
            writeEnvLine: async () => "present",
            writeStderr: stderr,
        })
        await expect(
            service.persistToken({
                token: validToken,
                source: "env",
                pendingSave: true,
            }),
        ).resolves.toBeUndefined()
        expect(stderr).not.toHaveBeenCalled()
    })

    it.each([
        new EnvLineError("storage-write"),
        new EnvLineError("invalid"),
        new Error(`private ${validToken}`),
    ])("書き込みエラーは固定分類で通知しない", async failure => {
        const stderr = vi.fn()
        const service = createSurveyDeployTokenService({
            writeEnvLine: async () => {
                throw failure
            },
            writeStderr: stderr,
        })
        const error = await service
            .persistToken({
                token: validToken,
                source: "env",
                pendingSave: true,
            })
            .catch(value => value)
        expect(error).toBeInstanceOf(DeployTokenError)
        expect(error).toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
        expect(
            JSON.stringify({
                message: error.message,
                stack: error.stack,
                kind: error.kind,
            }),
        ).not.toContain(validToken)
        expect(stderr).not.toHaveBeenCalled()
    })

    it("実ファイルへ追記し他のバイト列と mode を保つ", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-token-persist-"))
        try {
            const path = join(root, ".dev.vars")
            const original = Buffer.from("OTHER=opaque\r\n")
            await writeFile(path, original)
            await chmod(path, 0o640)
            const service = createSurveyDeployTokenService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine,
            })
            const token = await service.resolveToken({ checkWritable: false })
            await service.persistToken(token)
            expect(await readFile(path)).toEqual(
                Buffer.concat([
                    original,
                    Buffer.from(`SURVEY_DEPLOY_TOKEN='${validToken}'\r\n`),
                ]),
            )
            expect((await stat(path)).mode & 0o777).toBe(0o640)
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("新規ファイルは 0600、既存の同値・別値・空行は変更しない", async () => {
        const root = await mkdtemp(
            join(tmpdir(), "survey-token-persist-state-"),
        )
        try {
            const service = createSurveyDeployTokenService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine,
            })
            await service.persistToken(
                await service.resolveToken({ checkWritable: false }),
            )
            expect((await stat(join(root, ".dev.vars"))).mode & 0o777).toBe(
                0o600,
            )
            for (const line of [
                `SURVEY_DEPLOY_TOKEN='${validToken}'\n`,
                "SURVEY_DEPLOY_TOKEN=other-token\n",
                "SURVEY_DEPLOY_TOKEN=\n",
            ]) {
                await writeFile(join(root, ".dev.vars"), line)
                const before = await readFile(join(root, ".dev.vars"))
                const next = createSurveyDeployTokenService({
                    root,
                    env: { SURVEY_DEPLOY_TOKEN: validToken },
                    readEnvLine,
                })
                await next.persistToken(
                    await next.resolveToken({ checkWritable: false }),
                )
                expect(await readFile(join(root, ".dev.vars"))).toEqual(before)
            }
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("解決後の外部変更は競合となり外部の内容を維持する", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-token-conflict-"))
        try {
            const path = join(root, ".dev.vars")
            await writeFile(path, "OTHER=before\n")
            const service = createSurveyDeployTokenService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine,
            })
            const token = await service.resolveToken({ checkWritable: false })
            await writeFile(path, "OTHER=external\n")
            await expect(service.persistToken(token)).rejects.toMatchObject({
                kind: "storage-write",
                message: "storage-write",
            })
            expect(await readFile(path, "utf8")).toBe("OTHER=external\n")
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("account 行の upsert 後に同じ root へ token 行を追記できる", async () => {
        const root = await mkdtemp(
            join(tmpdir(), "survey-token-account-sequence-"),
        )
        try {
            await writeEnvLine(
                accountEnvLineRule,
                "0123456789abcdef0123456789abcdef",
                { mode: "upsert", root },
            )
            const service = createSurveyDeployTokenService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: validToken },
                readEnvLine,
            })
            await service.persistToken(
                await service.resolveToken({ checkWritable: false }),
            )
            expect(await readFile(join(root, ".dev.vars"), "utf8")).toContain(
                `SURVEY_DEPLOY_TOKEN='${validToken}'`,
            )
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })
})
