/**
 * GET /v2/entries/ — 自分の Bluesky 投稿を、関連する Skyshare entry とともにスレッド単位で返す。
 */
import { z } from "zod/v4"
import type { ZodOpenApiOperationObject } from "zod-openapi"
import * as Common from "../../common"

export const RequestHeaderSchema = z.object({
    cookie: Common.CommonCookieSchema,
})
export type RequestHeaderType = z.infer<typeof RequestHeaderSchema>

/** `rkeys` に一度に指定できる最大件数（`app.bsky.feed.getPosts` の上限と同じ） */
export const MAX_RKEYS = 25

export const QueryParamsSchema = z
    .object({
        limit: z.number().optional(),
        cursor: z.string().optional(),
        rkeys: z.string().optional().meta({
            description:
                "Comma-separated record keys (max 25) of own thread root posts. When set, returns only those threads and ignores limit and cursor.",
        }),
    })
    .strict()
export type QueryParamsType = z.infer<typeof QueryParamsSchema>

/** 動画の再生と表示に使う情報。`SourceVideo`（`@/lib/entry/entry`）と同じ形。 */
const TimelineVideoSchema = z
    .object({
        cid: z.string(),
        playlistUrl: z.string(),
        thumbnailUrl: z.string(),
        alt: z.string(),
        aspectRatio: z
            .object({ width: z.number(), height: z.number() })
            .strict()
            .optional(),
    })
    .strict()

const TimelinePostSchema = z
    .object({
        uri: z.string(),
        cid: z.string(),
        url: z.string(),
        indexedAt: z.string(),
        text: z.string(),
        facets: Common.CommonFacetsSchema.optional(),
        author: z
            .object({
                did: z.string(),
                handle: z.string(),
                displayName: z.string().optional(),
                avatar: z.string().optional(),
            })
            .strict(),
        images: z.array(
            z
                .object({
                    url: z.string(),
                    alt: z.string(),
                    cid: z.string(),
                })
                .strict(),
        ),
        video: TimelineVideoSchema.optional(),
        unsupportedVideo: TimelineVideoSchema.optional(),
        linkCard: z
            .object({
                uri: z.string(),
                title: z.string(),
                description: z.string(),
                domain: z.string(),
                thumb: z.string().optional(),
            })
            .strict()
            .optional(),
        selfLabels: z.array(z.string()).optional(),
        skyshareEntry: z
            .object({
                uri: z.string(),
                cid: z.string(),
                createdAt: z.string(),
                sourceUri: z.string(),
                sourceCid: z.string(),
                heading: z.string().optional(),
                caption: z.string().optional(),
                visualUrl: z.string().optional(),
                webUrl: z.string().optional(),
            })
            .strict()
            .optional(),
    })
    .strict()

export const ResponseBody200Schema = z
    .object({
        cursor: z.string().optional(),
        threads: z.array(
            z
                .object({
                    rootPost: TimelinePostSchema,
                    replies: z.array(TimelinePostSchema),
                })
                .strict(),
        ),
    })
    .strict()
export type ResponseBody200Type = z.infer<typeof ResponseBody200Schema>

export const operation: ZodOpenApiOperationObject = {
    operationId: "getEntries",
    summary: "Get own Bluesky posts with attached Skyshare entries",
    requestParams: {
        header: RequestHeaderSchema,
        query: QueryParamsSchema,
    },
    responses: {
        "200": {
            description: "Success",
            content: { "application/json": { schema: ResponseBody200Schema } },
        },
        ...Common.errorResponses(["400", "401", "429", "500"]),
    },
}
