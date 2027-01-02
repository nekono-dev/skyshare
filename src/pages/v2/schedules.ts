/** 予約投稿の作成と一覧を提供する API。入力と認証を確認し、判断は schedule ライブラリに委ねる。 */
import type { APIRoute } from "astro"

import {
    convertHeaderToObj,
    errorResponseFromStatus,
    jsonResponse,
} from "@/util/http"
import * as PostSchema from "@/lib/api/schema/v2/schedules/post"
import * as GetSchema from "@/lib/api/schema/v2/schedules/get"
import { scheduleErrorResponse } from "@/lib/schedule/scheduleResponse"
import { createSchedule, listAllSchedules } from "@/lib/schedule/schedules"

/** POST /v2/schedules — 予約を Chronosky に作成する。 */
export const POST: APIRoute = async ({ request, locals }) => {
    try {
        const head = PostSchema.RequestHeaderSchema.safeParse(
            convertHeaderToObj(request.headers),
        )
        if (!head.success) return errorResponseFromStatus(400)

        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)

        const result = await createSchedule(
            { agent, did: session.did },
            request,
        )
        if (!result.ok) return scheduleErrorResponse(result)
        const res: PostSchema.ResponseBody200Type = result.value
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch (err) {
        console.error("schedules POST: unexpected error", err)
        return errorResponseFromStatus(500)
    }
}

/** GET /v2/schedules — 自分の予約を一覧する。 */
export const GET: APIRoute = async ({ url, locals }) => {
    try {
        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)

        const query = GetSchema.QuerySchema.safeParse(
            Object.fromEntries(url.searchParams),
        )
        if (!query.success) return errorResponseFromStatus(400)

        const res: GetSchema.ResponseBody200Type = await listAllSchedules(
            { agent, did: session.did },
            query.data.source === "legacy",
        )
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch (err) {
        console.error("schedules GET: unexpected error", err)
        return errorResponseFromStatus(500)
    }
}
