/**
 * POST /v2/bluefeed/posts/ — 自分の投稿を、自分の bluefeed のフィードの先頭に加える。
 *
 * 加えられないときも 200 で、理由の分類（`result`）と失敗の識別子（`code`）を返す。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "@/lib/api/schema/common"

export const RequestBodySchema = z
    .object({
        /** フィードの識別子 */
        rkey: z.string().min(1).max(512),
        /** 投稿の AT URI（DID を使う形） */
        postUri: z.string().min(1).max(1024),
    })
    .strict()

export const ResponseBody200Schema = z
    .object({
        result: z.enum([
            "added",
            "permissionRequired",
            "feedNotFound",
            "postNotFound",
            "unavailable",
        ]),
        code: z.string().optional(),
    })
    .strict()
export type ResponseBody200Type = z.infer<typeof ResponseBody200Schema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "addPostToBluefeed",
    summary: "Add a post to the top of a bluefeed feed",
    requestBody: {
        required: true,
        content: { "application/json": { schema: RequestBodySchema } },
    },
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses(["400", "401", "500"]),
    },
}
