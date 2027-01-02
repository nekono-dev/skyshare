/**
 * 予約の作成と一覧の API を確認する。
 */
import { env } from "cloudflare:test"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { TEST_DID, TEST_HANDLE } from "../../fixtures/identities"
import {
    createFakeChronosky,
    fakeChronoskyAgent,
    type FakeChronosky,
} from "../../support/fakeChronosky"
import { insertSchedule, NOW, resetScheduleTables } from "../schedule/support"
import { GET, POST } from "@/pages/v2/schedules"

const HOUR = 3600 * 1000
const isoAfter = (ms: number) => new Date(Date.now() + ms).toISOString()

let fake: FakeChronosky

const locals = () => ({
    session: { did: TEST_DID, handle: TEST_HANDLE },
    agent: fakeChronoskyAgent(fake),
})

const multipart = (fields: Record<string, string | Blob>) => {
    const form = new FormData()
    for (const [k, v] of Object.entries(fields)) form.append(k, v)
    return form
}

const post = (
    fields: Record<string, string | Blob> = {},
    opts: { body?: string; cookie?: boolean; session?: boolean } = {},
) =>
    POST({
        request: new Request("https://skyshare.test/v2/schedules", {
            method: "POST",
            headers: {
                ...(opts.cookie === false
                    ? {}
                    : { cookie: "atp_session=fixture" }),
                ...(opts.body ? { "content-type": "application/json" } : {}),
            },
            body:
                opts.body ??
                multipart({
                    runAt: isoAfter(HOUR),
                    "posts[0][text]": "予約の本文",
                    ...fields,
                }),
        }),
        locals: opts.session === false ? {} : locals(),
    } as never)

const get = (query = "", opts: { session?: boolean } = {}) =>
    GET({
        url: new URL(`https://skyshare.test/v2/schedules${query}`),
        locals: opts.session === false ? {} : locals(),
    } as never)

const calledNames = () => fake.calls.map(call => call.name)
const inputOf = (name: string) =>
    fake.calls.find(call => call.name === name)?.body

beforeEach(async () => {
    await resetScheduleTables()
    fake = createFakeChronosky()
    vi.spyOn(console, "error").mockImplementation(() => {})
    vi.spyOn(console, "warn").mockImplementation(() => {})
})
afterEach(() => {
    vi.restoreAllMocks()
})

