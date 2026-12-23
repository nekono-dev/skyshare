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
                maxThreadPosts: 5,
            },
            usage: { pending: 3, monthly: 7 },
        })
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
