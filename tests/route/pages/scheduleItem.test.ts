/**
 * 予約 1 件の取得・置き換え・取り消しの API を、Chronosky の予約と旧方式の予約について確認する。
 */
import { env } from "cloudflare:test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import type { R2Bucket } from "@/lib/platform/cfTypes"
import { TEST_DID, TEST_HANDLE } from "../../fixtures/identities"
import {
    createFakeChronosky,
    FAKE_IMAGE_CID,
    fakeChronoskyAgent,
    type FakeChronosky,
} from "../../support/fakeChronosky"
import {
    insertSchedule,
    NOW,
    putImages,
    resetScheduleTables,
    scheduleState,
    seedRunningSchedule,
} from "../schedule/support"
import { DELETE, GET, PUT } from "@/pages/v2/schedules/[id]"

const OTHER_DID = "did:plc:testfixturebob00000000000"
const LEGACY_ID = "00000000-0000-4000-8000-000000000001"
const POST_ID = "post_00000000-0000-4000-8000-000000000001"
const isoAfter = (hours: number) =>
    new Date(Date.now() + hours * 3600 * 1000).toISOString()

let fake: FakeChronosky

const context = (id: string, session = true) => ({
    params: { id },
    locals: session
        ? {
              session: { did: TEST_DID, handle: TEST_HANDLE },
              agent: fakeChronoskyAgent(fake),
          }
        : {},
})
const get = (id: string, session?: boolean) =>
    GET(context(id, session) as never)
const del = (id: string, session?: boolean) =>
    DELETE(context(id, session) as never)
const put = (
    id: string,
    opts: {
        runAt?: string
        text?: string
        cookie?: boolean
        session?: boolean
    } = {},
) => {
    const form = new FormData()
    form.append("runAt", opts.runAt ?? isoAfter(2))
    form.append("posts[0][text]", opts.text ?? "置き換えた本文")
    return PUT({
        ...context(id, opts.session),
        request: new Request(`https://skyshare.test/v2/schedules/${id}`, {
            method: "PUT",
            headers:
                opts.cookie === false ? {} : { cookie: "atp_session=fixture" },
            body: form,
        }),
    } as never)
}

const seedLegacy = (
    opts: { did?: string; payload?: unknown; imageKeys?: string[] } = {},
) =>
    insertSchedule(env.DB, {
        id: LEGACY_ID,
        did: opts.did ?? TEST_DID,
        runAt: NOW + 3600,
        payload: JSON.stringify(opts.payload ?? { posts: [{ text: "旧" }] }),
        imageKeys: opts.imageKeys ?? [],
        now: NOW,
    })
const addPost = (extra: Record<string, unknown> = {}) => {
    const post = {
        id: POST_ID,
        text: "元の本文",
        status: "PENDING",
        scheduledAt: isoAfter(1),
        threadPosition: 0,
        ...extra,
    }
    fake.posts.push(post)
    return post
}
const calledNames = () => fake.calls.map(call => call.name)

beforeEach(async () => {
    await resetScheduleTables()
    fake = createFakeChronosky()
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
    vi.restoreAllMocks()
})

