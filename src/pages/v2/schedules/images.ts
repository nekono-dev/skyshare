/** Chronosky の予約に添付した自分の画像を、編集画面へ戻す API。 */
import type { APIRoute } from "astro"

import { errorResponseFromStatus } from "@/util/http"
import * as GetSchema from "@/lib/api/schema/v2/schedules/images/get"
import { fetchChronoskyImage } from "@/lib/schedule/chronoskySchedules"
import { scheduleErrorResponse } from "@/lib/schedule/scheduleResponse"

export const GET: APIRoute = async ({ url, locals }) => {
    try {
        const { session } = locals
        if (!session) return errorResponseFromStatus(401)

        const query = GetSchema.QuerySchema.safeParse(
            Object.fromEntries(url.searchParams),
        )
        if (!query.success) return errorResponseFromStatus(400)

        const result = await fetchChronoskyImage(session.did, query.data.url)
        if (!result.ok) return scheduleErrorResponse(result)
        return new Response(result.value.body, {
            headers: {
                "content-type": result.value.headers.get("content-type")!,
                "x-content-type-options": "nosniff",
                "cache-control": "no-store",
            },
        })
    } catch {
        console.error("schedule image GET: unexpected error")
        return errorResponseFromStatus(500)
    }
}
