/** 予約投稿の定期実行と後片付けを確認する。 */
import { env } from "cloudflare:test"
import { beforeEach, describe, expect, it } from "vitest"
import {
    claimSchedulesByIds,
    findRunnable,
    STALE_SECONDS,
} from "@/lib/schedule/legacy/store"
import {
    HOUSEKEEPING_MINUTE_OF_DAY_UTC,
    isHousekeepingTime,
    runHousekeeping,
    runScheduledPosts,
} from "@/lib/schedule/legacy/runner"
import {
    fakePds,
    NOW,
    PDS,
    scheduleEnv,
    scheduleState,
    seedCredential,
    resetScheduleTables,
    insertSchedule,
} from "./support"

const queue = async (
    id: string,
    runAt: number,
    opts: { did?: string; status?: string; updatedAt?: number } = {},
) => {
    await insertSchedule(env.DB, {
        id,
        did: opts.did ?? "did:plc:testfixturealice0000000000",
        runAt,
        payload: JSON.stringify({ posts: [{ text: id }] }),
        imageKeys: [],
        now: NOW - 300,
    })
    if (opts.status || opts.updatedAt !== undefined) {
        await env.DB.prepare(
            "UPDATE scheduled_posts SET status = COALESCE(?, status), updated_at = COALESCE(?, updated_at) WHERE id = ?",
        )
            .bind(opts.status ?? null, opts.updatedAt ?? null, id)
            .run()
    }
}

describe("runScheduledPosts", () => {
    beforeEach(async () => {
        await resetScheduleTables()
    })

    it("does nothing when the encryption key is not configured, so pending schedules stay queued", async () => {
        await seedCredential()
        await queue("r-nokey", NOW - 60)
        await runScheduledPosts(
            { ...scheduleEnv(), SCHEDULE_ENC_KEY: "" },
            NOW,
            fakePds().fetchImpl,
        )
        expect((await scheduleState("r-nokey"))?.status).toBe("pending")
    })

    it("runs only the schedules whose run time has come", async () => {
        await seedCredential()
        await queue("r-due", NOW - 60)
        await queue("r-future", NOW + 3600)
        await runScheduledPosts(scheduleEnv(), NOW, fakePds().fetchImpl)
        expect(await scheduleState("r-due")).toBeNull()
        expect((await scheduleState("r-future"))?.status).toBe("pending")
    })

    it("requeues a schedule left running by an interrupted run, counting that attempt, before it runs again", async () => {
        await seedCredential()
        // 十分に古い「実行中」の行は、中断された実行の残りとみなし、待機へ戻す
        // 実行の内容は空の投稿にして、再キュー後の実行が分類された失敗になるようにする（投稿は作られない）
        await insertSchedule(env.DB, {
            id: "r-stale",
            did: "did:plc:testfixturealice0000000000",
            runAt: NOW - 60,
            payload: JSON.stringify({ posts: [] }),
            imageKeys: [],
            now: NOW - 300,
        })
        await env.DB.prepare(
            "UPDATE scheduled_posts SET status = 'running', updated_at = ? WHERE id = 'r-stale'",
        )
            .bind(NOW - 3600)
            .run()
        await runScheduledPosts(scheduleEnv(), NOW, fakePds().fetchImpl)
        const state = await scheduleState("r-stale")
        expect(state?.last_error).toBe("InvalidRecord")
        expect(state?.attempts).toBe(1)
    })
})

describe("findRunnable / claimSchedulesByIds", () => {
    beforeEach(async () => {
        await resetScheduleTables()
    })

    it("reports nothing to do when no schedule is due and none is stuck", async () => {
        await queue("f-future", NOW + 3600)
        await queue("f-running-fresh", NOW - 60, {
            status: "running",
            updatedAt: NOW - 10,
        })
        expect(await findRunnable(env.DB, NOW, STALE_SECONDS, 5)).toEqual({
            dueIds: [],
            hasStale: false,
        })
    })

    it("lists due pending schedules by run time up to the limit and flags a stuck running schedule", async () => {
        await queue("f-due-2", NOW - 60)
        await queue("f-due-1", NOW - 120)
        await queue("f-due-3", NOW)
        await queue("f-stale", NOW - 3600, {
            status: "running",
            updatedAt: NOW - STALE_SECONDS - 1,
        })
        expect(await findRunnable(env.DB, NOW, STALE_SECONDS, 2)).toEqual({
            dueIds: ["f-due-1", "f-due-2"],
            hasStale: true,
        })
    })

    it("claims only the listed schedules that are still pending", async () => {
        await queue("c-a", NOW - 60)
        await queue("c-b", NOW - 120)
        await queue("c-taken", NOW - 30, { status: "running" })
        const rows = await claimSchedulesByIds(
            env.DB,
            ["c-a", "c-b", "c-taken"],
            NOW,
        )
        expect(rows.map(r => r.id)).toEqual(["c-b", "c-a"])
        expect((await scheduleState("c-a"))?.status).toBe("running")
        expect(await claimSchedulesByIds(env.DB, [], NOW)).toEqual([])
    })
})

