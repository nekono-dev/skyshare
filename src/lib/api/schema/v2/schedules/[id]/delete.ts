/**
 * DELETE /v2/schedules/{id}/ — 待機中の予約を取り消す、または失敗した予約の履歴を削除する。
 *
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "@/lib/api/schema/common"

export const PathParamsSchema = z.object({ id: z.string().min(1) }).strict()
export type PathParamsType = z.infer<typeof PathParamsSchema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "deleteSchedule",
    summary:
        "Cancel a pending scheduled post, or delete the history of a failed one",
    requestParams: { path: PathParamsSchema },
    responses: {
        "200": { description: "Success" },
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
