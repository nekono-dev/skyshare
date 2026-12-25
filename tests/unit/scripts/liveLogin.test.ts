/**
 * Tests which servers may receive the test account credentials and how the login result is checked.
 */
import { describe, expect, it, vi } from "vitest"
import {
    loginWithLiveAccount,
    resolveLoginTarget,
} from "../../../scripts/lib/live-login.mjs"

const SITE = "skyshare.example"

describe("resolveLoginTarget", () => {
    it.each(["https://localhost:4321/", "http://127.0.0.1:8787"])(
        "allows the local server %s",
        url => {
            expect(resolveLoginTarget(url, undefined)).toEqual({
                origin: new URL(url).origin,
                loopback: true,
            })
        },
    )

    it.each([
        "https://develop.skyshare.example",
        "https://guest-intro.develop.skyshare.example",
    ])("allows the develop environment %s", url => {
        expect(resolveLoginTarget(url, SITE)).toEqual({
            origin: url,
            loopback: false,
        })
    })

    it.each([
        ["production", "https://skyshare.example"],
        ["unencrypted develop", "http://develop.skyshare.example"],
        ["lookalike suffix", "https://evildevelop.skyshare.example"],
        ["lookalike prefix", "https://develop.skyshare.example.evil.test"],
        ["localhost lookalike", "https://localhost.evil.test"],
        ["user info", "https://localhost@evil.test"],
        ["other scheme", "ftp://localhost"],
        ["not a URL", "localhost"],
    ])("rejects %s", (_name, url) => {
        expect(() => resolveLoginTarget(url, SITE)).toThrow()
    })

    it("rejects remote servers when siteHost is unknown", () => {
        expect(() =>
            resolveLoginTarget("https://develop.undefined", undefined),
        ).toThrow()
    })
})

describe("loginWithLiveAccount", () => {
    const live = {
        identifier: "test.example",
        service: "https://pds.example",
        appPassword: "SECRET-VALUE",
    }
    const contextOf = (loginStatus: number, activeHandle: string) => ({
        post: vi.fn(async () => ({ status: () => loginStatus })),
        get: vi.fn(async () => ({
            status: () => 200,
            json: async () => ({
                accounts: [{ handle: activeHandle, isActive: true }],
            }),
        })),
        storageState: vi.fn(async () => ({ cookies: [], origins: [] })),
    })

    it("returns the browser state after logging in without following redirects", async () => {
        const context = contextOf(200, "test.example")
        await expect(loginWithLiveAccount(context, live)).resolves.toEqual({
            cookies: [],
            origins: [],
        })
        expect(context.post).toHaveBeenCalledWith(
            "/v2/bsky/session/",
            expect.objectContaining({ maxRedirects: 0 }),
        )
    })

    it("reports the status without the password when login fails", async () => {
        const error = await loginWithLiveAccount(
            contextOf(401, "test.example"),
            live,
        ).catch((e: Error) => e)
        expect((error as Error).message).toContain("401")
        expect((error as Error).message).not.toContain("SECRET-VALUE")
    })

    it("fails when another account is active", async () => {
        await expect(
            loginWithLiveAccount(contextOf(200, "other.example"), live),
        ).rejects.toThrow()
    })
})
