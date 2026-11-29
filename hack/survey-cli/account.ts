/**
 * 作業ツリー直下の Cloudflare アカウント設定行を安全に扱う。
 *
 * - `.dev.vars` の対象外のバイト列は解釈せず保持する。
 */
import { randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { access, chmod, lstat, link, open, rename, rm } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

export type AccountErrorKind =
    | "non-interactive"
    | "cancelled"
    | "invalid-account"
    | "storage-read"
    | "storage-write"

export class AccountError extends Error {
    constructor(public kind: AccountErrorKind) {
        super(kind)
        this.name = "AccountError"
    }
}

type FileSnapshot = {
    content: Buffer
    dev: number
    ino: number
    mode: number
    uid: number
    gid: number
    size: number
    mtimeMs: number
    ctimeMs: number
}

const accountKey = "CLOUDFLARE_ACCOUNT_ID"
const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")
const snapshots = new Map<string, FileSnapshot | undefined>()

const filePath = (root: string): string => join(resolve(root), ".dev.vars")

const readSnapshot = async (
    path: string,
): Promise<FileSnapshot | undefined> => {
    let initial
    try {
        initial = await lstat(path)
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined
        throw new AccountError("storage-read")
    }
    if (initial.isSymbolicLink() || !initial.isFile())
        throw new AccountError("storage-read")

    let handle
    try {
        handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
        const info = await handle.stat()
        if (!info.isFile()) throw new AccountError("storage-read")
        const content = await handle.readFile()
        const after = await lstat(path)
        if (
            after.isSymbolicLink() ||
            !after.isFile() ||
            after.dev !== info.dev ||
            after.ino !== info.ino
        )
            throw new AccountError("storage-read")
        return {
            content,
            dev: info.dev,
            ino: info.ino,
            mode: info.mode,
            uid: info.uid,
            gid: info.gid,
            size: info.size,
            mtimeMs: info.mtimeMs,
            ctimeMs: info.ctimeMs,
        }
    } catch (error) {
        if (error instanceof AccountError) throw error
        throw new AccountError("storage-read")
    } finally {
        try {
            await handle?.close()
        } catch {
            // 読み取り後の close 失敗は内容を公開しない。
        }
    }
}

const assertSameTarget = async (
    path: string,
    snapshot: FileSnapshot,
): Promise<void> => {
    let handle
    try {
        handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW)
        const opened = await handle.stat()
        const current = await lstat(path)
        if (
            !opened.isFile() ||
            !current.isFile() ||
            current.isSymbolicLink() ||
            opened.dev !== snapshot.dev ||
            opened.ino !== snapshot.ino ||
            current.dev !== snapshot.dev ||
            current.ino !== snapshot.ino
        ) {
            throw new AccountError("storage-write")
        }
    } catch (error) {
        if (error instanceof AccountError) throw error
        throw new AccountError("storage-write")
    } finally {
        try {
            await handle?.close()
        } catch {
            // 書き込み拒否の種類だけを返す。
        }
    }
}

type Line = { start: number; end: number; body: Buffer; terminator: Buffer }

const linesOf = (content: Buffer): Line[] => {
    const lines: Line[] = []
    let start = 0
    while (start < content.length) {
        const newline = content.indexOf(0x0a, start)
        const end = newline === -1 ? content.length : newline + 1
        const raw = content.subarray(start, end)
        const terminator =
            newline === -1
                ? Buffer.alloc(0)
                : raw.subarray(
                      raw.length -
                          (raw.length > 1 && raw[raw.length - 2] === 0x0d
                              ? 2
                              : 1),
                  )
        const body = raw.subarray(0, raw.length - terminator.length)
        lines.push({ start, end, body, terminator })
        start = end
    }
    return lines
}

const accountValue = (line: Buffer): string | undefined => {
    const text = line.toString("utf8")
    const match = /^\s*CLOUDFLARE_ACCOUNT_ID\s*=(.*)$/.exec(text)
    if (!match) return undefined
    let value = match[1].trim()
    if (
        value.startsWith("'") ||
        value.startsWith('"') ||
        value.endsWith("'") ||
        value.endsWith('"')
    ) {
        const quote = value[0]
        if (
            (quote !== "'" && quote !== '"') ||
            value.at(-1) !== quote ||
            value.length < 2
        ) {
            throw new AccountError("invalid-account")
        }
        value = value.slice(1, -1).trim()
    }
    if (value === "") return ""
    if (!/^[0-9a-fA-F]{32}$/.test(value))
        throw new AccountError("invalid-account")
    return value
}

const extractAccount = (content: Buffer): string | undefined => {
    let found = false
    let result: string | undefined
    for (const line of linesOf(content)) {
        let value: string | undefined
        try {
            const body =
                line.body.at(-1) === 0x0d
                    ? line.body.subarray(0, -1)
                    : line.body
            value = accountValue(body)
        } catch {
            throw new AccountError("invalid-account")
        }
        if (value === undefined) continue
        if (found) throw new AccountError("invalid-account")
        found = true
        result = value || undefined
    }
    return result
}

