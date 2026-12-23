/** Chronosky の API の、使う項目だけの型。正本は `https://api.chronosky.app/lexicons/<名前>`。 */
import type { BskyFacets, BskyReplyRef } from "@/lib/atproto/recordTypes"

export type ChronoskyBlob = {
    $type: "blob"
    ref: { $link: string }
    mimeType: string
    size: number
}

export type ChronoskyLabels = {
    $type: "com.atproto.label.defs#selfLabels"
    values: { val: string }[]
}

export type ThreadgateRule = { $type: string; list?: string }

/** `schedule.createPost` の `posts` の 1 件 */
export type ChronoskyPostInput = {
    text: string
    langs?: string[]
    facets?: BskyFacets
    embed?: unknown
    labels?: ChronoskyLabels
}

export type ChronoskyStatus =
    "PENDING" | "EXECUTING" | "COMPLETED" | "FAILED" | "CANCELLED"

/** 予約 1 件。`children` は `schedule.listPosts` の応答にだけ付く */
export type ChronoskyPost = {
    id: string
    text: string
    scheduledAt: string
    status: ChronoskyStatus
    langs?: string[]
    embed?: {
        $type?: string
        images?: {
            thumb: string
            fullsize: string
            alt: string
            cid?: string
        }[]
        external?: {
            uri: string
            title: string
            description: string
            thumb?: ChronoskyBlob
        }
    }
    replyTo?: BskyReplyRef
    children?: ChronoskyPost[]
    threadPosition?: number
    threadgateRules?: ThreadgateRule[]
    postgateDisableEmbedding?: boolean
    labels?: ChronoskyLabels
}
