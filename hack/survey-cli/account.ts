/**
 * 作業ツリー直下の .dev.vars 対象行を安全に扱う。
 *
 * - 対象外のバイト列は解釈せず保持する。
 * - 読み書きはキー別 rule と共有 snapshot で行う。
 */
import { randomUUID } from "node:crypto"
import { constants } from "node:fs"
import { access, lstat, link, open, rename, rm } from "node:fs/promises"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import { canPrompt, chooseAccount, type AccountChoice } from "./prompt"
import { RemoteError, runLocal, type RunCommand } from "./remote"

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

export type ResolvedAccount = {
    id: string
    source: "env" | "file" | "single" | "prompt"
}

export type SurveyAccountService = {
    resolveAccount(options?: {
        checkWritable?: boolean
    }): Promise<ResolvedAccount>
    persistAccount(account: ResolvedAccount): Promise<void>
}

export type SurveyAccountServiceOptions = {
    root?: string
    env?: NodeJS.ProcessEnv
    run?: RunCommand
    readEnvLine?: typeof readEnvLine
    checkEnvLineWritable?: typeof checkEnvLineWritable
    writeEnvLine?: typeof writeEnvLine
    canPrompt?: () => boolean
    chooseAccount?: (
        accounts: readonly AccountChoice[],
    ) => Promise<string | undefined>
    writeStderr?: (text: string) => void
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

export type EnvLineKey = "CLOUDFLARE_ACCOUNT_ID" | "SURVEY_DEPLOY_TOKEN"
export type EnvLineRule = {
    key: EnvLineKey
    validate: (value: string) => boolean
}
export type EnvLineWriteMode = "upsert" | "append-if-absent"
export type EnvLineWriteResult = "written" | "present"

const validAccountId = (value: unknown): value is string =>
    typeof value === "string" && /^[0-9a-fA-F]{32}$/.test(value)

export const accountEnvLineRule: EnvLineRule = {
    key: "CLOUDFLARE_ACCOUNT_ID",
    validate: validAccountId,
}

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

const parseEnvLineValue = (
    line: Buffer,
    rule: EnvLineRule,
): string | undefined => {
    const text = line.toString("utf8")
    const assignment = new RegExp(`^\\s*${rule.key}\\s*=`).exec(text)
    if (!assignment) return undefined
    const valueText = text.slice(assignment[0].length)
    let value = valueText.replace(/^[ \t]+|[ \t]+$/g, "")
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
            throw new EnvLineError("invalid")
        }
        value = value.slice(1, -1)
    }
    if (value === "") return ""
    if (!rule.validate(value)) throw new EnvLineError("invalid")
    return value
}

export type EnvLineErrorKind = "invalid" | "storage-read" | "storage-write"
export class EnvLineError extends Error {
    constructor(public kind: EnvLineErrorKind) {
        super(kind)
        this.name = "EnvLineError"
    }
}

