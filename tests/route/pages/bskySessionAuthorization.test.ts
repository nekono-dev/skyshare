/** Verifies which account and purpose the OAuth start request uses. */
import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({
    session: undefined as unknown,
    start: vi.fn(async (_input: Record<string, unknown>) => ({
        ok: true,
        url: "https://bsky.social/oauth/authorize",
        pending: {},
    })),
}))
vi.mock("@/lib/session/oauthLogin", () => ({
    pendingCookie: () => "pending=1",
    startOAuthLogin: state.start,
}))
vi.mock("@/lib/session/cookies", () => ({
    parseSessionFromRequest: () => state.session,
}))

import { POST } from "@/pages/v2/bsky/session/authorization"

const call = (body: unknown) =>
    POST({
        request: new Request(
            "https://skyshare.test/v2/bsky/session/authorization/",
            { method: "POST", body: JSON.stringify(body) },
        ),
        locals: {},
    } as never)

describe("POST /v2/bsky/session/authorization with chronosky", () => {
    beforeEach(() => {
        state.session = undefined
        state.start.mockClear()
    })

    it("asks for the permission for the logged-in account and returns to the page", async () => {
        state.session = { kind: "oauth", did: "did:plc:fixture" }
        const res = await call({ chronosky: true, returnTo: "/settings/" })
        expect(res.status).toBe(200)
        expect(state.start.mock.calls[0]![0]).toMatchObject({
            chronoskyDid: "did:plc:fixture",
        })
        expect(res.headers.getSetCookie().join()).toContain(
            encodeURIComponent("chronosky:/settings/"),
        )
    })

    it("does not start without a login, or with an app password login", async () => {
        expect((await call({ chronosky: true })).status).toBe(401)
        state.session = { kind: "password" }
        expect((await call({ chronosky: true })).status).toBe(400)
        expect(state.start).not.toHaveBeenCalled()
    })

    it("keeps an ordinary login free of the permission even when logged in", async () => {
        state.session = { kind: "oauth", did: "did:plc:fixture" }
        const res = await call({})
        expect(res.status).toBe(200)
        expect(state.start.mock.calls[0]![0].chronoskyDid).toBeUndefined()
        expect(res.headers.getSetCookie().join()).toContain("session%3A")
    })
})
