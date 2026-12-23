/** 予約 1 件の取得・置き換え・取消 API。他アカウントの予約は存在しない予約と同じ 404 で扱う。 */
import type { APIRoute } from "astro"

import {
    convertHeaderToObj,
    errorResponseFromStatus,
    jsonResponse,
} from "@/util/http"
import * as DeleteSchema from "@/lib/api/schema/v2/schedules/[id]/delete"
import * as GetSchema from "@/lib/api/schema/v2/schedules/[id]/get"
import * as PutSchema from "@/lib/api/schema/v2/schedules/[id]/put"
import { scheduleErrorResponse } from "@/lib/schedule/scheduleResponse"
import {
    cancelSchedule,
    getScheduleDetail,
    replaceSchedule,
} from "@/lib/schedule/schedules"

/** GET /v2/schedules/{id} — 待機中または失敗の予約の内容を返す。facets は含めない（送信の直前に作り直す）。 */
export const GET: APIRoute = async ({ params, locals }) => {
    try {
        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)

        const path = GetSchema.PathParamsSchema.safeParse(params)
        if (!path.success) return errorResponseFromStatus(400)

        const result = await getScheduleDetail(
            { agent, did: session.did },
            path.data.id,
        )
        if (!result.ok) return scheduleErrorResponse(result)
        const res: GetSchema.ResponseBody200Type = result.value
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch (err) {
        console.error("schedules GET {id}: unexpected error", err)
        return errorResponseFromStatus(500)
    }
}

/** PUT /v2/schedules/{id} — 待機中の Chronosky の予約を置き換える（識別子は変わる）。 */
export const PUT: APIRoute = async ({ params, request, locals }) => {
    try {
        const head = PutSchema.RequestHeaderSchema.safeParse(
            convertHeaderToObj(request.headers),
        )
        if (!head.success) return errorResponseFromStatus(400)

        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)

        const path = PutSchema.PathParamsSchema.safeParse(params)
        if (!path.success) return errorResponseFromStatus(400)

        const result = await replaceSchedule(
            { agent, did: session.did },
            path.data.id,
            request,
        )
        if (!result.ok) return scheduleErrorResponse(result)
        const res: PutSchema.ResponseBody200Type = result.value
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch (err) {
        console.error("schedules PUT: unexpected error", err)
        return errorResponseFromStatus(500)
    }
}

/** DELETE /v2/schedules/{id} — 待機中の予約を取り消す。旧方式の失敗の予約は、履歴を削除する。 */
export const DELETE: APIRoute = async ({ params, locals }) => {
    try {
        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)

        const path = DeleteSchema.PathParamsSchema.safeParse(params)
        if (!path.success) return errorResponseFromStatus(400)

        const result = await cancelSchedule(
            { agent, did: session.did },
            path.data.id,
        )
        if (!result.ok) return scheduleErrorResponse(result)
        return jsonResponse({}, { headers: { "cache-control": "no-store" } })
    } catch (err) {
        console.error("schedules DELETE: unexpected error", err)
        return errorResponseFromStatus(500)
    }
}
