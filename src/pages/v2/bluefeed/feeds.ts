/** 自分の bluefeed のフィードの一覧を返す API。 */
import type { APIRoute } from "astro"

import { errorResponseFromStatus, jsonResponse } from "@/util/http"
import type { ResponseBody200Type } from "@/lib/api/schema/v2/bluefeed/feeds/get"
import { listFeeds } from "@/lib/bluefeed/client"

export const GET: APIRoute = async ({ locals }) => {
    try {
        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)
        const result = await listFeeds(agent)
        const res: ResponseBody200Type = result.ok
            ? { state: "ready", feeds: result.value }
            : { state: result.reason, code: result.code }
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch {
        console.error("bluefeed feeds GET: unexpected error")
        return errorResponseFromStatus(500)
    }
}
