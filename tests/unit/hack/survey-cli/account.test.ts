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
}))

import {
    AccountError,
    readAccountLine,
    writeAccountLine,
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
    return {
        ...actual,
        rename: vi.fn(actual.rename),
        link: vi.fn(actual.link),
        chmod: vi.fn(actual.chmod),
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
            readAccountLine: read,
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
            readAccountLine: async root => {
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
            readAccountLine: read,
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
            readAccountLine: async () => secondId,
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
            readAccountLine: async () => undefined,
            run: () => result,
        })
        await expect(service.resolveAccount()).rejects.toMatchObject({ kind })
    })

    it("単一候補は自動選択し、複数候補の非対話と中止を区別する", async () => {
        const choose = vi.fn(async () => secondId)
        const single = createSurveyAccountService({
            env: {},
            readAccountLine: async () => undefined,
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
            readAccountLine: async () => undefined,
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
            readAccountLine: async () => undefined,
            run: () => result,
            canPrompt: () => true,
            chooseAccount: async () => undefined,
        })
        await expect(cancelled.resolveAccount()).rejects.toMatchObject({
            kind: "cancelled",
        })
    })

    it("対話選択のみ事前確認し、false のときは省く", async () => {
        const write = vi.fn(async () => undefined)
        const root = await mkdtemp(join(tmpdir(), "survey-account-service-"))
        try {
            const service = createSurveyAccountService({
                root,
                env: {},
                readAccountLine: async () => undefined,
                writeAccountLine: write,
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
                readAccountLine: async () => undefined,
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
                readAccountLine: async () => undefined,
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
        const write = vi.fn(async () => undefined)
        const stderr = vi.fn()
        const service = createSurveyAccountService({
            env: { CLOUDFLARE_ACCOUNT_ID: validId },
            readAccountLine: async () => undefined,
            writeAccountLine: write,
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
        const write = vi.fn(async () => undefined)
        const service = createSurveyAccountService({
            root: "/tmp/survey-root",
            env: { SURVEY_DEPLOY_TOKEN: "fake-token" },
            readAccountLine: async () => undefined,
            writeAccountLine: write,
            run,
            canPrompt: () => true,
            chooseAccount: async () => secondId,
            writeStderr: stderr,
        })
        const account = await service.resolveAccount({ checkWritable: false })
        expect(write).not.toHaveBeenCalled()
        await service.persistAccount(account)
        expect(write).toHaveBeenCalledWith(secondId, "/tmp/survey-root")
        expect(stderr).toHaveBeenCalledWith(
            "Cloudflare アカウント ID を .dev.vars に記録しました。\n",
        )
    })

    it("記録失敗は通知せず storage-write にする", async () => {
        const stderr = vi.fn()
        const service = createSurveyAccountService({
            env: {},
            readAccountLine: async () => undefined,
            writeAccountLine: async () => {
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
        ["単引用", `CLOUDFLARE_ACCOUNT_ID=' ${validId} '\n`, validId],
        ["二重引用", `CLOUDFLARE_ACCOUNT_ID=\"${validId}\"\n`, validId],
        ["空", "CLOUDFLARE_ACCOUNT_ID=  \n", undefined],
    ])("%s の値を読む", async (_label, contents, expected) => {
        await writeFile(join(root, ".dev.vars"), contents)
        await expect(readAccountLine(root)).resolves.toBe(expected)
    })

    it("置換・追加時に対象外のバイト列と改行を保つ", async () => {
        const original = Buffer.from(
            `TOKEN='secret'\r\nCLOUDFLARE_ACCOUNT_ID=${validId}\r\nTAIL=\xff\n`,
        )
        await writeFile(join(root, ".dev.vars"), original)
        await chmod(join(root, ".dev.vars"), 0o640)
        await readAccountLine(root)
        await writeAccountLine("abcdefabcdefabcdefabcdefabcdefab", root)
        expect(await readFile(join(root, ".dev.vars"))).toEqual(
            Buffer.from(
                "TOKEN='secret'\r\nCLOUDFLARE_ACCOUNT_ID='abcdefabcdefabcdefabcdefabcdefab'\r\nTAIL=\xff\n",
            ),
        )

        await writeFile(
            join(root, ".dev.vars"),
            Buffer.from("TOKEN='secret'\r\nTAIL=\xff\n"),
        )
        await readAccountLine(root)
        await writeAccountLine(validId, root)
        const appended = await readFile(join(root, ".dev.vars"))
        expect(appended).toEqual(
            Buffer.concat([
                Buffer.from("TOKEN='secret'\r\nTAIL=\xff\n"),
                Buffer.from(`CLOUDFLARE_ACCOUNT_ID='${validId}'\r\n`),
            ]),
        )

        await readAccountLine(root)
        await writeAccountLine(validId, root)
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
        await readAccountLine(root)
        await writeAccountLine(replacement, root)
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            `CLOUDFLARE_ACCOUNT_ID='${replacement}'`,
        )

        await writeFile(join(root, ".dev.vars"), "KEEP=last")
        await readAccountLine(root)
        await writeAccountLine(validId, root)
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            `KEEP=last\n${assignment}\n`,
        )
    })

    it("非 UTF-8 の対象外バイトをそのまま保つ", async () => {
        const original = Buffer.from([0x54, 0x4f, 0x4b, 0x45, 0x4e, 0x3d, 0xff])
        await writeFile(join(root, ".dev.vars"), original)
        await readAccountLine(root)
        await writeAccountLine(validId, root)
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
        await expect(readAccountLine(root)).rejects.toMatchObject({
            kind: "invalid-account",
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
            await expect(readAccountLine(root)).rejects.toMatchObject({
                kind: "invalid-account",
            })
        }
    })

    it("新規ファイルは 0600、既存ファイルの mode は広げない", async () => {
        await writeAccountLine(validId, root)
        expect((await stat(join(root, ".dev.vars"))).mode & 0o777).toBe(0o600)
        await chmod(join(root, ".dev.vars"), 0o400)
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
            kind: "storage-write",
        })
        expect((await stat(join(root, ".dev.vars"))).mode & 0o777).toBe(0o400)
    })

    it("シンボリックリンクをたどらない", async () => {
        const victim = join(root, "victim")
        await writeFile(victim, "SAFE=1\n")
        await symlink(victim, join(root, ".dev.vars"))
        await expect(readAccountLine(root)).rejects.toMatchObject({
            kind: "storage-read",
        })
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(victim, "utf8")).resolves.toBe("SAFE=1\n")
    })

    it("読み取り時にあるシンボリックリンクを開かず内容を漏らさない", async () => {
        const secret = "PRIVATE_TARGET_CONTENT\n"
        const victim = join(root, "victim")
        await writeFile(victim, secret)
        await symlink(victim, join(root, ".dev.vars"))
        await expect(readAccountLine(root)).rejects.toMatchObject({
            kind: "storage-read",
            message: "storage-read",
        })
    })

    it("読み取り後に対象がシンボリックリンクへ変わったら書き込まない", async () => {
        const target = join(root, "target")
        const path = join(root, ".dev.vars")
        await writeFile(path, "KEEP=original\n")
        await writeFile(target, "TARGET=untouched\n")
        await readAccountLine(root)
        await rm(path)
        await symlink(target, path)
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(target, "utf8")).resolves.toBe(
            "TARGET=untouched\n",
        )
        expect(
            (await readdir(root)).filter(name => name.endsWith(".tmp")),
        ).toEqual([])
    })

    it("保存後のキャッシュ再読み込み失敗を storage-write にする", async () => {
        const path = join(root, ".dev.vars")
        await writeFile(path, "KEEP=1\n")
        await readAccountLine(root)
        const rename = vi.mocked(renameFile)
        const open = vi.mocked(openFile)
        const renameImplementation = rename.getMockImplementation()
        expect(renameImplementation).toBeDefined()
        rename.mockImplementationOnce(async (...args) => {
            await renameImplementation!(...args)
            open.mockRejectedValueOnce(new Error("private read failure"))
        })
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
        await expect(readFile(path, "utf8")).resolves.toBe(
            `KEEP=1\nCLOUDFLARE_ACCOUNT_ID='${validId}'\n`,
        )
        rename.mockClear()
        open.mockClear()
    })

    it("対象ファイルへの書き込み権限確認に失敗したら何も変更しない", async () => {
        const path = join(root, ".dev.vars")
        const directory = root
        const content = "KEEP=unchanged\n"
        await writeFile(path, content)
        await chmod(path, 0o600)
        await readAccountLine(root)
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
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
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
        await readAccountLine(root)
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
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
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
        await readAccountLine(root)
        rename.mockClear()
        link.mockClear()
        chmodMock.mockClear()
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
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
        await readAccountLine(root)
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
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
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
        await readAccountLine(root)
        const rename = vi.mocked(renameFile)
        const originalRename = rename.getMockImplementation()!
        rename.mockImplementationOnce(async (source, destination) => {
            await rm(destination)
            await symlink(target, destination)
            await originalRename(source, destination)
        })
        await writeAccountLine(validId, root)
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
        await readAccountLine(root)
        await writeFile(join(root, ".dev.vars"), "KEEP=changed\n")
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
            kind: "storage-write",
        })
        await expect(readFile(join(root, ".dev.vars"), "utf8")).resolves.toBe(
            "KEEP=changed\n",
        )
    })

    it("読み取り・書き込み失敗を秘密なしの AccountError にする", async () => {
        await mkdir(join(root, ".dev.vars"))
        await expect(readAccountLine(root)).rejects.toBeInstanceOf(AccountError)
        await expect(readAccountLine(root)).rejects.toMatchObject({
            kind: "storage-read",
            message: "storage-read",
        })
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
            kind: "storage-write",
            message: "storage-write",
        })
    })

    it("更新失敗時に一時ファイルを除去する", async () => {
        await writeFile(join(root, ".dev.vars"), "KEEP=1\n")
        const rename = vi.mocked(renameFile)
        rename.mockRejectedValueOnce(new Error("secret"))
        await expect(writeAccountLine(validId, root)).rejects.toMatchObject({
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
            await readAccountLine(root)
            await readAccountLine(second)
            await writeAccountLine(validId, root)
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
            writeAccountLine: async () => {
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
                readAccountLine: async () => undefined,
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
                readAccountLine: async () => undefined,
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
                readAccountLine: async () => undefined,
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
