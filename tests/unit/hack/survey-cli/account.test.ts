/**
 * 作業ツリーごとのアカウント設定行の読み書きを検証する。
 */
import {
    mkdtemp,
    mkdir,
    readFile,
    readdir,
    rm,
    stat,
    symlink,
    writeFile,
    chmod,
    open as openFile,
    access as accessFile,
} from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { writeFileSync } from "node:fs"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { rename as renameFile } from "node:fs/promises"
import { link as linkFile } from "node:fs/promises"

const native = vi.hoisted(() => ({
    access: undefined as unknown as typeof import("node:fs/promises").access,
    open: undefined as unknown as typeof import("node:fs/promises").open,
    rename: undefined as unknown as typeof import("node:fs/promises").rename,
    link: undefined as unknown as typeof import("node:fs/promises").link,
    chmod: undefined as unknown as typeof import("node:fs/promises").chmod,
    rm: undefined as unknown as typeof import("node:fs/promises").rm,
}))

import {
    AccountError,
    EnvLineError,
    readEnvLine,
    writeEnvLine,
    accountEnvLineRule,
    createSurveyAccountService,
} from "../../../../hack/survey-cli/account"
import { createSurveyRemote } from "../../../../hack/survey-cli/remote"
import { chooseAccount } from "../../../../hack/survey-cli/prompt"

vi.mock("node:fs/promises", async importOriginal => {
    const actual = await importOriginal<typeof import("node:fs/promises")>()
    native.access = actual.access
    native.open = actual.open
    native.rename = actual.rename
    native.link = actual.link
    native.chmod = actual.chmod
    native.rm = actual.rm
    return {
        ...actual,
        rename: vi.fn(actual.rename),
        link: vi.fn(actual.link),
        chmod: vi.fn(actual.chmod),
        rm: vi.fn(actual.rm),
        open: vi.fn(actual.open),
        access: vi.fn(actual.access),
        readFile: vi.fn(actual.readFile),
    }
})

const validId = "0123456789abcdef0123456789abcdef"

