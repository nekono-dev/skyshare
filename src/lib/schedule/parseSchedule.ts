/** 予約の作成と置き換えに共通する入力の解析と検証を行う。 */
import { formDataToObject } from "@/util/formData"
import { isMultipartFormData } from "@/util/http"
import { validateFacets } from "@/lib/atproto/facet"
import { validateImageMetadata } from "@/lib/atproto/embed"
import { isReplyRefOwnedBySelf } from "@/lib/atproto/post"
import * as PostSchema from "@/lib/api/schema/v2/schedules/post"

export type ScheduleRequestBody = PostSchema.RequestBodyType

/**
 * multipart の入力を予約の作成の入力スキーマで解析し、内容を検証する。
 *
 * 期待する入力: `multipart/form-data`（`posts[n].*` と `runAt` ほか）。
 * 空白だけの本文は「本文なし」として扱う（投稿の作成と同じ）。
 *
 * Input:
 * - `request`: リクエスト
 * - `did`: セッションのアカウント（返信先の所有の確認に使う）
 *
 * Output: 検証済みの入力。形式や内容が不正なら null（呼び出し側が 400 を返す）
 *
 * Example: `const body = await parseScheduleBody(request, session.did)`
 */
export const parseScheduleBody = async (
    request: Request,
    did: string,
): Promise<ScheduleRequestBody | null> => {
    if (!isMultipartFormData(request.headers.get("content-type"))) return null
    let formData: FormData
    try {
        formData = await request.formData()
    } catch {
        return null
    }

    const raw = formDataToObject(formData, PostSchema.RequestBodyFieldKinds)
    if (Array.isArray(raw.posts)) {
        for (const item of raw.posts as Record<string, unknown>[]) {
            if (
                typeof item.text === "string" &&
                item.text.trim().length === 0
            ) {
                delete item.text
            }
        }
    }
    const body = PostSchema.RequestBodySchema.safeParse(raw)
    if (!body.success) return null

    // 投稿内容の検証（投稿の作成と同じ規則）
    if (!isReplyRefOwnedBySelf(body.data.reply, did)) return null
    for (const item of body.data.posts) {
        const images = "images" in item ? item.images : undefined
        const imagesMeta = "imagesMeta" in item ? item.imagesMeta : undefined
        try {
            validateImageMetadata(images, imagesMeta)
            validateFacets(item.text ?? "", item.facets)
        } catch {
            return null
        }
    }
    return body.data
}
