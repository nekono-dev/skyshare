/**
 * GET /v2/schedules/ — Chronosky の予約と、旧方式（Skyshare が投稿する方式）の残りの予約を、実行時刻の昇順で一覧する。
 *
 * Chronosky から取得できないときも、旧方式の予約は返す（`connection` で区別する）。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "../../common"
import { ConnectionStateSchema } from "./connection/get"

export const QuerySchema = z
    .object({
        source: z.enum(["all", "legacy"]).default("all").meta({
            description:
                "legacy: 旧方式の予約だけを返し、Chronosky には問い合わせない（予約投稿を有効にしていない利用者）",
        }),
    })
    .strict()
export type QueryType = z.infer<typeof QuerySchema>

/** 予約の持ち主。legacy は Skyshare が投稿する旧方式で、編集できない */
export const ScheduleSourceSchema = z.enum(["chronosky", "legacy"])

export const ScheduleListItemSchema = z
    .object({
        id: z.string(),
        source: ScheduleSourceSchema,
        runAt: z.string(),
        status: z.enum(["pending", "running", "failed"]),
        postCount: z.number().int(),
        preview: z.string(),
        lastError: z.string().nullable(),
        thumbnailUrl: z.string().nullable(),
    })
    .strict()
export type ScheduleListItemType = z.infer<typeof ScheduleListItemSchema>

export const ResponseBody200Schema = z
    .object({
        items: z.array(ScheduleListItemSchema),
        /** Chronosky の接続の状態。問い合わせていなければ null */
        connection: ConnectionStateSchema.nullable(),
    })
    .strict()
export type ResponseBody200Type = z.infer<typeof ResponseBody200Schema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "listSchedules",
    summary: "List own scheduled posts ordered by run time",
    requestParams: { query: QuerySchema },
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses(["400", "401", "500"]),
    },
}
