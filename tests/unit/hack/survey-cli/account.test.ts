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
} from "../../../../hack/survey-cli/account"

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
})
