/**
 * Chronosky の予約の作成・一覧・取得・置き換え・取り消しを行う。
 *
 * - 予約の内容は Skyshare に保管せず、そのつど Chronosky から取得する。
 * - 本文とトークンはログに出さない。
 */
import type { ResponseBody200Type as ScheduleDetail } from "@/lib/api/schema/v2/schedules/[id]/get"
import type { ScheduleListItemType } from "@/lib/api/schema/v2/schedules/get"
import { callChronosky, type ChronoskyAgent } from "@/lib/chronosky/client"
import { CHRONOSKY_IMAGE_ORIGIN } from "@/lib/chronosky/service"
import type {
    ChronoskyBlob,
    ChronoskyPost,
    ChronoskyStatus,
} from "@/lib/chronosky/types"
import {
    connectionStateOf,
    getChronoskyConnection,
    type ChronoskyConnectionState,
} from "./chronoskyConnection"
import {
    imagesOf,
    statusOf,
    toChronoskyGate,
    toChronoskyPost,
    toListItem,
    toScheduleDetail,
} from "./chronoskyPost"
import type { ScheduleRequestBody } from "./parseSchedule"
import type { ScheduleOutcome } from "./scheduleResponse"

type Failure = Extract<ScheduleOutcome<unknown>, { ok: false }>

/** 予約 1 件の画像の合計の上限。要求の全体を Worker のメモリに置くため、上限を設ける */
export const MAX_IMAGE_BYTES_PER_SCHEDULE = 10 * 1000 * 1000
/** 予約 1 件の画像の枚数の上限。1 枚ごとに通信するため、Worker の 1 要求あたりの通信回数に収める */
export const MAX_IMAGES_PER_SCHEDULE = 35
/** 失敗した予約を一覧に出す期間（7日） */
export const FAILED_VISIBLE_MS = 7 * 24 * 60 * 60 * 1000

const PAGE_SIZE = 100
const MAX_PAGES = 5

/**
 * Chronosky のエラーを、応答の状態と識別子に変換する。
 *
 * 例: `"SLOT_OCCUPIED_BY_POST"` → `{ ok: false, status: 409, code: "ScheduleSlotTaken" }`
 */
export const failureOf = (error: string): Failure => {
    switch (error) {
        case "SCHEDULE_INTERVAL_VIOLATED":
        case "SLOT_OCCUPIED_BY_POST":
            return { ok: false, status: 409, code: "ScheduleSlotTaken" }
        case "SCHEDULE_TOO_SOON":
            return { ok: false, status: 400, code: "ScheduleTooSoon" }
        case "PostNotFound":
            return { ok: false, status: 404 }
        case "PostNotPending":
            return { ok: false, status: 409, code: "ScheduleRunning" }
        case "InvalidRequest":
        case "BlobTooLarge":
        case "InvalidContentType":
            return { ok: false, status: 400 }
    }
    // 件数の確認の後に、ほかの画面から上限まで予約されたとき
    if (error.includes("LIMIT")) return { ok: false, status: 429 }
    switch (connectionStateOf(error)) {
        case "permissionRequired":
            return {
                ok: false,
                status: 409,
                code: "ChronoskyPermissionRequired",
            }
        case "signupRequired":
            return { ok: false, status: 409, code: "ChronoskySignupRequired" }
        default:
            return { ok: false, status: 503, code: "ChronoskyUnavailable" }
    }
}

/** 指定した状態の予約をすべて取得する */
const fetchPosts = async (
    agent: ChronoskyAgent,
    status: ChronoskyStatus,
): Promise<
    { ok: true; value: ChronoskyPost[] } | { ok: false; error: string }
> => {
    const posts: ChronoskyPost[] = []
    for (let page = 1; page <= MAX_PAGES; page++) {
        const result = await callChronosky<{ posts: ChronoskyPost[] }>(
            agent,
            "schedule.listPosts",
            {
                query: {
                    status,
                    page: String(page),
                    limit: String(PAGE_SIZE),
                },
            },
        )
        if (!result.ok) return result
        posts.push(...result.value.posts)
        if (result.value.posts.length < PAGE_SIZE) break
    }
    return { ok: true, value: posts }
}

/**
 * 待機中・投稿中・最近失敗した予約を一覧する。公開済みは出さない。
 *
 * Output: 予約と接続の状態。取得できなければ予約は空で、状態が理由を示す
 */
