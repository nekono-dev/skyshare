/** 予約に添付した画像の API（旧方式と Chronosky）の応答を確認する。 */
import { env } from "cloudflare:test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TEST_DID, TEST_HANDLE } from "../../fixtures/identities"
import { FAKE_IMAGE_CID } from "../../support/fakeChronosky"
import {
    insertSchedule,
    NOW,
    putImages,
    resetScheduleTables,
    seedRunningSchedule,
} from "../schedule/support"
import { GET as GET_IMAGE } from "@/pages/v2/schedules/[id]/images/[index]"
import { GET as GET_CHRONOSKY_IMAGE } from "@/pages/v2/schedules/images"

/** 予約の行を 1 件入れる（待機中）。画像のキーは引数で与える */
const seedPending = (id: string, imageKeys: string[] = []) =>
    insertSchedule(env.DB, {
        id,
        did: TEST_DID,
        runAt: NOW + 3600,
        payload: JSON.stringify({ posts: [{ text: id }] }),
        imageKeys,
        now: NOW,
    })

/** 予約の行の状態を失敗に変える（検査用の直接更新） */
const markFailed = (id: string) =>
    env.DB.prepare("UPDATE scheduled_posts SET status = 'failed' WHERE id = ?")
        .bind(id)
        .run()

/** 画像の番号 0 と 1 の内容（MIME も違えて、番号どおりに返ることを確かめる） */
const IMAGE_0 = new Uint8Array([1, 2, 3, 4]).buffer as ArrayBuffer
const IMAGE_1 = new Uint8Array([9, 8, 7]).buffer as ArrayBuffer

/** 画像を R2 に保管し、保管したキーの配列を返す */
const seedImages = (id: string) =>
    putImages(TEST_DID, id, [
        { bytes: IMAGE_0, mime: "image/png" },
        { bytes: IMAGE_1, mime: "image/jpeg" },
    ])

/** GET /v2/schedules/{id}/images/{index} を呼ぶ */
const getImage = (
    id: string,
    index: string,
    opts: { session?: boolean } = {},
) => {
    const locals =
        opts.session === false
            ? {}
            : { session: { did: TEST_DID, handle: TEST_HANDLE } }
    return GET_IMAGE({ params: { id, index }, locals } as never)
}

