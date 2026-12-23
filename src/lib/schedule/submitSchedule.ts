/** 投稿フォームから予約を作成・編集・取消し、編集用の内容を取得する。 */
import {
    createSchedule,
    deleteSchedule,
    getSchedule,
    updateSchedule,
} from "@/client/openapi/client"
import type {
    CreateScheduleBody,
    ScheduleDetail,
    UpdateScheduleBody,
} from "@/client/openapi/model"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { toRunAtIso } from "./runAtInput"
import { scheduleErrorKey } from "./scheduleErrorKey"

type Result = { ok: true } | { ok: false; messageKey: PlainMessageKey }

/** 応答の本文から `error` の識別子を取り出す（無ければ undefined） */
const errorCodeOf = (data: unknown): string | undefined =>
    data && typeof data === "object" && "error" in data
        ? String((data as { error?: unknown }).error ?? "") || undefined
        : undefined

/**
 * 予約を作成または置き換える。
 *
 * Input:
 * - `target`: 新規の予約（`create`）か、編集中の予約（`update`）と実行日時
 * - `body`: 投稿の作成と同じ組み立ての本文（`runAt` を除く）
 *
 * Output: 成功は `{ ok: true }`、失敗は文言キー。通信の失敗は `error.network`
 *
 * Example: `await submitSchedule({ kind: "create", runAt }, body)`
 */
export const submitSchedule = async (
    target:
        | { kind: "create"; runAt: Date }
        | { kind: "update"; id: string; runAt: Date },
    body: Omit<CreateScheduleBody, "runAt">,
): Promise<Result> => {
    try {
        const runAt = toRunAtIso(target.runAt)
        const res =
            target.kind === "create"
                ? await createSchedule({ ...body, runAt } as CreateScheduleBody)
                : await updateSchedule(target.id, {
                      ...body,
                      runAt,
                  } as UpdateScheduleBody)
        if (res.status === 200) return { ok: true }
        return {
            ok: false,
            messageKey: scheduleErrorKey(res.status, errorCodeOf(res.data)),
        }
    } catch {
        console.error("submitSchedule: request failed")
        return { ok: false, messageKey: "error.network" }
    }
}

/**
 * 待機中の予約を取り消す。
 *
 * Example: `await cancelSchedule("s1")` → `{ ok: true }`
 */
export const cancelSchedule = async (id: string): Promise<Result> => {
    try {
        const res = await deleteSchedule(id)
        if (res.status === 200) return { ok: true }
        return {
            ok: false,
            messageKey: scheduleErrorKey(res.status, errorCodeOf(res.data)),
        }
    } catch {
        console.error("cancelSchedule: request failed")
        return { ok: false, messageKey: "error.network" }
    }
}

/**
 * 編集のために、予約の内容と画像を取得する。
 *
 * Output:
 * - 成功: `{ ok: true, runAt, detail, images }`。`images[n]` は番号 n の画像
 * - 失敗: 文言キー（実行が始まった予約は `schedule.error.running`、終了・削除済みは `schedule.error.notFound`）
 *
 * Example: `const loaded = await fetchScheduleForEdit("s1")`
 */
export const fetchScheduleForEdit = async (
    id: string,
): Promise<
    | { ok: true; runAt: Date; detail: ScheduleDetail; images: Blob[] }
    | { ok: false; messageKey: PlainMessageKey }
> => {
    try {
        const res = await getSchedule(id)
        if (res.status !== 200) {
            return {
                ok: false,
                messageKey: scheduleErrorKey(res.status, errorCodeOf(res.data)),
            }
        }
        const detail = res.data
        const images: Blob[] = []
        for (const image of await Promise.all(
            detail.imageUrls.map(async url => {
                const imageRes = await fetch(url)
                return imageRes.ok ? imageRes.blob() : imageRes.status
            }),
        )) {
            if (typeof image === "number") {
                return {
                    ok: false,
                    messageKey:
                        image === 404
                            ? "schedule.error.imageMissing"
                            : scheduleErrorKey(image),
                }
            }
            images.push(image)
        }
        return { ok: true, runAt: new Date(detail.runAt), detail, images }
    } catch {
        console.error("fetchScheduleForEdit: request failed")
        return { ok: false, messageKey: "error.network" }
    }
}