describe("アカウント決定サービス", () => {
    const secondId = "abcdefabcdefabcdefabcdefabcdefab"
    const choice = { id: secondId, name: "Other" }
    const oneAccount = JSON.stringify({
        loggedIn: true,
        accounts: [{ id: validId, name: "Skyshare" }],
    })
    const twoAccounts = JSON.stringify({
        loggedIn: true,
        accounts: [{ id: validId, name: "Skyshare" }, choice],
    })

    it("環境変数を優先し、下位の読み取りや whoami を呼ばない", async () => {
        const read = vi.fn(async () => undefined)
        const run = vi.fn(() => ({ status: 0, stdout: oneAccount, stderr: "" }))
        const service = createSurveyAccountService({
            env: { CLOUDFLARE_ACCOUNT_ID: validId },
            readEnvLine: read,
            run,
        })
        await expect(service.resolveAccount()).resolves.toEqual({
            id: validId,
            source: "env",
        })
        expect(read).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
    })

    it("既定の記録先を実行モジュールが属する作業ツリー直下にする", async () => {
        let observedRoot: string | undefined
        const service = createSurveyAccountService({
            env: {},
            readEnvLine: async (_rule, root) => {
                observedRoot = root
                return validId
            },
            run: vi.fn(),
        })
        await expect(service.resolveAccount()).resolves.toEqual({
            id: validId,
            source: "file",
        })
        expect(observedRoot).toBe(
            path.resolve(
                path.dirname(fileURLToPath(import.meta.url)),
                "../../../..",
            ),
        )
    })

    it("不正な環境変数を下位の値で補わない", async () => {
        const read = vi.fn(async () => validId)
        const run = vi.fn(() => ({ status: 0, stdout: oneAccount, stderr: "" }))
        const service = createSurveyAccountService({
            env: { CLOUDFLARE_ACCOUNT_ID: "bad" },
            readEnvLine: read,
            run,
        })
        await expect(service.resolveAccount()).rejects.toMatchObject({
            kind: "invalid-account",
            message: "invalid-account",
        })
        expect(read).not.toHaveBeenCalled()
        expect(run).not.toHaveBeenCalled()
    })

    it("設定行を環境変数より下、whoami より上に使う", async () => {
        const run = vi.fn(() => ({ status: 0, stdout: oneAccount, stderr: "" }))
        const service = createSurveyAccountService({
            env: { CLOUDFLARE_ACCOUNT_ID: "" },
            readEnvLine: async () => secondId,
            run,
        })
        await expect(service.resolveAccount()).resolves.toEqual({
            id: secondId,
            source: "file",
        })
        expect(run).not.toHaveBeenCalled()
    })

    it.each([
        [
            "未ログイン",
            { status: 0, stdout: '{"loggedIn":false}', stderr: "" },
            "auth",
        ],
        [
            "終了失敗",
            { status: 1, stdout: oneAccount, stderr: "private" },
            "unavailable",
        ],
        [
            "不正 JSON",
            { status: 0, stdout: "not json", stderr: "" },
            "unavailable",
        ],
        [
            "候補なし",
            {
                status: 0,
                stdout: '{"loggedIn":true,"accounts":[]}',
                stderr: "",
            },
            "unavailable",
        ],
        [
            "不正候補",
            {
                status: 0,
                stdout: '{"loggedIn":true,"accounts":[{"id":"bad","name":"x"}]}',
                stderr: "",
            },
            "unavailable",
        ],
    ] as const)("whoami の%sを分類する", async (_label, result, kind) => {
        const service = createSurveyAccountService({
            env: {},
            readEnvLine: async () => undefined,
            run: () => result,
        })
        await expect(service.resolveAccount()).rejects.toMatchObject({ kind })
    })

    it("単一候補は自動選択し、複数候補の非対話と中止を区別する", async () => {
        const choose = vi.fn(async () => secondId)
        const single = createSurveyAccountService({
            env: {},
            readEnvLine: async () => undefined,
            run: () => ({ status: 0, stdout: oneAccount, stderr: "" }),
            canPrompt: () => false,
            chooseAccount: choose,
        })
        await expect(single.resolveAccount()).resolves.toEqual({
            id: validId,
            source: "single",
        })
        expect(choose).not.toHaveBeenCalled()

        const result = { status: 0, stdout: twoAccounts, stderr: "" }
        const nonInteractive = createSurveyAccountService({
            env: {},
            readEnvLine: async () => undefined,
            run: () => result,
            canPrompt: () => false,
            chooseAccount: choose,
        })
        await expect(nonInteractive.resolveAccount()).rejects.toMatchObject({
            kind: "non-interactive",
        })
        expect(choose).not.toHaveBeenCalled()

        const cancelled = createSurveyAccountService({
            env: {},
            readEnvLine: async () => undefined,
            run: () => result,
            canPrompt: () => true,
            chooseAccount: async () => undefined,
        })
        await expect(cancelled.resolveAccount()).rejects.toMatchObject({
            kind: "cancelled",
        })
    })

    it("対話選択のみ事前確認し、false のときは省く", async () => {
        const write = vi.fn(async () => "written" as const)
        const root = await mkdtemp(join(tmpdir(), "survey-account-service-"))
        try {
            const service = createSurveyAccountService({
                root,
                env: {},
                readEnvLine: async () => undefined,
                writeEnvLine: write,
                run: () => ({ status: 0, stdout: twoAccounts, stderr: "" }),
                canPrompt: () => true,
                chooseAccount: async () => secondId,
            })
            await expect(service.resolveAccount()).resolves.toEqual({
                id: secondId,
                source: "prompt",
            })
            await expect(
                service.resolveAccount({ checkWritable: false }),
            ).resolves.toEqual({ id: secondId, source: "prompt" })
            expect(write).not.toHaveBeenCalled()
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("書き込み事前確認に失敗したら変更せず storage-write にする", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-account-readonly-"))
        const originalMode = (await stat(root)).mode & 0o777
        try {
            await chmod(root, 0o500)
            const service = createSurveyAccountService({
                root,
                env: {},
                readEnvLine: async () => undefined,
                run: () => ({ status: 0, stdout: twoAccounts, stderr: "" }),
                canPrompt: () => true,
                chooseAccount: async () => secondId,
            })
            await expect(service.resolveAccount()).rejects.toMatchObject({
                kind: "storage-write",
                message: "storage-write",
            })
            expect(await readdir(root)).toEqual([])
        } finally {
            await chmod(root, originalMode)
            await rm(root, { recursive: true, force: true })
        }
    })

    it("確認を省略すると書き込み不可のディレクトリでも prompt を返し変更しない", async () => {
        const root = await mkdtemp(join(tmpdir(), "survey-account-no-check-"))
        const originalMode = (await stat(root)).mode & 0o777
        try {
            await chmod(root, 0o500)
            const service = createSurveyAccountService({
                root,
                env: {},
                readEnvLine: async () => undefined,
                run: () => ({ status: 0, stdout: twoAccounts, stderr: "" }),
                canPrompt: () => true,
                chooseAccount: async () => secondId,
            })
            await expect(
                service.resolveAccount({ checkWritable: false }),
            ).resolves.toEqual({ id: secondId, source: "prompt" })
            expect(await readdir(root)).toEqual([])
        } finally {
            await chmod(root, originalMode)
            await rm(root, { recursive: true, force: true })
        }
    })

    it("環境変数・ファイル・単一候補は記録も通知もしない", async () => {
        const write = vi.fn(async () => "written" as const)
        const stderr = vi.fn()
        const service = createSurveyAccountService({
            env: { CLOUDFLARE_ACCOUNT_ID: validId },
            readEnvLine: async () => undefined,
            writeEnvLine: write,
            writeStderr: stderr,
        })
        await service.persistAccount({ id: validId, source: "env" })
        await service.persistAccount({ id: validId, source: "file" })
        await service.persistAccount({ id: validId, source: "single" })
        expect(write).not.toHaveBeenCalled()
        expect(stderr).not.toHaveBeenCalled()
    })

    it("whoami の実行環境から専用トークンを除き、prompt の記録成功時だけ通知する", async () => {
        const stderr = vi.fn()
        const run = vi.fn(
            (
                _command: string,
                _args: string[],
                _input?: string,
                options?: { env?: NodeJS.ProcessEnv },
            ) => {
                expect(options?.env?.SURVEY_DEPLOY_TOKEN).toBeUndefined()
                return { status: 0, stdout: twoAccounts, stderr: "" }
            },
        )
        const write = vi.fn(async () => "written" as const)
        const service = createSurveyAccountService({
            root: "/tmp/survey-root",
            env: { SURVEY_DEPLOY_TOKEN: "fake-token" },
            readEnvLine: async () => undefined,
            writeEnvLine: write,
            run,
            canPrompt: () => true,
            chooseAccount: async () => secondId,
            writeStderr: stderr,
        })
        const account = await service.resolveAccount({ checkWritable: false })
        expect(write).not.toHaveBeenCalled()
        await service.persistAccount(account)
        expect(write).toHaveBeenCalledWith(
            expect.objectContaining({ key: "CLOUDFLARE_ACCOUNT_ID" }),
            secondId,
            { mode: "upsert", root: "/tmp/survey-root" },
        )
        expect(stderr).toHaveBeenCalledWith(
            "Cloudflare アカウント ID を .dev.vars に記録しました。\n",
        )
    })

    it("記録失敗は通知せず storage-write にする", async () => {
        const stderr = vi.fn()
        const service = createSurveyAccountService({
            env: {},
            readEnvLine: async () => undefined,
            writeEnvLine: async () => {
                throw new Error("private")
            },
            run: () => ({ status: 0, stdout: twoAccounts, stderr: "" }),
            canPrompt: () => true,
            chooseAccount: async () => secondId,
            writeStderr: stderr,
        })
        await expect(
            service.persistAccount({ id: secondId, source: "prompt" }),
        ).rejects.toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
        expect(stderr).not.toHaveBeenCalled()
    })
})

describe(".dev.vars のアカウント行", () => {
    let root: string

    beforeEach(async () => {
        vi.mocked(accessFile).mockReset().mockImplementation(native.access)
        vi.mocked(openFile).mockReset().mockImplementation(native.open)
        vi.mocked(renameFile).mockReset().mockImplementation(native.rename)
        vi.mocked(linkFile).mockReset().mockImplementation(native.link)
        vi.mocked(chmod).mockReset().mockImplementation(native.chmod)
        root = await mkdtemp(join(tmpdir(), "survey-account-"))
    })

    afterEach(async () => {
        await rm(root, { recursive: true, force: true })
    })

    it.each([
        ["未引用", `CLOUDFLARE_ACCOUNT_ID=${validId}\n`, validId],
        ["単引用内の空白", `CLOUDFLARE_ACCOUNT_ID=' ${validId} '\n`, "invalid"],
        ["二重引用", `CLOUDFLARE_ACCOUNT_ID=\"${validId}\"\n`, validId],
        ["空", "CLOUDFLARE_ACCOUNT_ID=  \n", ""],
    ])("%s の値を読む", async (_label, contents, expected) => {
        await writeFile(join(root, ".dev.vars"), contents)
        if (expected === "invalid") {
            await expect(
                readEnvLine(accountEnvLineRule, root),
            ).rejects.toMatchObject({
                kind: "invalid",
            })
        } else {
            await expect(readEnvLine(accountEnvLineRule, root)).resolves.toBe(
                expected,
            )
        }
    })

    it("置換・追加時に対象外のバイト列と改行を保つ", async () => {
        const original = Buffer.from(
            `TOKEN='secret'\r\nCLOUDFLARE_ACCOUNT_ID=${validId}\r\nTAIL=\xff\n`,
        )
        await writeFile(join(root, ".dev.vars"), original)
        await chmod(join(root, ".dev.vars"), 0o640)
        await readEnvLine(accountEnvLineRule, root)
        await writeEnvLine(
            accountEnvLineRule,
            "abcdefabcdefabcdefabcdefabcdefab",
            { mode: "upsert", root },
        )
        expect(await readFile(join(root, ".dev.vars"))).toEqual(
            Buffer.from(
                "TOKEN='secret'\r\nCLOUDFLARE_ACCOUNT_ID='abcdefabcdefabcdefabcdefabcdefab'\r\nTAIL=\xff\n",
            ),
        )

        await writeFile(
            join(root, ".dev.vars"),
            Buffer.from("TOKEN='secret'\r\nTAIL=\xff\n"),
        )
        await readEnvLine(accountEnvLineRule, root)
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        const appended = await readFile(join(root, ".dev.vars"))
        expect(appended).toEqual(
            Buffer.concat([
                Buffer.from("TOKEN='secret'\r\nTAIL=\xff\n"),
                Buffer.from(`CLOUDFLARE_ACCOUNT_ID='${validId}'\r\n`),
            ]),
        )

        await readEnvLine(accountEnvLineRule, root)
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        expect(await readFile(join(root, ".dev.vars"))).toEqual(
            Buffer.concat([
                Buffer.from("TOKEN='secret'\r\nTAIL=\xff\n"),
                Buffer.from(`CLOUDFLARE_ACCOUNT_ID='${validId}'\r\n`),
            ]),
        )
        expect((await stat(join(root, ".dev.vars"))).mode & 0o777).toBe(0o640)
    })

    it("末尾改行のないファイルで末尾行を置換・追加する", async () => {
        const assignment = `CLOUDFLARE_ACCOUNT_ID='${validId}'`
        const replacement = "abcdefabcdefabcdefabcdefabcdefab"
        await writeFile(
            join(root, ".dev.vars"),
            `CLOUDFLARE_ACCOUNT_ID=${validId}`,
        )
        await readEnvLine(accountEnvLineRule, root)
        await writeEnvLine(accountEnvLineRule, replacement, {
            mode: "upsert",
            root,
        })
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            `CLOUDFLARE_ACCOUNT_ID='${replacement}'`,
        )

        await writeFile(join(root, ".dev.vars"), "KEEP=last")
        await readEnvLine(accountEnvLineRule, root)
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            `KEEP=last\n${assignment}\n`,
        )
    })

    it("非 UTF-8 の対象外バイトをそのまま保つ", async () => {
        const original = Buffer.from([0x54, 0x4f, 0x4b, 0x45, 0x4e, 0x3d, 0xff])
        await writeFile(join(root, ".dev.vars"), original)
        await readEnvLine(accountEnvLineRule, root)
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        await expect(readFile(join(root, ".dev.vars"))).resolves.toEqual(
            Buffer.concat([
                original,
                Buffer.from(`\nCLOUDFLARE_ACCOUNT_ID='${validId}'\n`),
            ]),
        )
    })

    it("重複行と不正な ID を invalid-account にする", async () => {
        await writeFile(
            join(root, ".dev.vars"),
            `CLOUDFLARE_ACCOUNT_ID=${validId}\nCLOUDFLARE_ACCOUNT_ID=${validId}\n`,
        )
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).rejects.toMatchObject({
            kind: "invalid",
        })
        for (const value of [
            "nope",
            "0123456789abcdef",
            `'${validId}`,
        ] as const) {
            await writeFile(
                join(root, ".dev.vars"),
                `CLOUDFLARE_ACCOUNT_ID=${value}\n`,
            )
            await expect(
                readEnvLine(accountEnvLineRule, root),
            ).rejects.toMatchObject({
                kind: "invalid",
            })
        }
    })

    it("制御文字を含むトークン行を invalid とし、書き込みで変更しない", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) =>
                value.length > 0 && !/[\x00-\x1f\x7f\u2028\u2029]/.test(value),
        }
        const invalidFiles = [
            Buffer.from("SURVEY_DEPLOY_TOKEN=abc\rdef\n"),
            Buffer.from(
                "SURVEY_DEPLOY_TOKEN=abc\rdef\nSURVEY_DEPLOY_TOKEN=good\n",
            ),
            Buffer.from("SURVEY_DEPLOY_TOKEN=abc\u2028def\n"),
            ...["\r", "\u000b", "\u000c", "\u2028", "\u2029"].map(char =>
                Buffer.from(`SURVEY_DEPLOY_TOKEN='abc${char}'\n`),
            ),
            Buffer.from("SURVEY_DEPLOY_TOKEN=abc\u2028\n"),
        ]
        for (const original of invalidFiles) {
            await writeFile(join(root, ".dev.vars"), original)
            await expect(readEnvLine(tokenRule, root)).rejects.toMatchObject({
                kind: "invalid",
            })
            await expect(
                writeEnvLine(tokenRule, "replacement", {
                    mode: "upsert",
                    root,
                }),
            ).rejects.toMatchObject({ kind: "invalid" })
            await expect(readFile(join(root, ".dev.vars"))).resolves.toEqual(
                original,
            )
        }
    })

    it("値の外側の空白とタブだけを除き、引用符内はそのまま検証する", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) =>
                value.length > 0 && !/[\x00-\x1f\x7f\u2028\u2029]/.test(value),
        }
        for (const value of ["  'abc' \t", "\tabc  ", " 'abc' "]) {
            await writeFile(
                join(root, ".dev.vars"),
                `SURVEY_DEPLOY_TOKEN=${value}\n`,
            )
            await expect(readEnvLine(tokenRule, root)).resolves.toBe("abc")
        }
        await writeFile(
            join(root, ".dev.vars"),
            `CLOUDFLARE_ACCOUNT_ID='  ${validId}  '\n`,
        )
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).rejects.toMatchObject({
            kind: "invalid",
        })
    })

    it("CRLF の正常値を読み、アカウントキーの不正な値をサービスで分類する", async () => {
        await writeFile(
            join(root, ".dev.vars"),
            `CLOUDFLARE_ACCOUNT_ID=${validId}\r\n`,
        )
        await expect(readEnvLine(accountEnvLineRule, root)).resolves.toBe(
            validId,
        )

        await writeFile(
            join(root, ".dev.vars"),
            `CLOUDFLARE_ACCOUNT_ID=${validId}\rbroken\n`,
        )
        const service = createSurveyAccountService({
            root,
            env: {},
            run: () => ({
                status: 0,
                stdout: JSON.stringify({
                    loggedIn: true,
                    accounts: [{ id: validId, name: "Skyshare" }],
                }),
                stderr: "",
            }),
        })
        await expect(service.resolveAccount()).rejects.toMatchObject({
            kind: "invalid-account",
        })
    })

    it("新規ファイルは 0600、既存ファイルの mode は広げない", async () => {
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        expect((await stat(join(root, ".dev.vars"))).mode & 0o777).toBe(0o600)
        await chmod(join(root, ".dev.vars"), 0o400)
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        expect((await stat(join(root, ".dev.vars"))).mode & 0o777).toBe(0o400)
    })

    it.each([0o277, 0o200])(
        "umask %o でも新規ファイルを 0600 で作成し、連続して書き込める",
        async mask => {
            const previousMask = process.umask(mask)
            const tokenRule = {
                key: "SURVEY_DEPLOY_TOKEN" as const,
                validate: (value: string) => value.length > 0,
            }
            try {
                await writeEnvLine(accountEnvLineRule, validId, {
                    mode: "upsert",
                    root,
                })
                const path = join(root, ".dev.vars")
                expect((await stat(path)).mode & 0o777).toBe(0o600)
                await accessFile(path, 2)
                await writeEnvLine(tokenRule, "fake-token", {
                    mode: "upsert",
                    root,
                })
                await expect(readFile(path, "utf8")).resolves.toContain(
                    "SURVEY_DEPLOY_TOKEN='fake-token'",
                )
            } finally {
                process.umask(previousMask)
            }
        },
    )

    it("シンボリックリンクをたどらない", async () => {
        const victim = join(root, "victim")
        await writeFile(victim, "SAFE=1\n")
        await symlink(victim, join(root, ".dev.vars"))
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).rejects.toMatchObject({
            kind: "storage-read",
        })
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(victim, "utf8")).resolves.toBe("SAFE=1\n")
    })

    it("読み取り時にあるシンボリックリンクを開かず内容を漏らさない", async () => {
        const secret = "PRIVATE_TARGET_CONTENT\n"
        const victim = join(root, "victim")
        await writeFile(victim, secret)
        await symlink(victim, join(root, ".dev.vars"))
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).rejects.toMatchObject({
            kind: "storage-read",
            message: "storage-read",
        })
    })

    it("読み取り後に対象がシンボリックリンクへ変わったら書き込まない", async () => {
        const target = join(root, "target")
        const path = join(root, ".dev.vars")
        await writeFile(path, "KEEP=original\n")
        await writeFile(target, "TARGET=untouched\n")
        await readEnvLine(accountEnvLineRule, root)
        await rm(path)
        await symlink(target, path)
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(target, "utf8")).resolves.toBe(
            "TARGET=untouched\n",
        )
        expect(
            (await readdir(root)).filter(name => name.endsWith(".tmp")),
        ).toEqual([])
    })

    it("保存直後に path の inode が置き換わったら storage-write にする", async () => {
        const path = join(root, ".dev.vars")
        await writeFile(path, "KEEP=1\n")
        await readEnvLine(accountEnvLineRule, root)
        const rename = vi.mocked(renameFile)
        const renameImplementation = rename.getMockImplementation()
        expect(renameImplementation).toBeDefined()
        rename.mockImplementationOnce(async (...args) => {
            await renameImplementation!(...args)
            const externalPath = join(root, "external")
            await writeFile(externalPath, "EXTERNAL=change\n")
            await renameImplementation!(externalPath, path)
        })
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
        await expect(readFile(path, "utf8")).resolves.toBe("EXTERNAL=change\n")
        rename.mockClear()
    })

    it("対象ファイルへの書き込み権限確認に失敗したら何も変更しない", async () => {
        const path = join(root, ".dev.vars")
        const directory = root
        const content = "KEEP=unchanged\n"
        await writeFile(path, content)
        await chmod(path, 0o600)
        await readEnvLine(accountEnvLineRule, root)
        const access = vi.mocked(accessFile)
        const originalAccess = access.getMockImplementation()
        access.mockImplementation(async (checkedPath, mode) => {
            if (checkedPath === path && mode === 2) throw new Error("denied")
            return await originalAccess!(checkedPath, mode)
        })
        const rename = vi.mocked(renameFile)
        const link = vi.mocked(linkFile)
        const chmodMock = vi.mocked(chmod)
        rename.mockClear()
        link.mockClear()
        chmodMock.mockClear()
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        expect(await readFile(path, "utf8")).toBe(content)
        expect((await stat(path)).mode & 0o777).toBe(0o600)
        expect(rename).not.toHaveBeenCalled()
        expect(link).not.toHaveBeenCalled()
        expect(chmodMock).not.toHaveBeenCalled()
        expect(
            (await readdir(root)).filter(name => name.endsWith(".tmp")),
        ).toEqual([])
        expect(access).toHaveBeenCalledWith(directory, 3)
        access.mockReset()
        access.mockImplementation((...args) => originalAccess!(...args))
    })

    it("親ディレクトリへの書き込み権限確認に失敗したら既存・新規ファイルを変更しない", async () => {
        const path = join(root, ".dev.vars")
        const content = "KEEP=unchanged\n"
        await writeFile(path, content)
        await chmod(path, 0o600)
        await readEnvLine(accountEnvLineRule, root)
        const access = vi.mocked(accessFile)
        const originalAccess = access.getMockImplementation()!
        access.mockImplementation(async (checkedPath, mode) => {
            if (checkedPath === root && mode === 3) throw new Error("denied")
            return originalAccess(checkedPath, mode)
        })
        const rename = vi.mocked(renameFile)
        const link = vi.mocked(linkFile)
        const chmodMock = vi.mocked(chmod)
        rename.mockClear()
        link.mockClear()
        chmodMock.mockClear()
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        expect(await readFile(path, "utf8")).toBe(content)
        expect((await stat(path)).mode & 0o777).toBe(0o600)
        expect(rename).not.toHaveBeenCalled()
        expect(link).not.toHaveBeenCalled()
        expect(chmodMock).not.toHaveBeenCalled()
        expect(
            (await readdir(root)).filter(name => name.endsWith(".tmp")),
        ).toEqual([])

        await rm(path)
        await chmod(root, 0o500)
        await readEnvLine(accountEnvLineRule, root)
        rename.mockClear()
        link.mockClear()
        chmodMock.mockClear()
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        expect(await readdir(root)).toEqual([])
        expect(rename).not.toHaveBeenCalled()
        expect(link).not.toHaveBeenCalled()
        expect(chmodMock).not.toHaveBeenCalled()
        access.mockReset()
        access.mockImplementation((...args) => originalAccess(...args))
        await chmod(root, 0o700)
    })

    it("最終確認前に対象がシンボリックリンクへ変わったら書き込まない", async () => {
        const path = join(root, ".dev.vars")
        const target = join(root, "target")
        await writeFile(path, "KEEP=original\n")
        await writeFile(target, "TARGET=untouched\n")
        await readEnvLine(accountEnvLineRule, root)
        const open = vi.mocked(openFile)
        const originalOpen = open.getMockImplementation()!
        let fileOpenCount = 0
        open.mockImplementation(async (openedPath, ...args) => {
            if (openedPath === path && ++fileOpenCount === 2) {
                await rm(path)
                await symlink(target, path)
            }
            return originalOpen(openedPath, ...args)
        })
        const rename = vi.mocked(renameFile)
        const link = vi.mocked(linkFile)
        const chmodMock = vi.mocked(chmod)
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(target, "utf8")).resolves.toBe(
            "TARGET=untouched\n",
        )
        expect(rename).not.toHaveBeenCalled()
        expect(link).not.toHaveBeenCalled()
        expect(chmodMock).not.toHaveBeenCalled()
        expect(
            (await readdir(root)).filter(name => name.endsWith(".tmp")),
        ).toEqual([])
        open.mockReset()
        open.mockImplementation((...args) => originalOpen(...args))
    })

    it("最終確認後の置換直前にリンクへ変わってもリンク先を変更しない", async () => {
        const path = join(root, ".dev.vars")
        const target = join(root, "target")
        await writeFile(path, "KEEP=original\n")
        await writeFile(target, "TARGET=untouched\n")
        await readEnvLine(accountEnvLineRule, root)
        const rename = vi.mocked(renameFile)
        const originalRename = rename.getMockImplementation()!
        rename.mockImplementationOnce(async (source, destination) => {
            await rm(destination)
            await symlink(target, destination)
            await originalRename(source, destination)
        })
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        await expect(readFile(target, "utf8")).resolves.toBe(
            "TARGET=untouched\n",
        )
        await expect(readFile(path, "utf8")).resolves.toBe(
            `KEEP=original\nCLOUDFLARE_ACCOUNT_ID='${validId}'\n`,
        )
        expect((await stat(path)).isFile()).toBe(true)
        expect(
            (await readdir(root)).filter(name => name.endsWith(".tmp")),
        ).toEqual([])
        rename.mockReset()
        rename.mockImplementation((...args) => originalRename(...args))
    })

    it("読み取り後に変更されたファイルを上書きしない", async () => {
        await writeFile(join(root, ".dev.vars"), "KEEP=before\n")
        await readEnvLine(accountEnvLineRule, root)
        await writeFile(join(root, ".dev.vars"), "KEEP=changed\n")
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            "KEEP=changed\n",
        )
    })

    it("読み取り・書き込み失敗を秘密なしの AccountError にする", async () => {
        await mkdir(join(root, ".dev.vars"))
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).rejects.toBeInstanceOf(EnvLineError)
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).rejects.toMatchObject({
            kind: "storage-read",
            message: "storage-read",
        })
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
    })

    it("更新失敗時に一時ファイルを除去する", async () => {
        await writeFile(join(root, ".dev.vars"), "KEEP=1\n")
        const rename = vi.mocked(renameFile)
        rename.mockRejectedValueOnce(new Error("secret"))
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({
            kind: "storage-write",
        })
        rename.mockClear()
        expect((await readdir(root)).sort()).toEqual([".dev.vars"])
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            "KEEP=1\n",
        )
    })

    it("異なる作業ツリーの行を独立して扱う", async () => {
        const second = await mkdtemp(join(tmpdir(), "survey-account-other-"))
        try {
            await writeFile(join(root, ".dev.vars"), "ONE=1\n")
            await writeFile(join(second, ".dev.vars"), "TWO=2\n")
            await readEnvLine(accountEnvLineRule, root)
            await readEnvLine(accountEnvLineRule, second)
            await writeEnvLine(accountEnvLineRule, validId, {
                mode: "upsert",
                root,
            })
            expect(await readFile(join(second, ".dev.vars"), "utf8")).toBe(
                "TWO=2\n",
            )
            expect(await readFile(join(root, ".dev.vars"), "utf8")).toBe(
                `ONE=1\nCLOUDFLARE_ACCOUNT_ID='${validId}'\n`,
            )
        } finally {
            await rm(second, { recursive: true, force: true })
        }
    })

    it("対象外の不透明な行や変数展開構文を解釈・表示しない", async () => {
        const secret = "top-secret-value-xyz"
        const content = [
            `OPAQUE_SECRET=${secret}`,
            "X=${CLOUDFLARE_ACCOUNT_ID}$(whoami)",
            `CLOUDFLARE_ACCOUNT_ID='${validId}'`,
            "",
        ].join("\n")
        await writeFile(join(root, ".dev.vars"), content)

        const stderr: string[] = []
        const token = "fake-deploy-token-1234"
        const propagatedEnv = {
            OPAQUE_AMBIENT: "ambient-marker",
            SURVEY_DEPLOY_TOKEN: token,
        }
        const service = createSurveyAccountService({
            root,
            env: propagatedEnv,
            run: vi.fn(),
            writeStderr: text => stderr.push(text),
        })
        const resolved = await service.resolveAccount()
        await service.persistAccount(resolved)
        const preserved = await readFile(join(root, ".dev.vars"), "utf8")
        const displayedOrReturned = JSON.stringify(resolved)
        const childEnvironments: NodeJS.ProcessEnv[] = []
        const remote = createSurveyRemote({
            accountId: resolved.id,
            env: propagatedEnv,
            run: (_command, args, _input, options) => {
                childEnvironments.push(options?.env ?? {})
                writeFileSync(
                    args[args.indexOf("--file") + 1]!,
                    JSON.stringify({ schemaVersion: 1, surveys: [] }),
                )
                return { status: 0, stdout: "", stderr: "" }
            },
        })
        await remote.readIndex("develop")

        const failedStderr: string[] = []
        const failed = createSurveyAccountService({
            root,
            env: propagatedEnv,
            writeEnvLine: async () => {
                throw new AccountError("storage-write")
            },
            writeStderr: text => failedStderr.push(text),
        })
        const failure = await failed
            .persistAccount({ id: validId, source: "prompt" })
            .catch(error => error)

        expect(resolved).toEqual({ id: validId, source: "file" })
        expect(displayedOrReturned).not.toContain(secret)
        expect(displayedOrReturned).not.toContain("$(whoami)")
        expect(displayedOrReturned).not.toContain("${CLOUDFLARE_ACCOUNT_ID}")
        expect(displayedOrReturned).not.toContain("${secret}")
        expect(stderr.join("")).not.toContain(secret)
        expect(stderr.join("")).not.toContain("$(whoami)")
        expect(stderr.join("")).not.toContain("${CLOUDFLARE_ACCOUNT_ID}")
        expect(failure).toBeInstanceOf(AccountError)
        expect(failure).toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
        expect(JSON.stringify({ failure, failedStderr })).not.toMatch(
            /top-secret-value-xyz|\$\(whoami\)|\$\{CLOUDFLARE_ACCOUNT_ID\}/,
        )
        expect(JSON.stringify({ stderr, failedStderr })).not.toMatch(
            /top-secret-value-xyz|\$\(whoami\)|\$\{CLOUDFLARE_ACCOUNT_ID\}/,
        )
        expect(JSON.stringify(childEnvironments)).not.toContain(secret)
        expect(JSON.stringify(childEnvironments)).not.toContain(
            "OPAQUE_SECRET=",
        )
        expect(JSON.stringify(childEnvironments)).not.toContain("X=")
        expect(JSON.stringify(childEnvironments)).not.toContain("$(whoami)")
        expect(JSON.stringify(childEnvironments)).not.toContain(
            "${CLOUDFLARE_ACCOUNT_ID}",
        )
        expect(JSON.stringify(childEnvironments)).not.toContain("${secret}")
        expect(childEnvironments[0]).toMatchObject({
            OPAQUE_AMBIENT: "ambient-marker",
        })
        expect(childEnvironments[0]).not.toHaveProperty("SURVEY_DEPLOY_TOKEN")
        expect(JSON.stringify(childEnvironments)).not.toContain(token)
        expect(
            JSON.stringify({ stderr, resolved, childEnvironments }),
        ).not.toMatch(
            /top-secret-value-xyz|\$\(whoami\)|\$\{CLOUDFLARE_ACCOUNT_ID\}/,
        )
        expect(preserved).toBe(content)
    })

    it("対話の質問・記録通知と記録ファイルに専用トークンを残さない", async () => {
        const token = "fake-deploy-token-1234"
        const root = await mkdtemp(join(tmpdir(), "survey-account-token-"))
        const output: string[] = []
        try {
            const service = createSurveyAccountService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: token },
                readEnvLine: async () => undefined,
                writeStderr: text => output.push(text),
                run: () => ({
                    status: 0,
                    stdout: JSON.stringify({
                        loggedIn: true,
                        accounts: [
                            { id: validId, name: "first" },
                            { id: "a".repeat(32), name: "second" },
                        ],
                    }),
                    stderr: token,
                }),
                canPrompt: () => true,
                chooseAccount: async () => validId,
            })
            const account = await service.resolveAccount()
            await service.persistAccount(account)
            const file = await readFile(join(root, ".dev.vars"), "utf8")
            expect(JSON.stringify({ account, output, file })).not.toContain(
                token,
            )
            expect(file).toBe(`CLOUDFLARE_ACCOUNT_ID='${validId}'\n`)

            const failed = createSurveyAccountService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: token },
                readEnvLine: async () => undefined,
                run: () => ({ status: 1, stdout: token, stderr: token }),
            })
            const failure = await failed.resolveAccount().catch(error => error)
            expect(String(failure)).not.toContain(token)
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })

    it("実際のアカウント選択プロンプトに専用トークンを表示しない", async () => {
        const token = "fake-deploy-token-1234"
        const extraToken = "hidden-extra-token-5678"
        const root = await mkdtemp(join(tmpdir(), "survey-account-prompt-"))
        const output: string[] = []
        try {
            const service = createSurveyAccountService({
                root,
                env: { SURVEY_DEPLOY_TOKEN: token },
                readEnvLine: async () => undefined,
                writeStderr: text => output.push(text),
                run: () => ({
                    status: 0,
                    stdout: JSON.stringify({
                        loggedIn: true,
                        accounts: [
                            { id: validId, name: "safe-first" },
                            { id: "a".repeat(32), name: "safe-name" },
                        ],
                        metadata: { token },
                        extra: { token: extraToken },
                    }),
                    stderr: `${token} ${extraToken}`,
                }),
                canPrompt: () => true,
                chooseAccount: accounts =>
                    chooseAccount(accounts, {
                        stdinIsTTY: () => true,
                        stdoutIsTTY: () => true,
                        writeStderr: text => output.push(text),
                        readChoice: async () => "2",
                    }),
            })
            const resolved = await service.resolveAccount()
            expect(output.join("")).not.toContain(token)
            expect(JSON.stringify(resolved)).not.toContain(token)
            expect(JSON.stringify({ output, resolved })).not.toContain(
                extraToken,
            )
            expect(JSON.stringify({ output, resolved })).not.toContain(token)
        } finally {
            await rm(root, { recursive: true, force: true })
        }
    })
})

