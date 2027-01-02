/**
 * bluefeed のフィードの一覧と、投稿を加える API を、偽の bluefeed との間で確認する。
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TEST_DID, TEST_HANDLE } from "../../fixtures/identities"
import { createFakeBluefeed, replyBluefeed } from "../../support/fakeBluefeed"
import { GET } from "@/pages/v2/bluefeed/feeds"
import { POST } from "@/pages/v2/bluefeed/posts"

const ADD = "app.bluefeed.feed.addPosts"
const postUri = `at://${TEST_DID}/app.bsky.feed.post/3kpost`

let fake: ReturnType<typeof createFakeBluefeed>
let proof: () => Promise<{ data: { token: string } }>
/** bluefeed へ送った要求 */
let sent: Request[]

const getServiceAuth = vi.fn(
    async ({ aud, lxm }: { aud: string; lxm: string }) =>
        (await proof?.()) ?? { data: { token: `proof ${aud} ${lxm}` } },
)
const locals = {
    session: { did: TEST_DID, handle: TEST_HANDLE },
    agent: { com: { atproto: { server: { getServiceAuth } } } },
}
const list = (signedIn = true) =>
    GET({ locals: signedIn ? locals : {} } as never)
const add = (body: unknown, signedIn = true) =>
    POST({
        request: new Request("https://skyshare.test/v2/bluefeed/posts", {
            method: "POST",
            body: JSON.stringify(body),
        }),
        locals: signedIn ? locals : {},
    } as never)

beforeEach(() => {
    fake = createFakeBluefeed()
    proof = undefined as never
    sent = []
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
        const request = new Request(url, init)
        sent.push(request.clone())
        const { status, body } = replyBluefeed(
            fake,
            new URL(url).pathname.slice("/xrpc/".length),
            request.headers.get("authorization") ?? "",
            await request.text(),
            uri => uri === postUri,
        )
        return Response.json(body, { status })
    })
})
afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    getServiceAuth.mockClear()
})

describe("GET /v2/bluefeed/feeds", () => {
    it("returns only the identifier and name of each feed, without caching", async () => {
        const res = await list()
        expect(res.headers.get("cache-control")).toBe("no-store")
        const body = (await res.json()) as { feeds: unknown[] }
        expect(body).toMatchObject({ state: "ready" })
        expect(body.feeds[0]).toEqual({ rkey: "feed0", name: "風景の絵" })
    })

    it("requires a session", async () => {
        expect((await list(false)).status).toBe(401)
        expect(sent).toHaveLength(0)
    })

    it.each([
        [{ status: 403, error: "ScopeMissingError" }, "permissionRequired"],
        [{ status: 500, error: "InternalServerError" }, "unavailable"],
    ])("reports %j from the PDS as %s", async (error, state) => {
        proof = () => Promise.reject(error)
        expect(await (await list()).json()).toEqual({
            state,
            code: error.error,
        })
        expect(sent).toHaveLength(0)
    })

    it("reports an unreachable service", async () => {
        vi.stubGlobal("fetch", () => Promise.reject(new Error("down")))
        expect(await (await list()).json()).toEqual({
            state: "unavailable",
            code: "Unreachable",
        })
    })
})

describe("POST /v2/bluefeed/posts", () => {
    it("adds the post with a proof made for this call only", async () => {
        const res = await add({ rkey: "feed1", postUri })
        expect(await res.json()).toEqual({ result: "added" })
        expect(fake.feeds[1]!.posts).toEqual([postUri])
        expect(getServiceAuth).toHaveBeenCalledWith({
            aud: "did:web:www.bluefeed.app",
            lxm: ADD,
        })
        expect(new URL(sent[0]!.url).pathname).toBe(`/xrpc/${ADD}`)

        // すでに入っている投稿も、加えたものとして扱う
        const again = await add({ rkey: "feed1", postUri })
        expect(await again.json()).toEqual({ result: "added" })
        expect(getServiceAuth).toHaveBeenCalledTimes(2)
    })

    it.each([
        ["missing", postUri, "feedNotFound", "FeedNotFound"],
        ["feed1", `${postUri}x`, "postNotFound", "PostsNotFound"],
    ])("reports the reason for %s and %s", async (rkey, uri, result, code) => {
        const res = await add({ rkey, postUri: uri })
        expect(await res.json()).toEqual({ result, code })
    })

    it.each([
        [{ rkey: "feed1", postUri: "at://did:plc:other/app.bsky.feed.post/3" }],
        [{ rkey: "", postUri }],
        ["text"],
    ])("rejects %j without calling bluefeed", async body => {
        expect((await add(body)).status).toBe(400)
        expect(sent).toHaveLength(0)
    })

    it("requires a session", async () => {
        expect((await add({ rkey: "feed1", postUri }, false)).status).toBe(401)
    })
})