export const listChronoskySchedules = async (
    agent: ChronoskyAgent,
    now: number,
): Promise<{
    items: ScheduleListItemType[]
    connection: ChronoskyConnectionState
}> => {
    const results = await Promise.all(
        (["PENDING", "EXECUTING", "FAILED"] as const).map(status =>
            fetchPosts(agent, status),
        ),
    )
    const posts: ChronoskyPost[] = []
    for (const result of results) {
        if (!result.ok) {
            return { items: [], connection: connectionStateOf(result.error) }
        }
        posts.push(...result.value)
    }
    // 取得の間に状態が変わると、同じ予約が 2 回現れることがある
    const unique = [...new Map(posts.map(post => [post.id, post])).values()]
    return {
        items: unique
            .filter(
                post =>
                    post.status !== "FAILED" ||
                    Date.parse(post.scheduledAt) > now - FAILED_VISIBLE_MS,
            )
            .flatMap(post => toListItem(post) ?? []),
        connection: "ready",
    }
}

/**
 * 待機中か失敗の予約の内容を取得する。
 *
 * スレッドの 2 件目以降は一覧の応答にしか含まれないため、一覧から探す。
 */
export const getChronoskySchedule = async (
    agent: ChronoskyAgent,
    did: string,
    id: string,
): Promise<ScheduleOutcome<ScheduleDetail>> => {
    for (const status of ["PENDING", "FAILED", "EXECUTING"] as const) {
        const result = await fetchPosts(agent, status)
        if (!result.ok) return failureOf(result.error)
        const post = result.value.find(p => p.id === id)
        if (!post) continue
        const state = statusOf(post)
        if (state !== "pending" && state !== "failed") {
            return failureOf("PostNotPending")
        }
        const detail = toScheduleDetail(post, state, did)
        return detail
            ? { ok: true, value: detail }
            : { ok: false, status: 409, code: "ScheduleUnsupportedContent" }
    }
    return { ok: false, status: 404 }
}

/** 待機中の予約を取り消す。失敗した予約は Chronosky が削除を受け付けない */
export const cancelChronoskySchedule = async (
    agent: ChronoskyAgent,
    id: string,
): Promise<ScheduleOutcome<void>> => {
    const result = await callChronosky(agent, "schedule.deletePost", {
        method: "POST",
        body: { id },
    })
    return result.ok ? { ok: true, value: undefined } : failureOf(result.error)
}

/**
 * 予約を登録する前に、プランの制限を確かめて画像を送り、登録の入力を作る。
 *
 * Input: `replacing`（既にある予約の置き換えなら真。件数の上限は確かめない）
 */
const prepare = async (
    agent: ChronoskyAgent,
    body: ScheduleRequestBody,
    now: number,
    replacing: boolean,
): Promise<ScheduleOutcome<Record<string, unknown>>> => {
    const images = body.posts.flatMap(imagesOf)
    if (
        images.length > MAX_IMAGES_PER_SCHEDULE ||
        images.reduce((sum, image) => sum + image.size, 0) >
            MAX_IMAGE_BYTES_PER_SCHEDULE
    ) {
        return { ok: false, status: 400, code: "ScheduleImagesTooLarge" }
    }

    const connection = await getChronoskyConnection(agent)
    if (connection.state !== "ready") return failureOf(connection.code)
    const { limits, usage } = connection
    // Chronosky は上限を超えるスレッドも受け付けるため、ここで確かめる
    if (body.posts.length > (limits.maxThreadPosts ?? Infinity)) {
        return { ok: false, status: 400, code: "ScheduleThreadTooLong" }
    }
    if (body.posts.some(p => imagesOf(p).length > limits.maxImagesPerPost)) {
        return { ok: false, status: 400, code: "ScheduleImagesTooLarge" }
    }
    if (
        Date.parse(body.runAt) >
        now + limits.maxScheduleDays * 24 * 60 * 60 * 1000
    ) {
        return { ok: false, status: 400, code: "ScheduleTooLate" }
    }
    if (!replacing && usage.pending >= (limits.maxPending ?? Infinity)) {
        return { ok: false, status: 429, code: "SchedulePendingLimit" }
    }
    if (!replacing && usage.monthly >= (limits.maxMonthly ?? Infinity)) {
        return { ok: false, status: 429, code: "ScheduleMonthlyLimit" }
    }

    const uploads = await Promise.all(
        images.map(image =>
            callChronosky<{ blob: ChronoskyBlob }>(agent, "media.uploadBlob", {
                method: "POST",
                body: image,
            }),
        ),
    )
    const blobs: ChronoskyBlob[] = []
    for (const upload of uploads) {
        if (!upload.ok) return failureOf(upload.error)
        blobs.push(upload.value.blob)
    }
    return {
        ok: true,
        value: {
            posts: body.posts.map(post =>
                toChronoskyPost(post, blobs.splice(0, imagesOf(post).length)),
            ),
            scheduledAt: new Date(body.runAt).toISOString(),
            ...toChronoskyGate(body.posts[0]!.gate),
            ...(body.reply ? { replyTo: body.reply } : {}),
        },
    }
}