describe("POST /v2/schedules", () => {
    it("creates the schedule on Chronosky and stores nothing in Skyshare", async () => {
        const runAt = isoAfter(HOUR)
        const res = await post({ runAt })
        expect(res.status).toBe(200)
        expect(res.headers.get("cache-control")).toBe("no-store")
        expect(await res.json()).toEqual({ id: fake.posts[0]!.id, runAt })
        expect(inputOf("schedule.createPost")).toEqual({
            posts: [{ text: "予約の本文" }],
            scheduledAt: runAt,
            disableQuotePosts: false,
        })
        const row = await env.DB.prepare(
            "SELECT (SELECT COUNT(*) FROM scheduled_posts) + (SELECT COUNT(*) FROM schedule_credentials) AS n",
        ).first<{ n: number }>()
        expect(row?.n).toBe(0)
    })

    it("uploads the images first and keeps their order across the thread", async () => {
        const image = new Blob([new Uint8Array([1, 2, 3, 4])], {
            type: "image/png",
        })
        const meta = (alt: string) =>
            JSON.stringify([{ width: 2, height: 1, alt }])
        const res = await post({
            "posts[0][images]": image,
            "posts[0][imagesMeta]": meta("一枚目"),
            "posts[1][text]": "2件目",
            "posts[1][images]": image,
            "posts[1][imagesMeta]": meta("二枚目"),
        })
        expect(res.status).toBe(200)
        expect(calledNames()).toEqual([
            "plan.getUsage",
            "media.uploadBlob",
            "media.uploadBlob",
            "schedule.createPost",
        ])
        expect(inputOf("schedule.createPost")).toMatchObject({
            posts: [
                { embed: { images: [{ alt: "一枚目" }] } },
                { text: "2件目", embed: { images: [{ alt: "二枚目" }] } },
            ],
        })
    })

    it("accepts a thread up to its first post plus the limit of following posts, and no limits at all", async () => {
        fake.limits.threadPostsLimit = 1
        expect((await post({ "posts[1][text]": "2件目" })).status).toBe(200)
        Object.assign(fake.limits, {
            threadPostsLimit: -1,
            pendingPostsLimit: -1,
            monthlyPostsLimit: -1,
        })
        expect(
            (
                await post({
                    "posts[1][text]": "2件目",
                    runAt: isoAfter(5 * HOUR),
                })
            ).status,
        ).toBe(200)
    })

    it.each<[string, () => void, Record<string, string>, number, string]>([
        [
            "the thread is longer than the plan allows",
            () => (fake.limits.threadPostsLimit = 0),
            { "posts[1][text]": "2件目" },
            400,
            "ScheduleThreadTooLong",
        ],
        [
            "the date is beyond the plan's range",
            () => {},
            { runAt: isoAfter(31 * 24 * HOUR) },
            400,
            "ScheduleTooLate",
        ],
        [
            "the pending slots are full",
            () => (fake.limits.pendingPostsLimit = 0),
            {},
            429,
            "SchedulePendingLimit",
        ],
        [
            "the monthly quota is used up",
            () => (fake.limits.monthlyPostsLimit = 0),
            {},
            429,
            "ScheduleMonthlyLimit",
        ],
    ])(
        "refuses before sending anything when %s",
        async (_label, arrange, fields, status, error) => {
            arrange()
            const res = await post(fields)
            expect(res.status).toBe(status)
            expect(await res.json()).toEqual({ error })
            expect(calledNames()).toEqual(["plan.getUsage"])
        },
    )

    it("refuses images over the total size limit without any request", async () => {
        const large = new Blob([new Uint8Array(10 * 1000 * 1000 + 1)], {
            type: "image/png",
        })
        const res = await post({
            "posts[0][images]": large,
            "posts[0][imagesMeta]": JSON.stringify([
                { width: 1, height: 1, alt: "" },
            ]),
        })
        expect(res.status).toBe(400)
        expect(fake.calls).toEqual([])
    })

    it.each([
        ["ScopeMissingError", 403, 409, "ChronoskyPermissionRequired"],
        ["USER_NOT_REGISTERED", 403, 409, "ChronoskySignupRequired"],
        ["InternalServerError", 500, 503, "ChronoskyUnavailable"],
    ])(
        "tells why the account cannot schedule (%s)",
        async (error, upstream, status, code) => {
            fake.failures["plan.getUsage"] = { status: upstream, error }
            const res = await post()
            expect(res.status).toBe(status)
            expect(await res.json()).toEqual({ error: code })
        },
    )

    it.each([
        ["SLOT_OCCUPIED_BY_POST", 409, "ScheduleSlotTaken"],
        ["SCHEDULE_INTERVAL_VIOLATED", 409, "ScheduleSlotTaken"],
        ["SCHEDULE_TOO_SOON", 400, "ScheduleTooSoon"],
        ["InvalidRequest", 400, "Bad Request"],
        ["PENDING_LIMIT_EXCEEDED", 429, "Too Many Requests"],
    ])(
        "maps the refusal %s of the creation",
        async (error, status, expected) => {
            fake.failures["schedule.createPost"] = { status: 400, error }
            const res = await post()
            expect(res.status).toBe(status)
            expect(await res.json()).toEqual({ error: expected })
        },
    )

    it("does not create the schedule when an image upload fails", async () => {
        fake.failures["media.uploadBlob"] = {
            status: 400,
            error: "BlobTooLarge",
        }
        const res = await post({
            "posts[0][images]": new Blob(["x"], { type: "image/png" }),
            "posts[0][imagesMeta]": JSON.stringify([
                { width: 1, height: 1, alt: "" },
            ]),
        })
        expect(res.status).toBe(400)
        expect(calledNames()).not.toContain("schedule.createPost")
    })

    it("returns 400 for a missing cookie, a body that is not multipart, or no run time", async () => {
        expect((await post({}, { cookie: false })).status).toBe(400)
        expect((await post({}, { body: "{}" })).status).toBe(400)
        expect((await post({ runAt: "" })).status).toBe(400)
        expect(fake.calls).toEqual([])
    })

    it("returns 401 when there is no session", async () => {
        expect((await post({}, { session: false })).status).toBe(401)
    })
})

