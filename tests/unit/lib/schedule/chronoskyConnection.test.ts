/** Verifies how the availability of Chronosky is classified. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { getChronoskyConnection } from "@/lib/schedule/chronoskyConnection"

const agent = (body: unknown, status = 200) => ({
    fetchHandler: async () => Response.json(body, { status }),
})

describe("getChronoskyConnection", () => {
    beforeEach(() => {
        vi.spyOn(console, "warn").mockImplementation(() => {})
    })
    afterEach(() => {
        vi.restoreAllMocks()
    })

    it("returns the plan limits, counting reposts in the pending quota", async () => {
        const result = await getChronoskyConnection(
            agent({
                currentPlan: { tier: "FREE" },
                limits: {
                    monthlyPostsLimit: 50,
                    pendingPostsLimit: 15,
                    maxScheduleDays: 30,
                    scheduleIntervalMinutes: 10,
                    maxImagesPerPost: 10,
                    threadPostsLimit: 5,
                },
                usage: {
                    pendingPostsCount: 2,
                    pendingRepostsCount: 1,
                    monthlyPostsCount: 7,
                },
            }),
        )
        expect(result).toEqual({
            state: "ready",
            limits: {
                maxPending: 15,
                maxMonthly: 50,
                maxScheduleDays: 30,
                intervalMinutes: 10,
                maxImagesPerPost: 10,
                // API の値は後続の件数なので、先頭の 1 件を足す
                maxThreadPosts: 6,
            },
            usage: { pending: 3, monthly: 7 },
        })
    })

    it("treats -1 as no limit", async () => {
        const result = await getChronoskyConnection(
            agent({
                limits: {
                    monthlyPostsLimit: -1,
                    pendingPostsLimit: -1,
                    threadPostsLimit: -1,
                },
                usage: { pendingPostsCount: 20, monthlyPostsCount: 80 },
            }),
        )
        expect(result).toMatchObject({
            limits: {
                maxPending: null,
                maxMonthly: null,
                maxThreadPosts: null,
            },
        })
    })

    it.each([
        [undefined, undefined],
        [
            { isAuthorized: true, expiresAt: "2027-06-21T06:07:13.689Z" },
            { authorized: true, expiresAt: "2027-06-21T06:07:13.689Z" },
        ],
        [
            {
                isAuthorized: false,
                authorizationUrl: "https://chronosky.app/settings",
            },
            { authorized: false, url: "https://chronosky.app/settings" },
        ],
        // ほかのサイトへは案内しない
        [
            {
                isAuthorized: false,
                authorizationUrl: "https://chronosky.app.example/",
            },
            { authorized: false },
        ],
    ])("passes the scheduler authorization %j", async (given, want) => {
        const result = await getChronoskyConnection(
            agent({
                limits: {},
                usage: {},
                schedulerAuthorization: given,
            }),
        )
        expect(
            "authorization" in result ? result.authorization : undefined,
        ).toEqual(want)
    })

    it.each([
        ["ScopeMissingError", "permissionRequired"],
        ["INSUFFICIENT_SCOPE", "permissionRequired"],
        ["USER_NOT_REGISTERED", "signupRequired"],
        ["USER_NOT_ACTIVE", "unavailable"],
    ])("classifies %s as %s", async (error, state) => {
        expect(await getChronoskyConnection(agent({ error }, 403))).toEqual({
            state,
            code: error,
        })
    })
})