const submit = async (
    agent: ChronoskyAgent,
    input: Record<string, unknown>,
): Promise<ScheduleOutcome<{ id: string; runAt: string }>> => {
    const result = await callChronosky<{ id: string; scheduledAt: string }>(
        agent,
        "schedule.createPost",
        { method: "POST", body: input },
    )
    if (!result.ok) return failureOf(result.error)
    const { id, scheduledAt } = result.value
    return {
        ok: true,
        value: { id, runAt: new Date(scheduledAt).toISOString() },
    }
}

/** 予約を作成する。`now` は UNIX ミリ秒 */
export const createChronoskySchedule = async (
    agent: ChronoskyAgent,
    body: ScheduleRequestBody,
    now: number,
): Promise<ScheduleOutcome<{ id: string; runAt: string }>> => {
    const prepared = await prepare(agent, body, now, false)
    return prepared.ok ? submit(agent, prepared.value) : prepared
}

/**
 * 待機中の予約を置き換える。
 *
 * Chronosky の更新の API は、投稿の件数の変更・5 枚以上の画像・制限やラベルの解除などができないため、
 * 元の予約を取り消して作り直す（取り消した予約は、月間の件数に数えられない）。
 *
 * 失敗しやすい処理（画像の送信と新しい日時の確認）を、元の予約を取り消す前に終える。
 * それでも作り直しに失敗したときは `ScheduleNotRecreated` を返し、画面が入力を残して再送を促す。
 */
export const replaceChronoskySchedule = async (
    agent: ChronoskyAgent,
    id: string,
    body: ScheduleRequestBody,
    now: number,
): Promise<ScheduleOutcome<{ id: string; runAt: string }>> => {
    const current = await callChronosky<{ post: ChronoskyPost }>(
        agent,
        "schedule.getPost",
        { query: { id } },
    )
    if (!current.ok) return failureOf(current.error)
    const { post } = current.value
    if (post.status !== "PENDING") return failureOf("PostNotPending")

    const prepared = await prepare(
        agent,
        { ...body, reply: body.reply ?? post.replyTo },
        now,
        true,
    )
    if (!prepared.ok) return prepared

    const { scheduledAt } = prepared.value
    if (Date.parse(post.scheduledAt) !== Date.parse(body.runAt)) {
        const moved = await callChronosky(agent, "schedule.updatePost", {
            method: "POST",
            body: { id, scheduledAt },
        })
        if (!moved.ok) return failureOf(moved.error)
    }
    const cancelled = await cancelChronoskySchedule(agent, id)
    if (!cancelled.ok) return cancelled
    const created = await submit(agent, prepared.value)
    return created.ok
        ? created
        : { ok: false, status: 500, code: "ScheduleNotRecreated" }
}

/**
 * 自分が予約に添付した画像を、Chronosky の配信元から取得する。
 *
 * ほかのサイトやほかのアカウントの画像の中継に使われないよう、配信元と、パスに含まれるアカウントを確かめる。
 */
export const fetchChronoskyImage = async (
    did: string,
    url: string,
    fetchImpl: typeof fetch = fetch,
): Promise<ScheduleOutcome<Response>> => {
    const { origin, pathname } = new URL(url)
    if (
        origin !== CHRONOSKY_IMAGE_ORIGIN ||
        !pathname.split("/").includes(did)
    ) {
        return { ok: false, status: 400 }
    }
    try {
        const res = await fetchImpl(`${origin}${pathname}`, {
            redirect: "manual",
        })
        const type = res.headers.get("content-type") ?? ""
        if (res.ok && type.startsWith("image/")) return { ok: true, value: res }
        return { ok: false, status: res.status === 404 ? 404 : 503 }
    } catch {
        return { ok: false, status: 503 }
    }
}