describe("共有 .dev.vars 行 IO", () => {
    let root: string

    beforeEach(async () => {
        root = await mkdtemp(join(tmpdir(), "survey-env-line-"))
    })

    afterEach(async () => {
        await rm(root, { recursive: true, force: true })
    })

    it("対象行なしと空行を区別する", async () => {
        await expect(
            readEnvLine(accountEnvLineRule, root),
        ).resolves.toBeUndefined()
        await writeFile(join(root, ".dev.vars"), "CLOUDFLARE_ACCOUNT_ID=\n")
        await expect(readEnvLine(accountEnvLineRule, root)).resolves.toBe("")
    })

    it("自分の書き込み後は次のキーを書けるが外部変更は競合にする", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        const original = Buffer.from("OPAQUE=\xff\r\n")
        await writeFile(join(root, ".dev.vars"), original)
        expect(
            await writeEnvLine(accountEnvLineRule, validId, {
                mode: "append-if-absent",
                root,
            }),
        ).toBe("written")
        expect(
            await writeEnvLine(tokenRule, "fake-token", {
                mode: "append-if-absent",
                root,
            }),
        ).toBe("written")
        await expect(readFile(join(root, ".dev.vars"))).resolves.toEqual(
            Buffer.concat([
                original,
                Buffer.from(`CLOUDFLARE_ACCOUNT_ID='${validId}'\r\n`),
                Buffer.from("SURVEY_DEPLOY_TOKEN='fake-token'\r\n"),
            ]),
        )
        await readEnvLine(accountEnvLineRule, root)
        await writeFile(join(root, ".dev.vars"), "EXTERNAL=change\n")
        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({ kind: "storage-write" })
    })

    it("新規ファイルへの連続書き込みを繰り返しても成功する", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        for (let index = 0; index < 20; index += 1) {
            const freshRoot = await mkdtemp(
                join(tmpdir(), "survey-env-line-new-file-"),
            )
            try {
                await expect(
                    writeEnvLine(accountEnvLineRule, validId, {
                        mode: "append-if-absent",
                        root: freshRoot,
                    }),
                ).resolves.toBe("written")
                await expect(
                    writeEnvLine(tokenRule, `token-${index}`, {
                        mode: "append-if-absent",
                        root: freshRoot,
                    }),
                ).resolves.toBe("written")
                const content = await readFile(
                    join(freshRoot, ".dev.vars"),
                    "utf8",
                )
                expect(content).toContain(`CLOUDFLARE_ACCOUNT_ID='${validId}'`)
                expect(content).toContain(
                    `SURVEY_DEPLOY_TOKEN='token-${index}'`,
                )
            } finally {
                await rm(freshRoot, { recursive: true, force: true })
            }
        }
    })

    it("一時リンク削除で ctime が変わっても次の書き込みを受け入れる", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        const path = join(root, ".dev.vars")
        const remove = vi.mocked(rm)
        const originalRemove = remove.getMockImplementation()!
        remove.mockImplementationOnce(async (...args) => {
            await native.rm(...args)
            await native.chmod(path, 0o400)
            await native.chmod(path, 0o600)
        })

        await expect(
            writeEnvLine(accountEnvLineRule, validId, {
                mode: "append-if-absent",
                root,
            }),
        ).resolves.toBe("written")
        remove.mockImplementation(originalRemove)
        await expect(
            writeEnvLine(tokenRule, "fake-token", {
                mode: "append-if-absent",
                root,
            }),
        ).resolves.toBe("written")
        await expect(readFile(path, "utf8")).resolves.toContain(
            "SURVEY_DEPLOY_TOKEN='fake-token'",
        )
    })

    it("書き込み直後の外部変更を次のキー書き込みで検出する", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        await writeFile(join(root, ".dev.vars"), "EXISTING=value\n")
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "append-if-absent",
            root,
        })
        await writeFile(join(root, ".dev.vars"), "EXTERNAL=change\n")

        await expect(
            writeEnvLine(tokenRule, "fake-token", {
                mode: "append-if-absent",
                root,
            }),
        ).rejects.toMatchObject({ kind: "storage-write" })
    })

    it("新規ファイルへの1回目の書き込み後に入った外部変更を検出する", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        const path = join(root, ".dev.vars")
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "append-if-absent",
            root,
        })
        await writeFile(path, "EXTERNAL=change\n")

        await expect(
            writeEnvLine(tokenRule, "fake-token", {
                mode: "append-if-absent",
                root,
            }),
        ).rejects.toMatchObject({ kind: "storage-write" })
    })

    it("rename 後の snapshot 作成前に入った外部変更を吸収しない", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        const path = join(root, ".dev.vars")
        await writeFile(path, "EXISTING=value\n")
        const rename = vi.mocked(renameFile)
        const originalRename = rename.getMockImplementation()!
        rename.mockImplementationOnce(async (...args) => {
            await originalRename(...args)
            await writeFile(path, "EXTERNAL=change\n")
        })

        let firstError: unknown
        try {
            await writeEnvLine(accountEnvLineRule, validId, {
                mode: "append-if-absent",
                root,
            })
        } catch (error) {
            firstError = error
        }
        let secondError: unknown
        try {
            await writeEnvLine(tokenRule, "fake-token", {
                mode: "append-if-absent",
                root,
            })
        } catch (error) {
            secondError = error
        }

        expect(
            (firstError as EnvLineError | undefined)?.kind ===
                "storage-write" ||
                (secondError as EnvLineError | undefined)?.kind ===
                    "storage-write",
        ).toBe(true)
        expect(await readFile(path, "utf8")).not.toContain(
            "SURVEY_DEPLOY_TOKEN",
        )
        expect(await readFile(path, "utf8")).toContain("EXTERNAL=change")
    })

    it.each(["SURVEY_DEPLOY_TOKEN=\n", "SURVEY_DEPLOY_TOKEN='different'\n"])(
        "append-if-absent は既存行を値に関係なく保持する: %s",
        async existing => {
            const tokenRule = {
                key: "SURVEY_DEPLOY_TOKEN" as const,
                validate: (value: string) => value.length > 0,
            }
            const original = Buffer.from(`OPAQUE=\xff\r\n${existing}`)
            await writeFile(join(root, ".dev.vars"), original)
            await expect(
                writeEnvLine(tokenRule, "fake-token", {
                    mode: "append-if-absent",
                    root,
                }),
            ).resolves.toBe("present")
            await expect(readFile(join(root, ".dev.vars"))).resolves.toEqual(
                original,
            )
        },
    )

    it("temp file は作成時から 0600 で開く", async () => {
        const open = vi.mocked(openFile)
        const originalOpen = open.getMockImplementation()!
        const createModes: number[] = []
        open.mockImplementation(async (openedPath, flags, mode) => {
            if (String(openedPath).endsWith(".tmp"))
                createModes.push(Number(mode))
            return originalOpen(openedPath, flags, mode)
        })
        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })
        expect(createModes).toEqual([0o600])
        open.mockReset()
        open.mockImplementation((...args) => originalOpen(...args))
    })

    it("既存 0640 の一時ファイルは rename 時も 0600 で、その後 handle 経由で復元する", async () => {
        const path = join(root, ".dev.vars")
        await writeFile(path, "EXISTING=value\n")
        await chmod(path, 0o640)
        const rename = vi.mocked(renameFile)
        const originalRename = rename.getMockImplementation()!
        let modeAtRename: number | undefined
        rename.mockImplementationOnce(async (source, destination) => {
            modeAtRename = (await stat(String(source))).mode & 0o777
            await originalRename(source, destination)
        })

        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })

        expect(modeAtRename).toBe(0o600)
        expect((await stat(path)).mode & 0o777).toBe(0o640)
    })

    it("post-rename mode 復元失敗は storage-write を返す", async () => {
        const path = join(root, ".dev.vars")
        await writeFile(path, "EXISTING=value\n")
        await chmod(path, 0o640)
        const open = vi.mocked(openFile)
        const originalOpen = open.getMockImplementation()!
        open.mockImplementation(async (openedPath, ...args) => {
            const handle = await originalOpen(openedPath, ...args)
            if (String(openedPath).endsWith(".tmp")) {
                const originalChmod = handle.chmod.bind(handle)
                vi.spyOn(handle, "chmod")
                    .mockImplementationOnce(originalChmod)
                    .mockRejectedValueOnce(
                        new Error("permission restore failed"),
                    )
            }
            return handle
        })

        await expect(
            writeEnvLine(accountEnvLineRule, validId, { mode: "upsert", root }),
        ).rejects.toMatchObject({ kind: "storage-write" })
        open.mockReset().mockImplementation(originalOpen)
        expect((await stat(path)).mode & 0o777).toBe(0o600)
    })

    it("chown の EPERM は無視し、元の mode を保って後続の書き込みも許す", async () => {
        const tokenRule = {
            key: "SURVEY_DEPLOY_TOKEN" as const,
            validate: (value: string) => value.length > 0,
        }
        const path = join(root, ".dev.vars")
        const original = "EXISTING=value\n"
        await writeFile(path, original)
        await chmod(path, 0o660)
        const open = vi.mocked(openFile)
        const originalOpen = open.getMockImplementation()!
        open.mockImplementation(async (openedPath, ...args) => {
            const handle = await originalOpen(openedPath, ...args)
            if (String(openedPath).endsWith(".tmp")) {
                const originalStat = handle.stat.bind(handle)
                vi.spyOn(handle, "stat").mockImplementationOnce(async () => {
                    const info = await originalStat()
                    return Object.assign(
                        Object.create(Object.getPrototypeOf(info)),
                        info,
                        {
                            uid: info.uid + 1,
                        },
                    )
                })
                vi.spyOn(handle, "chown").mockRejectedValueOnce(
                    Object.assign(new Error("permission denied"), {
                        code: "EPERM",
                    }),
                )
            }
            return handle
        })

        await expect(
            writeEnvLine(accountEnvLineRule, validId, {
                mode: "upsert",
                root,
            }),
        ).resolves.toBe("written")
        expect((await stat(path)).mode & 0o777).toBe(0o660)
        const updated = await readFile(path, "utf8")
        expect(updated).toContain(original.trimEnd())
        expect(updated).toContain(`CLOUDFLARE_ACCOUNT_ID='${validId}'`)
        await expect(
            writeEnvLine(tokenRule, "fake-token", { mode: "upsert", root }),
        ).resolves.toBe("written")
        expect((await stat(path)).mode & 0o777).toBe(0o660)
        open.mockReset().mockImplementation(originalOpen)
    })

    it("既存 0600 の mode を書き込み後も維持し、temp を広げない", async () => {
        const path = join(root, ".dev.vars")
        await writeFile(path, "EXISTING=value\n")
        await chmod(path, 0o600)
        const rename = vi.mocked(renameFile)
        const originalRename = rename.getMockImplementation()!
        let modeAtRename: number | undefined
        rename.mockImplementationOnce(async (source, destination) => {
            modeAtRename = (await stat(String(source))).mode & 0o777
            await originalRename(source, destination)
        })

        await writeEnvLine(accountEnvLineRule, validId, {
            mode: "upsert",
            root,
        })

        expect(modeAtRename).toBe(0o600)
        expect((await stat(path)).mode & 0o777).toBe(0o600)
    })
})