describe("runScheduledPosts: budget and housekeeping", () => {
    it("stops after a rate limit and releases the remaining due schedules without counting attempts", async () => {
        await seedCredential()
        await queue("r-rl-1", NOW - 120)
        await queue("r-rl-2", NOW - 60)
        const { fetchImpl } = fakePds({
            [`${PDS}/xrpc/com.atproto.repo.putRecord`]: () =>
                new Response("{}", { status: 429 }),
        })
        await runScheduledPosts(scheduleEnv(), NOW, fetchImpl)
        for (const id of ["r-rl-1", "r-rl-2"]) {
            const state = await scheduleState(id)
            expect(state?.status).toBe("pending")
            expect(state?.attempts).toBe(0)
        }
    })
})

describe("runHousekeeping", () => {
    const credentialDids = async () => {
        const { results } = await env.DB.prepare(
            "SELECT did FROM schedule_credentials ORDER BY did",
        ).all<{ did: string }>()
        return results.map(row => row.did)
    }
    const ALICE = "did:plc:testfixturealice0000000000"
    const BOB = "did:plc:testfixturebob0000000000"

    it("revokes and deletes the credential of an account with no remaining schedule, and keeps the others", async () => {
        await resetScheduleTables()
        await seedCredential(ALICE)
        await seedCredential(BOB)
        await queue("h-alice-failed", NOW - 60, {
            did: ALICE,
            status: "failed",
        })
        await queue("h-bob-pending", NOW + 3600, { did: BOB })
        const { fetchImpl, calls } = fakePds()
        await runHousekeeping(scheduleEnv(), NOW, fetchImpl)
        expect(await credentialDids()).toEqual([BOB])
        const revoked = calls.filter(call => call.url.includes("/revoke"))
        expect(revoked).toHaveLength(1)
        expect(String(revoked[0]!.body)).toContain("refresh-0-fixture")
    })

    it("deletes the credential even when the revocation fails", async () => {
        await resetScheduleTables()
        await seedCredential(ALICE)
        await runHousekeeping(scheduleEnv(), NOW, async () => {
            throw new Error("network down")
        })
        expect(await credentialDids()).toEqual([])
    })

    it("removes finished schedules past retention together with their staged images", async () => {
        const key = "schedules/did/old/gen/0"
        await env.SCHEDULE_IMAGES.put(key, new Uint8Array([1]))
        await insertSchedule(env.DB, {
            id: "h-old",
            did: "did:plc:testfixturealice0000000000",
            runAt: NOW - 900000,
            payload: "{}",
            imageKeys: [key],
            now: NOW,
        })
        await env.DB.prepare(
            "UPDATE scheduled_posts SET status = 'failed', finished_at = ? WHERE id = 'h-old'",
        )
            .bind(NOW - 8 * 24 * 3600)
            .run()
        await runHousekeeping(scheduleEnv(), NOW)
        expect(await scheduleState("h-old")).toBeNull()
        expect(await env.SCHEDULE_IMAGES.get(key)).toBeNull()
    })

    it("keeps finished schedules that are still within retention", async () => {
        await insertSchedule(env.DB, {
            id: "h-recent",
            did: "did:plc:testfixturealice0000000000",
            runAt: NOW - 900000,
            payload: "{}",
            imageKeys: [],
            now: NOW,
        })
        await env.DB.prepare(
            "UPDATE scheduled_posts SET status = 'failed', finished_at = ? WHERE id = 'h-recent'",
        )
            .bind(NOW - 3600)
            .run()
        await runHousekeeping(scheduleEnv(), NOW)
        expect((await scheduleState("h-recent"))?.status).toBe("failed")
    })

    it("runs housekeeping only at the scheduled minute of the day (UTC)", () => {
        // Minutes from 00:00 UTC on the test reference date.
        const at = (minute: number) =>
            Date.UTC(2026, 9, 31) / 1000 + minute * 60
        expect(isHousekeepingTime(at(HOUSEKEEPING_MINUTE_OF_DAY_UTC))).toBe(
            true,
        )
        expect(isHousekeepingTime(at(HOUSEKEEPING_MINUTE_OF_DAY_UTC + 1))).toBe(
            false,
        )
    })
})