describe("GET /v2/schedules/{id} (Chronosky)", () => {
    it("returns the content, including the following posts of the thread", async () => {
        const { scheduledAt } = addPost({
            children: [
                {
                    id: "post_child",
                    text: "2件目",
                    status: "PENDING",
                    scheduledAt: isoAfter(1),
                    threadPosition: 1,
                    embed: {
                        $type: "app.chronosky.schedule.listPosts#imageView",
                        images: [
                            {
                                cid: FAKE_IMAGE_CID,
                                alt: "猫",
                                thumb: "t",
                                fullsize:
                                    "https://cdn.chronosky.app/usercontent/x",
                            },
                        ],
                    },
                },
            ],
        })
        const res = await get(POST_ID)
        expect(res.status).toBe(200)
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(await res.json()).toMatchObject({
            id: POST_ID,
            source: "chronosky",
            status: "pending",
            runAt: scheduledAt,
            posts: [
                { text: "元の本文" },
                { text: "2件目", images: [0], imagesMeta: [{ alt: "猫" }] },
            ],
            imageUrls: [
                "/v2/schedules/images/?url=https%3A%2F%2Fcdn.chronosky.app%2Fusercontent%2Fx",
            ],
        })
    })

    it("returns a failed schedule, so that its content can be reused", async () => {
        addPost({ status: "FAILED" })
        expect(await (await get(POST_ID)).json()).toMatchObject({
            status: "failed",
        })
    })

    it.each<[string, Record<string, unknown>, string]>([
        ["is being posted", { status: "EXECUTING" }, "ScheduleRunning"],
        [
            "has content the form cannot hold",
            { embed: { $type: "app.bsky.embed.record" } },
            "ScheduleUnsupportedContent",
        ],
    ])("returns 409 when the schedule %s", async (_label, extra, error) => {
        addPost(extra)
        const res = await get(POST_ID)
        expect(res.status).toBe(409)
        expect(await res.json()).toEqual({ error })
    })

    it("returns 404 for an unknown schedule and 401 without a session", async () => {
        expect((await get(POST_ID)).status).toBe(404)
        expect((await get(POST_ID, false)).status).toBe(401)
    })
})

describe("PUT /v2/schedules/{id} (Chronosky)", () => {
    it("moves the original to the new time, then cancels and recreates it", async () => {
        addPost({ replyTo: { root: { uri: "r" }, parent: { uri: "p" } } })
        const runAt = isoAfter(3)
        const res = await put(POST_ID, { runAt })
        expect(res.status).toBe(200)
        const body = (await res.json()) as { id: string; runAt: string }
        expect(body.runAt).toBe(runAt)
        expect(body.id).not.toBe(POST_ID)
        expect(calledNames()).toEqual([
            "schedule.getPost",
            "plan.getUsage",
            "schedule.updatePost",
            "schedule.deletePost",
            "schedule.createPost",
        ])
        expect(fake.posts).toHaveLength(1)
        // 返信先はフォームに出ないため、元の予約から引き継ぐ
        expect(fake.posts[0]).toMatchObject({
            id: body.id,
            text: "置き換えた本文",
            replyTo: { root: { uri: "r" }, parent: { uri: "p" } },
        })
    })

    it("does not move the original when the time stays the same", async () => {
        const { scheduledAt } = addPost()
        expect((await put(POST_ID, { runAt: scheduledAt })).status).toBe(200)
        expect(calledNames()).not.toContain("schedule.updatePost")
    })

    it("works when the pending slots are full, because the count does not grow", async () => {
        addPost()
        fake.limits.pendingPostsLimit = 1
        fake.limits.monthlyPostsLimit = 1
        expect((await put(POST_ID)).status).toBe(200)
    })

    it.each([
        [
            "the new time is taken",
            "schedule.updatePost",
            "SCHEDULE_INTERVAL_VIOLATED",
            409,
            "ScheduleSlotTaken",
        ],
        [
            "the posting has started",
            "schedule.deletePost",
            "PostNotPending",
            409,
            "ScheduleRunning",
        ],
        [
            "Chronosky does not respond",
            "plan.getUsage",
            "InternalServerError",
            503,
            "ChronoskyUnavailable",
        ],
    ])(
        "keeps the original content when %s",
        async (_label, name, error, status, code) => {
            addPost()
            fake.failures[name] = { status: 400, error }
            const res = await put(POST_ID)
            expect(res.status).toBe(status)
            expect(await res.json()).toEqual({ error: code })
            expect(fake.posts.map(post => post.text)).toEqual(["元の本文"])
        },
    )

    it("reports that the original is gone when the recreation fails", async () => {
        addPost()
        fake.failures["schedule.createPost"] = {
            status: 500,
            error: "InternalServerError",
        }
        const res = await put(POST_ID)
        expect(res.status).toBe(500)
        expect(await res.json()).toEqual({ error: "ScheduleNotRecreated" })
        expect(fake.posts).toEqual([])
    })

    it("refuses a schedule that is no longer pending", async () => {
        addPost({ status: "FAILED" })
        const res = await put(POST_ID)
        expect(await res.json()).toEqual({ error: "ScheduleRunning" })
        expect(calledNames()).toEqual(["schedule.getPost"])
    })

    it("returns 404 for an unknown schedule, 400 without a cookie, and 401 without a session", async () => {
        expect((await put(POST_ID)).status).toBe(404)
        expect((await put(POST_ID, { cookie: false })).status).toBe(400)
        expect((await put(POST_ID, { session: false })).status).toBe(401)
    })
})

