/**
 * GET /v2/schedules/images/?url= — 自分が Chronosky の予約に添付した画像を取得する。
 *
 * Chronosky の画像の配信元は別のサイトからの読み取りを許可していないため、Skyshare が代わりに取得する。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "@/lib/api/schema/common"

export const QuerySchema = z
    .object({
        url: z.url().meta({
            description:
                "Chronosky の画像の URL（自分のアカウントの画像に限る）",
        }),
    })
    .strict()

export const operation: ZodOpenApiOperationObject = {
    operationId: "getChronoskyImage",
    summary: "Get an image attached to an own post scheduled on Chronosky",
    requestParams: { query: QuerySchema },
    responses: {
        "200": {
            description: "Success",
            content: {
                "image/*": { schema: { type: "string", format: "binary" } },
            },
        },
        ...Common.errorResponses(["400", "401", "404", "500", "503"]),
    },
}
