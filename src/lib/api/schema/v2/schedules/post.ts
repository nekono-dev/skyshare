/**
 * POST /v2/schedules/ — 投稿（1件、またはスレッドとして複数件）を、実行時刻を指定して予約する。
 *
 * 入力は投稿の作成（/v2/entry/）の新規投稿と同じ multipart/form-data で、
 * 動画の分岐を除いた3分岐の投稿の配列と、`runAt`（タイムゾーンの差を含む ISO 8601）を持つ。
 * 予約は Chronosky に登録する。返信と引用の制限は先頭の投稿の値をスレッド全体に使う。
 * Skyshare のページ（entry）は作らない（投稿された後に、タイムラインから作る）。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import type { FormDataFieldKind } from "@/types/formData"
import { MAX_THREAD_POST_COUNT } from "@/lib/atproto/threadLimit"
import * as Common from "../../common"
import { EntryPostItemSchema, PostItemFieldKinds } from "../entry/post"

const imageField = z.instanceof(Blob).meta({ type: "string", format: "binary" })
const [textOnly, withLink, withImages] = EntryPostItemSchema.options

/** 投稿の作成の入力から、動画の分岐を除いた3分岐（予約のリンクカードはサムネイルが必須） */
export const SchedulePostItemSchema = z.union([
    textOnly,
    withLink.extend({ ogImage: imageField }),
    withImages,
])

export const RequestBodySchema = z
    .object({
        posts: z
            .array(SchedulePostItemSchema)
            .min(1)
            .max(MAX_THREAD_POST_COUNT),
        runAt: z.iso.datetime({ offset: true }),
        reply: Common.CommonReplyRefSchema.optional(),
    })
    .strict()
export type RequestBodyType = z.infer<typeof RequestBodySchema>

export const RequestBodyFieldKinds: Record<string, FormDataFieldKind> = {
    runAt: "text",
    reply: "json",
    posts: { kind: "items", itemFieldKinds: PostItemFieldKinds },
}

export const RequestHeaderSchema = z.object({
    cookie: Common.CommonCookieSchema,
})

export const ResponseBody200Schema = z
    .object({ id: z.string(), runAt: z.string() })
    .strict()
export type ResponseBody200Type = z.infer<typeof ResponseBody200Schema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "createSchedule",
    summary:
        "Schedule one or more Bluesky posts (optionally as a thread) on Chronosky",
    requestParams: { header: RequestHeaderSchema },
    requestBody: {
        required: true,
        content: { "multipart/form-data": { schema: RequestBodySchema } },
    },
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses(["400", "401", "409", "429", "500", "503"]),
    },
}