const extractEnvLine = (
    content: Buffer,
    rule: EnvLineRule,
): string | undefined => {
    let found = false
    let result: string | undefined
    for (const line of linesOf(content)) {
        let value: string | undefined
        try {
            value = parseEnvLineValue(line.body, rule)
        } catch {
            throw new EnvLineError("invalid")
        }
        if (value === undefined) continue
        if (found) throw new EnvLineError("invalid")
        found = true
        result = value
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

export const readEnvLine = async (
    rule: EnvLineRule,
    root = defaultRoot,
): Promise<string | undefined> => {
    const path = filePath(root)
    let snapshot: FileSnapshot | undefined
    try {
        snapshot = await readSnapshot(path)
        const value = snapshot
            ? extractEnvLine(snapshot.content, rule)
            : undefined
        snapshots.set(path, snapshot)
        return value
    } catch (error) {
        snapshots.set(path, snapshot)
        if (error instanceof EnvLineError) throw error
        throw new EnvLineError("storage-read")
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

export const checkEnvLineWritable = async (
    root = defaultRoot,
): Promise<void> => {
    const path = filePath(root)
    const directory = dirname(path)
    let current: Awaited<ReturnType<typeof lstat>> | undefined
    try {
        current = await lstat(path)
    } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT")
            throw new AccountError("storage-write")
    }
    if (current && (current.isSymbolicLink() || !current.isFile()))
        throw new AccountError("storage-write")
    try {
        const dirInfo = await lstat(directory)
        if (
            !dirInfo.isDirectory() ||
            (dirInfo.mode & 0o222) === 0 ||
            (dirInfo.mode & 0o111) === 0
        )
            throw new AccountError("storage-write")
        await access(directory, constants.W_OK | constants.X_OK)
        if (current) {
            if ((Number(current.mode) & 0o222) === 0)
                throw new AccountError("storage-write")
            await access(path, constants.W_OK)
        }
    } catch (error) {
        if (error instanceof AccountError) throw error
        throw new AccountError("storage-write")
    }
}

const parseWhoamiAccounts = (stdout: string): AccountChoice[] => {
    let result: unknown
    try {
        result = JSON.parse(stdout)
    } catch {
        throw new RemoteError("unavailable")
    }
    if (!result || typeof result !== "object")
        throw new RemoteError("unavailable")
    const response = result as {
        loggedIn?: unknown
        accounts?: unknown
    }
    if (response.loggedIn === false) throw new RemoteError("auth")
    if (response.loggedIn !== true || !Array.isArray(response.accounts))
        throw new RemoteError("unavailable")
    const accounts: AccountChoice[] = []
    for (const candidate of response.accounts) {
        if (
            !candidate ||
            typeof candidate !== "object" ||
            !validAccountId((candidate as { id?: unknown }).id) ||
            typeof (candidate as { name?: unknown }).name !== "string"
        ) {
            throw new RemoteError("unavailable")
        }
        accounts.push({
            id: (candidate as { id: string }).id,
            name: (candidate as { name: string }).name,
        })
    }
    if (accounts.length === 0) throw new RemoteError("unavailable")
    return accounts
}

export const createSurveyAccountService = (
    options: SurveyAccountServiceOptions = {},
): SurveyAccountService => {
    const root = resolve(options.root ?? defaultRoot)
    const env = { ...(options.env ?? process.env) }
    const run = options.run ?? runLocal
    const read = options.readEnvLine ?? readEnvLine
    const checkWritable = options.checkEnvLineWritable ?? checkEnvLineWritable
    const write = options.writeEnvLine ?? writeEnvLine
    const promptAvailable = options.canPrompt ?? canPrompt
    const choose = options.chooseAccount ?? chooseAccount
    const writeStderr =
        options.writeStderr ?? ((text: string) => process.stderr.write(text))

    return {
        async resolveAccount(resolveOptions = {}): Promise<ResolvedAccount> {
            const envId = env.CLOUDFLARE_ACCOUNT_ID
            if (envId !== undefined && envId !== "") {
                if (!validAccountId(envId))
                    throw new AccountError("invalid-account")
                return { id: envId, source: "env" }
            }

            let fileId: string | undefined
            try {
                fileId = await read(accountEnvLineRule, root)
            } catch (error) {
                if (error instanceof EnvLineError && error.kind === "invalid")
                    throw new AccountError("invalid-account")
                if (error instanceof EnvLineError)
                    throw new AccountError(
                        error.kind === "storage-write"
                            ? "storage-write"
                            : "storage-read",
                    )
                throw new AccountError("storage-read")
            }
            if (fileId !== undefined && fileId !== "") {
                if (!validAccountId(fileId))
                    throw new AccountError("invalid-account")
                return { id: fileId, source: "file" }
            }

            const commandEnv = { ...env }
            delete commandEnv.SURVEY_DEPLOY_TOKEN
            let commandResult
            try {
                commandResult = run(
                    "npx",
                    ["wrangler", "whoami", "--json"],
                    undefined,
                    { env: commandEnv },
                )
            } catch {
                throw new RemoteError("unavailable")
            }
            if (commandResult.status !== 0) throw new RemoteError("unavailable")
            const accounts = parseWhoamiAccounts(commandResult.stdout)
            if (accounts.length === 1)
                return { id: accounts[0].id, source: "single" }
            if (!promptAvailable()) throw new AccountError("non-interactive")
            const id = await choose(accounts)
            if (id === undefined) throw new AccountError("cancelled")
            if (!validAccountId(id)) throw new AccountError("invalid-account")
            if (resolveOptions.checkWritable !== false)
                await checkWritable(root)
            return { id, source: "prompt" }
        },
        async persistAccount(account: ResolvedAccount): Promise<void> {
            if (account.source !== "prompt") return
            try {
                await write(accountEnvLineRule, account.id, {
                    mode: "upsert",
                    root,
                })
            } catch {
                throw new AccountError("storage-write")
            }
            writeStderr(
                "Cloudflare アカウント ID を .dev.vars に記録しました。\n",
            )
        },
    }
}

const targetLines = (content: Buffer, rule: EnvLineRule): Line[] =>
    linesOf(content).filter(line => {
        return new RegExp(`^\\s*${rule.key}\\s*=`).test(
            line.body.toString("utf8"),
        )
    })

const updatedContent = (
    content: Buffer,
    rule: EnvLineRule,
    value: string,
    mode: EnvLineWriteMode,
): { content: Buffer; present: boolean } => {
    extractEnvLine(content, rule)
    const lines = targetLines(content, rule)
    if (mode === "append-if-absent" && lines.length > 0)
        return { content, present: true }
    const assignment = Buffer.from(`${rule.key}='${value}'`)
    if (lines.length === 1) {
        const line = lines[0]
        return {
            content: Buffer.concat([
                content.subarray(0, line.start),
                assignment,
                line.terminator,
                content.subarray(line.end),
            ]),
            present: false,
        }
    }
    if (content.length === 0)
        return {
            content: Buffer.concat([assignment, Buffer.from("\n")]),
            present: false,
        }
    const eol = content.includes(Buffer.from("\r\n"))
        ? Buffer.from("\r\n")
        : Buffer.from("\n")
    const separator = content.at(-1) === 0x0a ? Buffer.alloc(0) : eol
    return {
        content: Buffer.concat([content, separator, assignment, eol]),
        present: false,
    }
}

export const writeEnvLine = async (
    rule: EnvLineRule,
    value: string,
    options: { mode: EnvLineWriteMode; root?: string },
): Promise<EnvLineWriteResult> => {
    const root = options.root ?? defaultRoot
    const mode = options.mode
    try {
        if (!rule.validate(value)) throw new EnvLineError("invalid")
    } catch {
        throw new EnvLineError("invalid")
    }
    const path = filePath(root)
    let expected = snapshots.has(path) ? snapshots.get(path) : undefined
    if (!snapshots.has(path)) {
        try {
            expected = await readSnapshot(path)
        } catch {
            throw new EnvLineError("storage-write")
        }
    }
    let tempPath: string | undefined
    let tempHandle
    try {
        let current: FileSnapshot | undefined
        try {
            current = await readSnapshot(path)
        } catch {
            throw new EnvLineError("storage-write")
        }
        if (!sameSnapshot(expected, current))
            throw new EnvLineError("storage-write")
        const oldContent = current?.content ?? Buffer.alloc(0)
        const update = updatedContent(oldContent, rule, value, mode)
        if (update.present) return "present"
        await assertWritable(path, current)
        const tempName = `.dev.vars.${randomUUID()}.tmp`
        tempPath = join(dirname(path), tempName)
        tempHandle = await open(tempPath, "wx", 0o600)
        await tempHandle.chmod(0o600)
        await tempHandle.writeFile(update.content)

        let latest: FileSnapshot | undefined
        try {
            latest = await readSnapshot(path)
        } catch {
            throw new EnvLineError("storage-write")
        }
        if (!sameSnapshot(expected, latest))
            throw new EnvLineError("storage-write")
        if (latest) {
            await assertSameTarget(path, latest)
            // rename はリンク先でなくエントリを置換する。確認直後の競合窓は残り、CLI 操作の直列実行を前提とする。
            await rename(tempPath, path)
            tempPath = undefined
        } else await link(tempPath, path)
        if (latest) {
            try {
                const tempInfo = await tempHandle.stat()
                if (tempInfo.uid !== latest.uid || tempInfo.gid !== latest.gid)
                    await tempHandle.chown(latest.uid, latest.gid)
            } catch {
                // 所有者の復元は権限不足などで失敗しても書き込みを続ける。
            }
            try {
                await tempHandle.chmod(latest.mode & 0o7777)
            } catch {
                throw new EnvLineError("storage-write")
            }
        }
        if (!latest) {
            await rm(tempPath!, { force: true })
            tempPath = undefined
        }
        let committedInfo
        let pathInfo
        try {
            committedInfo = await tempHandle.stat()
            pathInfo = await lstat(path)
            if (
                !committedInfo.isFile() ||
                !pathInfo.isFile() ||
                pathInfo.isSymbolicLink() ||
                committedInfo.dev !== pathInfo.dev ||
                committedInfo.ino !== pathInfo.ino ||
                committedInfo.size !== pathInfo.size
            )
                throw new EnvLineError("storage-write")
        } catch (error) {
            if (error instanceof EnvLineError) throw error
            throw new EnvLineError("storage-write")
        }
        const saved: FileSnapshot = {
            content: update.content,
            dev: committedInfo.dev,
            ino: committedInfo.ino,
            mode: committedInfo.mode,
            uid: committedInfo.uid,
            gid: committedInfo.gid,
            size: committedInfo.size,
            mtimeMs: committedInfo.mtimeMs,
            ctimeMs: committedInfo.ctimeMs,
        }
        await tempHandle.close()
        tempHandle = undefined
        snapshots.set(path, saved)
        return "written"
    } catch (error) {
        if (error instanceof EnvLineError) throw error
        throw new EnvLineError("storage-write")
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