describe("GET /v2/schedules/{id}/images/{index}", () => {
    beforeEach(async () => {
        await resetScheduleTables()
        vi.spyOn(console, "error").mockImplementation(() => {})
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    it("returns 404 when the index is out of range", async () => {
        const keys = await seedImages("00000000-0000-4000-8000-000000000001")
        await seedPending("00000000-0000-4000-8000-000000000001", keys)
        const res = await getImage("00000000-0000-4000-8000-000000000001", "2")
        expect(res.status).toBe(404)
        expect(await res.json()).toEqual({ error: "Not Found" })
        expect(res.headers.get("cache-control")).toBe("no-store")
    })

    it("returns 409 ScheduleRunning for a running schedule", async () => {
        await seedRunningSchedule({
            id: "00000000-0000-4000-8000-000000000002",
            payload: { posts: [{ text: "実行中" }] },
        })
        const res = await getImage("00000000-0000-4000-8000-000000000002", "0")
        expect(res.status).toBe(409)
        expect(await res.json()).toEqual({ error: "ScheduleRunning" })
        expect(res.headers.get("cache-control")).toBe("no-store")
    })

    it("returns 200 with the stored bytes, content-type and no-store for a pending schedule", async () => {
        const keys = await seedImages("00000000-0000-4000-8000-000000000003")
        await seedPending("00000000-0000-4000-8000-000000000003", keys)
        const res = await getImage("00000000-0000-4000-8000-000000000003", "1")
        expect(res.status).toBe(200)
        expect(res.headers.get("content-type")).toBe("image/jpeg")
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(new Uint8Array(await res.arrayBuffer())).toEqual(
            new Uint8Array(IMAGE_1),
        )
    })

    it("returns 200 with the image of index 0 for a failed schedule", async () => {
        const keys = await seedImages("00000000-0000-4000-8000-000000000004")
        await seedPending("00000000-0000-4000-8000-000000000004", keys)
        await markFailed("00000000-0000-4000-8000-000000000004")
        const res = await getImage("00000000-0000-4000-8000-000000000004", "0")
        expect(res.status).toBe(200)
        expect(res.headers.get("content-type")).toBe("image/png")
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(new Uint8Array(await res.arrayBuffer())).toEqual(
            new Uint8Array(IMAGE_0),
        )
    })

    it("returns 401 when there is no session", async () => {
        const keys = await seedImages("00000000-0000-4000-8000-000000000005")
        await seedPending("00000000-0000-4000-8000-000000000005", keys)
        const res = await getImage(
            "00000000-0000-4000-8000-000000000005",
            "0",
            { session: false },
        )
        expect(res.status).toBe(401)
        expect(await res.json()).toEqual({ error: "Unauthorized" })
    })
})

describe("GET /v2/schedules/images", () => {
    const OWN = `https://cdn.chronosky.app/usercontent/${TEST_DID}/post_1/${FAKE_IMAGE_CID}`
    const get = (image: string, opts: { session?: boolean } = {}) =>
        GET_CHRONOSKY_IMAGE({
            url: new URL(
                `https://skyshare.test/v2/schedules/images/?${new URLSearchParams({ url: image })}`,
            ),
            locals:
                opts.session === false
                    ? {}
                    : { session: { did: TEST_DID, handle: TEST_HANDLE } },
        } as never)

    afterEach(() => {
        vi.restoreAllMocks()
        vi.unstubAllGlobals()
    })

    it("returns the caller's own image from the Chronosky CDN", async () => {
        const fetchMock = vi.fn(
            async (_url: string) =>
                new Response(IMAGE_0, {
                    headers: { "content-type": "image/png" },
                }),
        )
        vi.stubGlobal("fetch", fetchMock)
        const res = await get(OWN)
        expect(res.status).toBe(200)
        expect(res.headers.get("content-type")).toBe("image/png")
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(res.headers.get("x-content-type-options")).toBe("nosniff")
        expect(new Uint8Array(await res.arrayBuffer())).toEqual(
            new Uint8Array(IMAGE_0),
        )
        expect(fetchMock.mock.calls.map(call => call[0])).toEqual([OWN])
    })

    it.each([
        ["404 when the image is gone", 404, "text/plain", 404],
        ["503 when the CDN fails", 500, "text/plain", 503],
        ["503 for content that is not an image", 200, "text/html", 503],
    ])("returns %s", async (_label, status, type, expected) => {
        vi.stubGlobal(
            "fetch",
            async () =>
                new Response("x", {
                    status,
                    headers: { "content-type": type },
                }),
        )
        expect((await get(OWN)).status).toBe(expected)
    })

    it("returns 503 when the CDN cannot be reached", async () => {
        vi.stubGlobal("fetch", async () => {
            throw new Error("network down")
        })
        expect((await get(OWN)).status).toBe(503)
    })

    it.each([
        ["another site", `https://example.test/${TEST_DID}/a`],
        [
            "another account",
            "https://cdn.chronosky.app/usercontent/did:plc:other/post_1/a",
        ],
        [
            "a path that leaves the account's folder",
            `https://cdn.chronosky.app/usercontent/${TEST_DID}/../did:plc:other/a`,
        ],
        ["a value that is not a URL", "usercontent/a"],
    ])("rejects %s, without sending a request", async (_label, image) => {
        const fetchMock = vi.fn()
        vi.stubGlobal("fetch", fetchMock)
        expect((await get(image)).status).toBe(400)
        expect(fetchMock).not.toHaveBeenCalled()
    })

    it("returns 401 when there is no session", async () => {
        expect((await get(OWN, { session: false })).status).toBe(401)
    })
})
