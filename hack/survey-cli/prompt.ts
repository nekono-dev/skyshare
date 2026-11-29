/**
 * survey CLI の対話選択を端末入出力へつなぐ。
 */
import { createInterface } from "node:readline/promises"

export type AccountChoice = { id: string; name: string }
export type PromptDependencies = {
    stdinIsTTY: () => boolean
    stdoutIsTTY: () => boolean
    writeStderr: (text: string) => void
    readChoice: () => Promise<string | undefined>
}

export const createDefaultDependencies = (
    input: NodeJS.ReadStream = process.stdin,
    output: NodeJS.WriteStream = process.stderr,
    stdout: NodeJS.WriteStream = process.stdout,
): PromptDependencies => ({
    stdinIsTTY: () => input.isTTY === true,
    stdoutIsTTY: () => stdout.isTTY === true,
    writeStderr: text => output.write(text),
    readChoice: () => {
        const originalInputListeners = new Map(
            input.eventNames().map(event => [event, input.listeners(event)]),
        )
        const terminal = createInterface({
            input,
            output,
            terminal: true,
        })
        const controller = new AbortController()
        return new Promise(resolve => {
            let settled = false
            const finish = (value: string | undefined) => {
                if (settled) return
                settled = true
                terminal.removeListener("SIGINT", onInterrupt)
                terminal.removeListener("close", onClose)
                terminal.removeListener("error", onError)
                input.removeListener("error", onError)
                controller.abort()
                terminal.close()
                for (const event of input.eventNames()) {
                    const original = originalInputListeners.get(event) ?? []
                    for (const listener of input.listeners(event)) {
                        if (!original.includes(listener))
                            input.removeListener(event, listener)
                    }
                }
                input.pause()
                input.unref?.()
                resolve(value)
            }
            const onInterrupt = () => finish(undefined)
            const onClose = () => finish(undefined)
            const onError = () => finish(undefined)
            terminal.once("SIGINT", onInterrupt)
            terminal.once("close", onClose)
            terminal.once("error", onError)
            input.once("error", onError)
            void terminal.question("", { signal: controller.signal }).then(
                line => finish(line),
                () => finish(undefined),
            )
        })
    },
})

const defaultDependencies = createDefaultDependencies()

const dependenciesWithDefaults = (
    dependencies?: PromptDependencies,
): PromptDependencies => dependencies ?? defaultDependencies

export const canPrompt = (dependencies?: PromptDependencies): boolean => {
    const io = dependenciesWithDefaults(dependencies)
    return io.stdinIsTTY() && io.stdoutIsTTY()
}

const sanitizeName = (name: string): string =>
    name.replace(/[\u0000-\u001f\u007f-\u009f]/g, "")

export const chooseAccount = async (
    accounts: readonly AccountChoice[],
    dependencies?: PromptDependencies,
): Promise<string | undefined> => {
    const io = dependenciesWithDefaults(dependencies)
    if (!canPrompt(io)) return undefined

    for (const [index, account] of accounts.entries()) {
        io.writeStderr(
            `${index + 1}. ${sanitizeName(account.name)} (${account.id})\n`,
        )
    }
    io.writeStderr("Cloudflare アカウントを選択してください（番号）: ")

    let line: string | undefined
    try {
        line = await io.readChoice()
    } catch {
        return undefined
    }
    if (line === undefined) return undefined
    const value = line.trim()
    if (!/^\d+$/.test(value)) return undefined
    const selection = Number(value)
    if (
        !Number.isSafeInteger(selection) ||
        selection < 1 ||
        selection > accounts.length
    )
        return undefined
    return accounts[selection - 1]?.id
}
