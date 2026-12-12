/**
 * Tests that .dev.vars credentials fill missing environment variables without overriding the shell.
 *
 * - Shell values win; empty shell values are filled from the file.
 * - Only the requested names are copied, and the input environment is not mutated.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { spawnSync } from "node:child_process"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { readDevVarsFile, withDevVars } from "../../../scripts/lib/dev-vars.mjs"

let dir: string
beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), "dev-vars-"))
})
afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
})

describe("readDevVarsFile", () => {
    it("returns an empty object when the file is missing", () => {
        expect(readDevVarsFile(path.join(dir, ".dev.vars"))).toEqual({})
    })

    it("parses KEY=value lines and ignores comments", () => {
        const file = path.join(dir, ".dev.vars")
        writeFileSync(file, "#A=old\nB='x'\n")
        expect(readDevVarsFile(file)).toEqual({ B: "x" })
    })
})

describe("withDevVars", () => {
    it("keeps shell values and fills only missing or empty names", () => {
        const env = { A: "shell", B: "" }
        const result = withDevVars(
            env,
            { A: "file", B: "file", C: "file", D: "file" },
            ["A", "B", "C"],
        )
        expect(result).toEqual({ A: "shell", B: "file", C: "file" })
        expect(env).toEqual({ A: "shell", B: "" })
    })

    it("does not copy names that were not requested", () => {
        expect(withDevVars({}, { SECRET: "file" }, [])).toEqual({})
    })

    it("does not add a name whose file value is empty", () => {
        expect(withDevVars({}, { A: "" }, ["A"])).toEqual({})
    })
})

describe("with-dev-vars.mjs", () => {
    const script = path.resolve("scripts/dev/with-dev-vars.mjs")
    const probe =
        "process.stdout.write(process.env.CLOUDFLARE_API_TOKEN ?? 'none')"

    it("passes the command's exit code through", () => {
        const result = spawnSync(
            process.execPath,
            [script, process.execPath, "-e", "process.exit(7)"],
            { encoding: "utf8" },
        )
        expect(result.status).toBe(7)
    })

    it("keeps the shell value of a credential", () => {
        const result = spawnSync(
            process.execPath,
            [script, process.execPath, "-e", probe],
            {
                encoding: "utf8",
                env: { ...process.env, CLOUDFLARE_API_TOKEN: "from-shell" },
            },
        )
        expect(result.stdout).toBe("from-shell")
    })

    it("fails with usage when no command is given", () => {
        const result = spawnSync(process.execPath, [script], {
            encoding: "utf8",
        })
        expect(result.status).toBe(2)
    })
})
