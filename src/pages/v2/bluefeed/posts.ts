/** 自分の投稿を、自分の bluefeed のフィードに加える API。 */
import type { APIRoute } from "astro"

import { errorResponseFromStatus, jsonResponse } from "@/util/http"
import {
    RequestBodySchema,
    type ResponseBody200Type,
} from "@/lib/api/schema/v2/bluefeed/posts/post"
import { addPostToFeed } from "@/lib/bluefeed/client"

export const POST: APIRoute = async ({ request, locals }) => {
    try {
        const { agent, session } = locals
        if (!agent || !session) return errorResponseFromStatus(401)
        const body = RequestBodySchema.safeParse(
            await request.json().catch(() => null),
        )
        // 投稿した後にアカウントを切り替えたときなど、ほかのアカウントの投稿は加えない
        if (
            !body.success ||
            !body.data.postUri.startsWith(
                `at://${session.did}/app.bsky.feed.post/`,
            )
        )
            return errorResponseFromStatus(400)
        const { rkey, postUri } = body.data
        const result = await addPostToFeed(agent, rkey, postUri)
        const res: ResponseBody200Type = result.ok
            ? { result: "added" }
            : { result: result.reason, code: result.code }
        return jsonResponse(res, { headers: { "cache-control": "no-store" } })
    } catch {
        console.error("bluefeed posts POST: unexpected error")
        return errorResponseFromStatus(500)
    }
}
