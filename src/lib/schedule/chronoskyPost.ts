/** Skyshare の投稿フォームの内容と、Chronosky の予約の形を相互に変換する（副作用なし）。 */
import type { ResponseBody200Type as ScheduleDetail } from "@/lib/api/schema/v2/schedules/[id]/get"
import type { ScheduleListItemType } from "@/lib/api/schema/v2/schedules/get"
import { createExternalEmbed, createImageEmbed } from "@/lib/atproto/embed"
import {
    DEFAULT_POST_GATE_VALUE,
    buildThreadgateRecord,
    type PostGateValue,
} from "@/lib/atproto/gate"
import { CHRONOSKY_IMAGE_ORIGIN } from "@/lib/chronosky/service"
import type {
    ChronoskyBlob,
    ChronoskyPost,
    ChronoskyPostInput,
    ThreadgateRule,
} from "@/lib/chronosky/types"
import type { ScheduleRequestBody } from "./parseSchedule"
import { PREVIEW_LENGTH } from "./schedulePreview"

type RequestPost = ScheduleRequestBody["posts"][number]

const RULE = "app.bsky.feed.threadgate#"
const IMAGE_VIEW = "app.chronosky.schedule.listPosts#imageView"

/** 投稿に添付する画像を、送る順に返す（投稿の画像、またはリンクカードの画像） */
export const imagesOf = (post: RequestPost): Blob[] => {
    if ("images" in post && post.images?.length) return post.images
    if ("ogImage" in post && post.ogImage) return [post.ogImage]
    return []
}

/**
 * 1 投稿の入力を作る。
 *
 * Input: `blobs`（`imagesOf` の順に Chronosky へ送った画像の参照）
 * 例: `({ text: "a", selfLabels: "sexual" }, [])` → `{ text: "a", labels: { ..., values: [{ val: "sexual" }] } }`
 */
export const toChronoskyPost = (
    post: RequestPost,
    blobs: ChronoskyBlob[],
): ChronoskyPostInput => {
    const embed =
        "images" in post && post.images?.length
            ? createImageEmbed(blobs, post.imagesMeta)
            : "ogMeta" in post && post.ogMeta
              ? createExternalEmbed(post.ogMeta, blobs[0])
              : undefined
    return {
        text: post.text ?? "",
        ...(post.langs ? { langs: post.langs } : {}),
        ...(post.facets?.length ? { facets: post.facets } : {}),
        ...(embed ? { embed } : {}),
        ...(post.selfLabels
            ? {
                  labels: {
                      $type: "com.atproto.label.defs#selfLabels",
                      values: [{ val: post.selfLabels }],
                  },
              }
            : {}),
    }
}

/**
 * 返信と引用の制限を、予約全体の指定にする。誰でも返信できるときは `threadgateRules` を付けない。
 *
 * 例: 誰も返信できない・引用を許可 → `{ threadgateRules: [], disableQuotePosts: false }`
 */
export const toChronoskyGate = (
    gate: PostGateValue = DEFAULT_POST_GATE_VALUE,
): { threadgateRules?: ThreadgateRule[]; disableQuotePosts: boolean } => {
    const rules = buildThreadgateRecord("", gate, "")?.allow
    return {
        ...(rules ? { threadgateRules: rules as ThreadgateRule[] } : {}),
        disableQuotePosts: !gate.allowQuote,
    }
}

const toGate = (post: ChronoskyPost): PostGateValue => {
    const rules = post.threadgateRules
    const has = (name: string) =>
        rules?.some(rule => rule.$type === RULE + name) ?? false
    return {
        replyAudience: !rules
            ? "everyone"
            : rules.length === 0
              ? "nobody"
              : "custom",
        allowMentioned: has("mentionRule"),
        allowFollower: has("followerRule"),
        allowFollowing: has("followingRule"),
        listUris: (rules ?? []).flatMap(rule => (rule.list ? [rule.list] : [])),
        allowQuote: !post.postgateDisableEmbedding,
    }
}

/** スレッドの投稿を、投稿する順に並べる */
const threadOf = (post: ChronoskyPost): ChronoskyPost[] => [
    post,
    ...[...(post.children ?? [])].sort(
        (a, b) => (a.threadPosition ?? 0) - (b.threadPosition ?? 0),
    ),
]

const STATUS = {
    PENDING: "pending",
    EXECUTING: "running",
    FAILED: "failed",
} as const

/** 一覧に出す状態にする。公開済みと取り消し済みは null */
export const statusOf = (post: ChronoskyPost) =>
    post.status in STATUS ? STATUS[post.status as keyof typeof STATUS] : null

/** 失敗した予約の `lastError`。Chronosky の文は日本語に限られるため、分類だけを画面へ渡す */
export const CHRONOSKY_FAILURE = "ChronoskyFailed"

/** 一覧の 1 件にする。一覧に出さない状態は null */
export const toListItem = (
    post: ChronoskyPost,
): ScheduleListItemType | null => {
    const status = statusOf(post)
    if (!status) return null
    const thread = threadOf(post)
    return {
        id: post.id,
        source: "chronosky",
        runAt: new Date(post.scheduledAt).toISOString(),
        status,
        postCount: thread.length,
        preview: post.text.slice(0, PREVIEW_LENGTH),
        lastError: status === "failed" ? CHRONOSKY_FAILURE : null,
        thumbnailUrl:
            thread.find(p => p.embed?.images?.length)?.embed?.images?.[0]
                ?.thumb ?? null,
    }
}

/**
 * 予約の内容を、フォームへ書き戻せる形にする。
 *
 * Input: `did`（予約の持ち主。リンクカードの画像の URL を作るのに使う）
 * Output: フォームで表せない内容（引用・動画・画像のないリンクカード・複数のラベル）を含むときは null。
 * そのまま書き戻すと、保存したときに内容が失われるため。
 */
export const toScheduleDetail = (
    post: ChronoskyPost,
    status: "pending" | "failed",
    did: string,
): ScheduleDetail | null => {
    const imageUrls: string[] = []
    const addImage = (url: string): number =>
        imageUrls.push(
            `/v2/schedules/images/?${new URLSearchParams({ url })}`,
        ) - 1
    const gate = toGate(post)
    const posts: ScheduleDetail["posts"] = []
    for (const item of threadOf(post)) {
        const { embed } = item
        const labels = item.labels?.values ?? []
        if (labels.length > 1) return null
        const result: ScheduleDetail["posts"][number] = {
            text: item.text,
            ...(item.langs?.length ? { langs: item.langs } : {}),
            ...(labels[0] ? { selfLabels: labels[0].val } : {}),
            gate,
        }
        if (embed?.$type === IMAGE_VIEW) {
            const images = embed.images ?? []
            // 画像をすべて外した予約では、空の配列が返る
            if (images.length > 0) {
                result.images = images.map(image => addImage(image.fullsize))
                result.imagesMeta = images.map(image => ({ alt: image.alt }))
            }
        } else if (embed?.external?.thumb) {
            const { uri, title, description, thumb } = embed.external
            result.ogMeta = { url: uri, title, description }
            // リンクカードの画像は URL が返らず、送信時の置き場所に残る
            result.ogImage = addImage(
                `${CHRONOSKY_IMAGE_ORIGIN}/temp/uploads/${did}/${thumb.ref.$link}`,
            )
        } else if (embed) {
            return null
        }
        posts.push(result)
    }
    return {
        id: post.id,
        source: "chronosky",
        status,
        runAt: new Date(post.scheduledAt).toISOString(),
        posts,
        ...(post.replyTo ? { reply: post.replyTo } : {}),
        imageUrls,
    }
}
