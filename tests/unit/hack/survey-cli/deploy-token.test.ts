/**
 * 再配備トークンの取得元選択と保存前確認を検証する。
 */
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, expect, it, vi } from "vitest"
import {
    createSurveyDeployTokenService,
    DeployTokenError,
} from "../../../../hack/survey-cli/deploy-token"
import { EnvLineError, readEnvLine } from "../../../../hack/survey-cli/account"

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
})
