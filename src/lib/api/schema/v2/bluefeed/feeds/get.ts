/**
 * GET /v2/bluefeed/feeds/ — ログイン中のアカウントが作者の、bluefeed のフィードの一覧を返す。
 *
 * 取得できないときは、理由の分類（`state`）と失敗の識別子（`code`）を返す。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "@/lib/api/schema/common"

export const ResponseBody200Schema = z
    .object({
        state: z.enum([
            "ready",
            "permissionRequired",
            "feedNotFound",
            "postNotFound",
            "unavailable",
        ]),
        code: z.string().optional(),
        /** 更新の新しい順。`ready` のときだけある */
        feeds: z
            .array(z.object({ rkey: z.string(), name: z.string() }).strict())
            .optional(),
    })
    .strict()
export type ResponseBody200Type = z.infer<typeof ResponseBody200Schema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "listBluefeedFeeds",
    summary: "List the bluefeed feeds owned by the current account",
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses(["401", "500"]),
    },
}
