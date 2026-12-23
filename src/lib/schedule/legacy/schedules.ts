/**
 * 旧方式（Skyshare が D1・R2・Cron で投稿する方式）の予約の、一覧・取得・取り消しを扱う。
 *
 * - 新しい予約と編集は受け付けない。残っている予約がなくなったら、このフォルダごと撤去する。
 */
import type { ResponseBody200Type as ScheduleDetail } from "@/lib/api/schema/v2/schedules/[id]/get"
import type { ScheduleListItemType } from "@/lib/api/schema/v2/schedules/get"
import type { ScheduleOutcome } from "@/lib/schedule/scheduleResponse"
import { PREVIEW_LENGTH } from "@/lib/schedule/schedulePreview"
import { getScheduleEnv } from "./env"
import { firstImageIndex } from "./firstImageIndex"
import { getImage, removeImages } from "./imageStaging"
import { deleteSchedule, getSchedule, listSchedules, parseKeys } from "./store"
import type { StoredPayload } from "./storedPayload"
import type { ScheduleRow } from "./types"

const toIso = (epochSeconds: number): string =>
    new Date(epochSeconds * 1000).toISOString()

const imageUrl = (id: string, index: number): string =>
    `/v2/schedules/${id}/images/${index}/`

/** 保管した本文を読む。壊れていれば null */
const readPayload = (row: ScheduleRow): StoredPayload | null => {
    try {
        return JSON.parse(row.payload) as StoredPayload
    } catch {
        return null
    }
}

/** 自分の旧方式の予約を一覧する。壊れた本文は空の表示にする */
export const listLegacySchedules = async (
    did: string,
): Promise<ScheduleListItemType[]> => {
    const env = await getScheduleEnv()
    return (await listSchedules(env.DB, did)).map(row => {
        const payload = readPayload(row) ?? { posts: [] }
        const index = firstImageIndex(payload)
        return {
            id: row.id,
            source: "legacy",
            runAt: toIso(row.runAt),
            status: row.status,
            postCount: payload.posts.length,
            preview: (payload.posts[0]?.text ?? "").slice(0, PREVIEW_LENGTH),
            lastError: row.lastError,
            // 実行中の予約の画像は取得できない
            thumbnailUrl:
                index === null || row.status === "running"
                    ? null
                    : imageUrl(row.id, index),
        }
    })
}

/** 待機中か失敗の予約の行を取得する。対象が無ければ 404、実行中は 409 */
const findReadable = async (
    did: string,
    id: string,
): Promise<ScheduleOutcome<ScheduleRow & { status: "pending" | "failed" }>> => {
    const env = await getScheduleEnv()
    const row = await getSchedule(env.DB, did, id)
    if (!row) return { ok: false, status: 404 }
    const { status } = row
    if (status === "running") {
        return { ok: false, status: 409, code: "ScheduleRunning" }
    }
    return { ok: true, value: { ...row, status } }
}

/** 予約の内容を、フォームへ書き戻せる形で返す */
export const getLegacySchedule = async (
    did: string,
    id: string,
): Promise<ScheduleOutcome<ScheduleDetail>> => {
    const found = await findReadable(did, id)
    if (!found.ok) return found
    const row = found.value
    const payload = readPayload(row)
    if (!payload) return { ok: false, status: 500 }
    return {
        ok: true,
        value: {
            id: row.id,
            source: "legacy",
            status: row.status,
            runAt: toIso(row.runAt),
            // 作成時に検証した値なので、型だけを合わせる。facets は送信の直前に作り直す
            posts: payload.posts.map(({ facets: _facets, ...post }) => post),
            imageUrls: parseKeys(row.imageKeys).map((_, index) =>
                imageUrl(row.id, index),
            ),
            ...(payload.visual === undefined ? {} : { visual: payload.visual }),
        } as ScheduleDetail,
    }
}

/** 予約の画像を番号で取得する */
export const getLegacyScheduleImage = async (input: {
    did: string
    id: string
    index: number
}): Promise<ScheduleOutcome<{ bytes: ArrayBuffer; mime: string }>> => {
    const found = await findReadable(input.did, input.id)
    if (!found.ok) return found
    const env = await getScheduleEnv()
    const image = await getImage(
        env.SCHEDULE_IMAGES,
        input.did,
        parseKeys(found.value.imageKeys),
        input.index,
    )
    return image ? { ok: true, value: image } : { ok: false, status: 404 }
}

/** 待機中の予約を取り消す。失敗の予約は履歴を削除する。画像の後始末の失敗は記録だけする */
export const cancelLegacySchedule = async (
    did: string,
    id: string,
): Promise<ScheduleOutcome<void>> => {
    const found = await findReadable(did, id)
    if (!found.ok) return found
    const env = await getScheduleEnv()
    // 確認と削除の間に実行が始まった場合は、削除せず null が返る
    const deleted = await deleteSchedule(env.DB, did, id)
    if (!deleted) return { ok: false, status: 409, code: "ScheduleRunning" }
    try {
        await removeImages(env.SCHEDULE_IMAGES, parseKeys(deleted.imageKeys))
    } catch {
        console.error("cancelLegacySchedule: removeImages failed")
    }
    return { ok: true, value: undefined }
}
