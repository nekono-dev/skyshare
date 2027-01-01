/**
 * PUT /v2/schedules/{id}/ — 自分の待機中の予約を、実行時刻・内容・画像ごと置き換える。
 *
 * 入力は予約の作成（POST /v2/schedules/）と同じスキーマを使う。
 * 元の予約を取り消して作り直すため、応答の `id` は変わる。旧方式の予約は編集できない（404）。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "@/lib/api/schema/common"
import * as PostSchema from "../post"

export const PathParamsSchema = z.object({ id: z.string().min(1) }).strict()
export type PathParamsType = z.infer<typeof PathParamsSchema>

export const RequestBodySchema = PostSchema.RequestBodySchema
export type RequestBodyType = PostSchema.RequestBodyType
export const RequestBodyFieldKinds = PostSchema.RequestBodyFieldKinds
export const RequestHeaderSchema = PostSchema.RequestHeaderSchema

export const ResponseBody200Schema = PostSchema.ResponseBody200Schema
export type ResponseBody200Type = PostSchema.ResponseBody200Type

export const operation: ZodOpenApiOperationObject = {
    operationId: "updateSchedule",
    summary:
        "Replace the run time, content and images of an own pending scheduled post",
    requestParams: { header: RequestHeaderSchema, path: PathParamsSchema },
    requestBody: {
        required: true,
        content: { "multipart/form-data": { schema: RequestBodySchema } },
    },
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses([
            "400",
            "401",
            "404",
            "409",
            "429",
            "500",
            "503",
        ]),
    },
}
