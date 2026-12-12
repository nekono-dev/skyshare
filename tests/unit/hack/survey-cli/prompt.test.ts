/**
 * survey CLI の端末判定とアカウント選択を検証する。
 */
import { describe, expect, it, vi } from "vitest"
import { PassThrough } from "node:stream"

import {
    canPrompt,
    chooseAccount,
    createDefaultDependencies,
    type PromptDependencies,
} from "../../../../hack/survey-cli/prompt"

const dependencies = (
    stdin: boolean,
    stdout: boolean,
    writeStderr: (text: string) => void = vi.fn(),
    readChoice: () => Promise<string | undefined> = vi.fn(async () => "1"),
): PromptDependencies => ({
    stdinIsTTY: () => stdin,
    stdoutIsTTY: () => stdout,
    writeStderr,
    readChoice,
})

describe("canPrompt", () => {
    it.each([
        [false, false, false],
        [false, true, false],
        [true, false, false],
        [true, true, true],
    ])("stdin=%s stdout=%s", (stdin, stdout, expected) => {
        expect(canPrompt(dependencies(stdin, stdout))).toBe(expected)
    })
})

describe("chooseAccount", () => {
    it("候補と質問を stderr だけに出し、選択した ID を返す", async () => {
        const writeStderr = vi.fn()
        const readChoice = vi.fn(async () => "2")
        const io = dependencies(true, true, writeStderr, readChoice)

        await expect(
            chooseAccount(
                [
                    { id: "aaa", name: "first\naccount" },
                    { id: "bbb", name: "second\u0007account" },
                ],
                io,
            ),
        ).resolves.toBe("bbb")
        expect(writeStderr).toHaveBeenCalledWith("1. firstaccount (aaa)\n")
        expect(writeStderr).toHaveBeenCalledWith("2. secondaccount (bbb)\n")
        expect(writeStderr).toHaveBeenCalledWith(
            "Cloudflare アカウントを選択してください（番号）: ",
        )
        expect(readChoice).toHaveBeenCalledTimes(1)
    })

    it("非 TTY では表示も入力待ちもしない", async () => {
        const writeStderr = vi.fn()
        const readChoice = vi.fn(async () => "1")
        await expect(
            chooseAccount(
                [{ id: "aaa", name: "account" }],
                dependencies(false, true, writeStderr, readChoice),
            ),
        ).resolves.toBeUndefined()
        expect(writeStderr).not.toHaveBeenCalled()
        expect(readChoice).not.toHaveBeenCalled()
    })

    it.each([
        ["Ctrl-C", undefined],
        ["EOF", undefined],
        ["empty", ""],
        ["text", "abc"],
        ["zero", "0"],
        ["out of range", "3"],
    ])("%s は再質問せず中止する", async (_label, line) => {
        const readChoice = vi.fn(async () => line)
        await expect(
            chooseAccount(
                [{ id: "aaa", name: "account" }],
                dependencies(true, true, vi.fn(), readChoice),
            ),
        ).resolves.toBeUndefined()
        expect(readChoice).toHaveBeenCalledTimes(1)
    })
})

describe("既定の端末入力", () => {
    const runWithInput = async (
        send: (input: PassThrough) => void,
    ): Promise<{
        result: Promise<string | undefined>
        input: PassThrough
        originalDataListeners: number
        unref: ReturnType<typeof vi.fn>
        stderrWrite: ReturnType<typeof vi.fn>
        hasRef: () => boolean
    }> => {
        const input = new PassThrough()
        let referenced = true
        const unref = vi.fn()
        Object.assign(input, {
            isTTY: true,
            hasRef: () => referenced,
            ref: vi.fn(),
            unref: () => {
                unref()
                referenced = false
            },
        })
        const originalDataListeners = input.listenerCount("data")
        const stderrWrite = vi.fn(() => true)
        const output = new PassThrough()
        Object.assign(output, { isTTY: true, write: stderrWrite })
        const stdout = { isTTY: true }
        const io = createDefaultDependencies(
            input as unknown as NodeJS.ReadStream,
            output as unknown as NodeJS.WriteStream,
            stdout as NodeJS.WriteStream,
        )
        const result = chooseAccount([{ id: "aaa", name: "account" }], io)
        await new Promise(resolve => setImmediate(resolve))
        send(input)
        return {
            result,
            input,
            originalDataListeners,
            unref,
            stderrWrite,
            hasRef: (input as unknown as { hasRef: () => boolean }).hasRef,
        }
    }

    it.each([
        ["valid line", (input: PassThrough) => input.write("1\n")],
        ["Ctrl-C", (input: PassThrough) => input.write("\u0003")],
        ["EOF", (input: PassThrough) => input.end()],
    ])("%s で入力リソースを解放する", async (_label, send) => {
        const state = await runWithInput(send)
        try {
            await expect(state.result).resolves.toBe(
                _label === "valid line" ? "aaa" : undefined,
            )
            expect(state.input.listenerCount("data")).toBe(
                state.originalDataListeners,
            )
            expect(state.input.readableFlowing).not.toBe(true)
            expect(state.hasRef()).toBe(false)
            expect(state.unref).toHaveBeenCalled()
        } finally {
            state.input.destroy()
        }
    })

    it("入力エラーを中止として扱い、例外を漏らさない", async () => {
        const state = await runWithInput(input =>
            input.emit("error", new Error("input failed")),
        )
        try {
            await expect(state.result).resolves.toBeUndefined()
            expect(state.input.listenerCount("data")).toBe(
                state.originalDataListeners,
            )
            expect(state.input.readableFlowing).not.toBe(true)
            expect(state.hasRef()).toBe(false)
            expect(state.unref).toHaveBeenCalled()
        } finally {
            state.input.destroy()
        }
    })
})
