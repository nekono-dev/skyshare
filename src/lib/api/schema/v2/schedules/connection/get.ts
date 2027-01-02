/**
 * GET /v2/schedules/connection/ — ログイン中のアカウントで Chronosky の予約を使えるかを返す。
 *
 * 使えるときはプランの制限値と使用数、使えないときは理由の分類（`state`）と失敗の識別子（`code`）を返す。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "@/lib/api/schema/common"

export const ConnectionStateSchema = z.enum([
    "ready",
    "permissionRequired",
    "signupRequired",
    "unavailable",
])

export const ResponseBody200Schema = z
    .object({
        state: ConnectionStateSchema,
        code: z.string().optional(),
        /** 上限。null は無制限 */
        limits: z
            .object({
                maxPending: z.number().int().nullable(),
                maxMonthly: z.number().int().nullable(),
                maxScheduleDays: z.number().int(),
                intervalMinutes: z.number().int(),
                maxImagesPerPost: z.number().int(),
                maxThreadPosts: z.number().int().nullable(),
            })
            .strict()
            .optional(),
        /** Chronosky が予約を代わりに投稿するための認可。分からないときは無い */
        authorization: z
            .object({
                authorized: z.boolean(),
                expiresAt: z.string().optional(),
                url: z.string().optional(),
            })
            .strict()
            .optional(),
        usage: z
            .object({ pending: z.number().int(), monthly: z.number().int() })
            .strict()
            .optional(),
    })
    .strict()
export type ResponseBody200Type = z.infer<typeof ResponseBody200Schema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "getScheduleConnection",
    summary: "Get whether scheduled posts through Chronosky are available",
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses(["401", "500"]),
    },
}
