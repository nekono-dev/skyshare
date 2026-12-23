/** Verifies calls to Chronosky through the user's PDS. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { callChronosky } from "@/lib/chronosky/client"

const agentReplying = (reply: () => Response | Promise<Response>) => {
    const fetchHandler = vi.fn(async (_url: string, _init: RequestInit) =>
        reply(),
    )
    return { fetchHandler }
}

describe("callChronosky", () => {
    beforeEach(() => {
        vi.spyOn(console, "warn").mockImplementation(() => {})
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it("sends the request to the PDS with the proxy header", async () => {
        const agent = agentReplying(() => Response.json({ posts: [] }))
        const result = await callChronosky(agent, "schedule.listPosts", {
            query: { limit: "5" },
        })
        expect(result).toEqual({ ok: true, value: { posts: [] } })
        const [url, init] = agent.fetchHandler.mock.calls[0]!
        expect(url).toBe("/xrpc/app.chronosky.schedule.listPosts?limit=5")
        expect(new Headers(init.headers).get("atproto-proxy")).toBe(
            "did:web:api.chronosky.app#scheduler_api",
        )
    })

    it("sends an object as JSON and a blob as bytes with its type", async () => {
        const agent = agentReplying(() => Response.json({}))
        await callChronosky(agent, "schedule.deletePost", {
            method: "POST",
            body: { id: "a" },
        })
        await callChronosky(agent, "media.uploadBlob", {
            method: "POST",
            body: new Blob([new Uint8Array([1, 2])], { type: "image/png" }),
        })
        const [json, blob] = agent.fetchHandler.mock.calls.map(c => c[1])
        expect(json!.body).toBe('{"id":"a"}')
        expect(new Headers(blob!.headers).get("content-type")).toBe("image/png")
        expect(new Uint8Array(blob!.body as ArrayBuffer)).toEqual(
            new Uint8Array([1, 2]),
        )
    })

    it("returns the error code of a rejected call", async () => {
        const agent = agentReplying(() =>
            Response.json({ error: "USER_NOT_REGISTERED" }, { status: 403 }),
        )
        expect(await callChronosky(agent, "plan.getUsage")).toEqual({
            ok: false,
            status: 403,
            error: "USER_NOT_REGISTERED",
        })
    })

    it("does not throw when the reply is not JSON or never arrives", async () => {
        const html = agentReplying(
            () => new Response("<html>", { status: 502 }),
        )
        expect(await callChronosky(html, "plan.getUsage")).toEqual({
            ok: false,
            status: 502,
            error: "Unknown",
        })
        const down = agentReplying(() => Promise.reject(new TypeError("down")))
        expect(await callChronosky(down, "plan.getUsage")).toEqual({
            ok: false,
            status: 0,
            error: "Unreachable",
        })
    })
})