describe("GET /v2/schedules", () => {
    const LEGACY_ID = "00000000-0000-4000-8000-000000000001"
    const seedLegacy = (payload: unknown, runAt = NOW + 3600) =>
        insertSchedule(env.DB, {
            id: LEGACY_ID,
            did: TEST_DID,
            runAt,
            payload: JSON.stringify(payload),
            imageKeys: ["a", "b"],
            now: NOW,
        })
    const addPost = (id: string, status: string, scheduledAt: string) =>
        fake.posts.push({
            id,
            text: id,
            status,
            scheduledAt,
            threadPosition: 0,
        })
    type Body = { items: Record<string, unknown>[]; connection: unknown }
    const read = async (query = "") => (await (await get(query)).json()) as Body

    it("merges both kinds of schedules in run-time order", async () => {
        await seedLegacy({ posts: [{}, { images: [1] }] })
        addPost(
            "post_late",
            "PENDING",
            new Date((NOW + 7200) * 1000).toISOString(),
        )
        addPost("post_early", "PENDING", new Date(NOW * 1000).toISOString())
        const { items, connection } = await read()
        expect(connection).toBe("ready")
        expect(items.map(item => item.id)).toEqual([
            "post_early",
            LEGACY_ID,
            "post_late",
        ])
        expect(items[1]).toEqual({
            id: LEGACY_ID,
            source: "legacy",
            runAt: new Date((NOW + 3600) * 1000).toISOString(),
            status: "pending",
            postCount: 2,
            preview: "",
            lastError: null,
            thumbnailUrl: `/v2/schedules/${LEGACY_ID}/images/1/`,
        })
    })

    it("shows running and recently failed schedules, but not old failures or finished ones", async () => {
        addPost("post_running", "EXECUTING", isoAfter(0))
        addPost("post_failed", "FAILED", isoAfter(-HOUR))
        addPost("post_old", "FAILED", isoAfter(-8 * 24 * HOUR))
        addPost("post_done", "COMPLETED", isoAfter(-HOUR))
        const { items } = await read()
        expect(items.map(item => [item.id, item.status])).toEqual([
            ["post_failed", "failed"],
            ["post_running", "running"],
        ])
    })

    it("reads every page of the list", async () => {
        for (let i = 0; i < 101; i++) {
            addPost(`post_${i}`, "PENDING", isoAfter(HOUR + i * 1000))
        }
        expect((await read()).items).toHaveLength(101)
    })

    it("still returns the legacy schedules when Chronosky cannot be read", async () => {
        await seedLegacy({ posts: [{ text: "旧方式" }] })
        fake.failures["schedule.listPosts"] = {
            status: 403,
            error: "ScopeMissingError",
        }
        const { items, connection } = await read()
        expect(items.map(item => item.id)).toEqual([LEGACY_ID])
        expect(connection).toBe("permissionRequired")
    })

    it("does not ask Chronosky when only the legacy schedules are requested", async () => {
        await seedLegacy({ posts: [] })
        const { items, connection } = await read("?source=legacy")
        expect(items).toHaveLength(1)
        expect(connection).toBeNull()
        expect(fake.calls).toEqual([])
    })

    it("returns 400 for an unknown query and 401 without a session", async () => {
        expect((await get("?source=other")).status).toBe(400)
        expect((await get("?foo=1")).status).toBe(400)
        expect((await get("", { session: false })).status).toBe(401)
    })
})
