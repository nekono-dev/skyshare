/** 予約の作成と編集の入力の検証を確認する。 */
import { describe, expect, it } from "vitest"
import { parseScheduleBody } from "@/lib/schedule/parseSchedule"
import { TEST_DID } from "../../fixtures/identities"
import { NOW } from "./support"

describe("parseScheduleBody (request form)", () => {
    const RUN_AT = new Date((NOW + 3600) * 1000).toISOString()
    const multipart = (fields: Record<string, string | File>) => {
        const form = new FormData()
        for (const [k, v] of Object.entries(fields)) form.append(k, v)
        return new Request("https://skyshare.test/v2/schedules", {
            method: "POST",
            body: form,
        })
    }

    it("returns null for a request that is not multipart form data", async () => {
        const request = new Request("https://skyshare.test/v2/schedules", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ posts: [{ text: "x" }], runAt: RUN_AT }),
        })
        expect(await parseScheduleBody(request, TEST_DID)).toBeNull()
    })

    it("parses a valid multipart schedule into the request body", async () => {
        const body = await parseScheduleBody(
            multipart({ runAt: RUN_AT, "posts[0][text]": "予約" }),
            TEST_DID,
        )
        expect(body?.posts[0]?.text).toBe("予約")
    })

    it("returns null when the run time is missing", async () => {
        expect(
            await parseScheduleBody(
                multipart({ "posts[0][text]": "予約" }),
                TEST_DID,
            ),
        ).toBeNull()
    })

    it("returns null when the reply points into another account's thread", async () => {
        const foreign = {
            root: {
                uri: "at://did:plc:testfixturebob00000000000000/app.bsky.feed.post/1",
                cid: "c",
            },
            parent: {
                uri: "at://did:plc:testfixturebob00000000000000/app.bsky.feed.post/1",
                cid: "c",
            },
        }
        expect(
            await parseScheduleBody(
                multipart({
                    runAt: RUN_AT,
                    "posts[0][text]": "x",
                    reply: JSON.stringify(foreign),
                }),
                TEST_DID,
            ),
        ).toBeNull()
    })
})