describe("DELETE /v2/schedules/{id} (Chronosky)", () => {
    it("cancels a pending schedule", async () => {
        addPost()
        const res = await del(POST_ID)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({})
        expect(fake.posts).toEqual([])
    })

    it("returns 404 for an unknown schedule and 401 without a session", async () => {
        expect((await del(POST_ID)).status).toBe(404)
        expect((await del(POST_ID, false)).status).toBe(401)
    })
})

describe("legacy schedules", () => {
    it("returns the content without facets, and the image URLs", async () => {
        await seedLegacy({
            payload: {
                posts: [{ text: "リンク", facets: [{}] }, { images: [0] }],
            },
            imageKeys: ["a"],
        })
        const res = await get(LEGACY_ID)
        expect(res.status).toBe(200)
        expect(await res.json()).toEqual({
            id: LEGACY_ID,
            source: "legacy",
            status: "pending",
            runAt: new Date((NOW + 3600) * 1000).toISOString(),
            posts: [{ text: "リンク" }, { images: [0] }],
            imageUrls: [`/v2/schedules/${LEGACY_ID}/images/0/`],
        })
        expect(fake.calls).toEqual([])
    })

    it("hides another account's schedule and keeps it", async () => {
        await seedLegacy({ did: OTHER_DID })
        expect((await get(LEGACY_ID)).status).toBe(404)
        expect((await del(LEGACY_ID)).status).toBe(404)
        expect(await scheduleState(LEGACY_ID)).not.toBeNull()
    })

    it("refuses to read or cancel a schedule that is being posted", async () => {
        await seedRunningSchedule({ id: LEGACY_ID, payload: { posts: [] } })
        for (const call of [get, del]) {
            const res = await call(LEGACY_ID)
            expect(res.status).toBe(409)
            expect(await res.json()).toEqual({ error: "ScheduleRunning" })
        }
        expect((await scheduleState(LEGACY_ID))?.status).toBe("running")
    })

    it("cannot be edited", async () => {
        await seedLegacy()
        expect((await put(LEGACY_ID)).status).toBe(404)
        expect(fake.calls).toEqual([])
    })

    it("is cancelled together with its images", async () => {
        const imageKeys = await putImages(TEST_DID, LEGACY_ID, [
            { bytes: new Uint8Array([1]).buffer, mime: "image/png" },
        ])
        await seedLegacy({ imageKeys })
        expect((await del(LEGACY_ID)).status).toBe(200)
        expect(await scheduleState(LEGACY_ID)).toBeNull()
        expect(await env.SCHEDULE_IMAGES.get(imageKeys[0]!)).toBeNull()
    })

    it("is cancelled even when the images cannot be removed", async () => {
        await seedLegacy({ imageKeys: [`schedules/${TEST_DID}/x/g/0`] })
        const bucket = Object.getPrototypeOf(env.SCHEDULE_IMAGES) as R2Bucket
        vi.spyOn(bucket, "delete").mockRejectedValue(new Error("r2 down"))
        expect((await del(LEGACY_ID)).status).toBe(200)
        expect(await scheduleState(LEGACY_ID)).toBeNull()
    })
})
