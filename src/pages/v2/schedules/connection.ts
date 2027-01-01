/** Chronosky の予約を使えるかを返す API。 */
import type { APIRoute } from "astro"

import { errorResponseFromStatus, jsonResponse } from "@/util/http"
import type { ResponseBody200Type } from "@/lib/api/schema/v2/schedules/connection/get"
import { getChronoskyConnection } from "@/lib/schedule/chronoskyConnection"

export const GET: APIRoute = async ({ locals }) => {
    try {
        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)
        const res: ResponseBody200Type = await getChronoskyConnection(agent)
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch {
        console.error("schedule connection GET: unexpected error")
        return errorResponseFromStatus(500)
    }
}