const sameSnapshot = (
    left: FileSnapshot | undefined,
    right: FileSnapshot | undefined,
): boolean => {
    if (!left || !right) return left === right
    return (
        left.dev === right.dev &&
        left.ino === right.ino &&
        left.mode === right.mode &&
        left.uid === right.uid &&
        left.gid === right.gid &&
        left.size === right.size &&
        left.mtimeMs === right.mtimeMs &&
        left.ctimeMs === right.ctimeMs &&
        left.content.equals(right.content)
    )
}

export const readAccountLine = async (
    root = defaultRoot,
): Promise<string | undefined> => {
    const path = filePath(root)
    let snapshot: FileSnapshot | undefined
    try {
        snapshot = await readSnapshot(path)
        const value = snapshot ? extractAccount(snapshot.content) : undefined
        snapshots.set(path, snapshot)
        return value
    } catch (error) {
        snapshots.set(path, snapshot)
        if (error instanceof AccountError) throw error
        throw new AccountError("storage-read")
    }
}

const assertWritable = async (
    path: string,
    snapshot: FileSnapshot | undefined,
): Promise<void> => {
    const directory = dirname(path)
    try {
        const dirInfo = await lstat(directory)
        if (
            !dirInfo.isDirectory() ||
            (dirInfo.mode & 0o222) === 0 ||
            (dirInfo.mode & 0o111) === 0
        ) {
            throw new AccountError("storage-write")
        }
        await access(directory, constants.W_OK | constants.X_OK)
        if (snapshot) {
            if ((snapshot.mode & 0o222) === 0)
                throw new AccountError("storage-write")
            await access(path, constants.W_OK)
        }
    } catch (error) {
        if (error instanceof AccountError) throw error
        throw new AccountError("storage-write")
    }
}

const targetLines = (content: Buffer): Line[] =>
    linesOf(content).filter(line => {
        const body =
            line.body.at(-1) === 0x0d ? line.body.subarray(0, -1) : line.body
        return /^\s*CLOUDFLARE_ACCOUNT_ID\s*=/.test(body.toString("utf8"))
    })

const updatedContent = (content: Buffer, id: string): Buffer => {
    extractAccount(content)
    const lines = targetLines(content)
    const assignment = Buffer.from(`${accountKey}='${id}'`)
    if (lines.length > 1) throw new AccountError("invalid-account")
    if (lines.length === 1) {
        const line = lines[0]
        return Buffer.concat([
            content.subarray(0, line.start),
            assignment,
            line.terminator,
            content.subarray(line.end),
        ])
    }
    if (content.length === 0)
        return Buffer.concat([assignment, Buffer.from("\n")])
    const eol = content.includes(Buffer.from("\r\n"))
        ? Buffer.from("\r\n")
        : Buffer.from("\n")
    const separator = content.at(-1) === 0x0a ? Buffer.alloc(0) : eol
    return Buffer.concat([content, separator, assignment, eol])
}

export const writeAccountLine = async (
    id: string,
    root = defaultRoot,
): Promise<void> => {
    if (!/^[0-9a-fA-F]{32}$/.test(id)) throw new AccountError("invalid-account")
    const path = filePath(root)
    let expected = snapshots.has(path) ? snapshots.get(path) : undefined
    if (!snapshots.has(path)) {
        try {
            expected = await readSnapshot(path)
        } catch {
            throw new AccountError("storage-write")
        }
    }
    let tempPath: string | undefined
    let tempHandle
    try {
        let current: FileSnapshot | undefined
        try {
            current = await readSnapshot(path)
        } catch {
            throw new AccountError("storage-write")
        }
        if (!sameSnapshot(expected, current))
            throw new AccountError("storage-write")
        await assertWritable(path, current)
        const oldContent = current?.content ?? Buffer.alloc(0)
        const content = updatedContent(oldContent, id)
        const tempName = `.dev.vars.${randomUUID()}.tmp`
        tempPath = join(dirname(path), tempName)
        tempHandle = await open(tempPath, "wx", 0o600)
        await tempHandle.writeFile(content)
        if (current) {
            try {
                await tempHandle.chown(current.uid, current.gid)
            } catch {
                // Ownership changes can be unavailable to the current user.
            }
            await tempHandle.chmod(current.mode & 0o7777)
        } else {
            await tempHandle.chmod(0o600)
        }
        await tempHandle.close()
        tempHandle = undefined

        let latest: FileSnapshot | undefined
        try {
            latest = await readSnapshot(path)
        } catch {
            throw new AccountError("storage-write")
        }
        if (!sameSnapshot(expected, latest))
            throw new AccountError("storage-write")
        if (latest) {
            await assertSameTarget(path, latest)
            // rename はリンク先でなくエントリを置換する。確認直後の競合窓は残り、CLI 操作の直列実行を前提とする。
            await rename(tempPath, path)
        } else await link(tempPath, path)
        if (!latest) await rm(tempPath, { force: true })
        tempPath = undefined
        try {
            const saved = await readSnapshot(path)
            snapshots.set(path, saved)
        } catch {
            throw new AccountError("storage-write")
        }
    } catch (error) {
        if (error instanceof AccountError) throw error
        throw new AccountError("storage-write")
    } finally {
        try {
            await tempHandle?.close()
        } catch {
            // A closed handle needs no further cleanup.
        }
        if (tempPath) {
            try {
                await rm(tempPath, { force: true })
            } catch {
                // Cleanup failure does not reveal file contents.
            }
        }
    }
}
