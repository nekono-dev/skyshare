/** 予約を D1 に保存・検索・更新するとき、所有アカウント DID を条件に含める。 */
import type { D1Database } from "@/lib/platform/cfTypes"
import type { ScheduleRow } from "@/lib/schedule/legacy/types"
import { changesOf, toScheduleRow, type DbRow } from "./rows"

/** 自分の予約を1件取得する。他のアカウントの予約は null になる（問い合わせ1回）。 */
export const getSchedule = async (
    db: D1Database,
    did: string,
    id: string,
): Promise<ScheduleRow | null> => {
    const row = await db
        .prepare("SELECT * FROM scheduled_posts WHERE did = ? AND id = ?")
        .bind(did, id)
        .first<DbRow>()
    return row ? toScheduleRow(row) : null
}

/** 自分の予約を実行時刻の昇順で一覧する。待機中は 3 件まで、失敗は 7 日で消えるため、続きは扱わない。 */
export const listSchedules = async (
    db: D1Database,
    did: string,
): Promise<ScheduleRow[]> => {
    const { results } = await db
        .prepare(
            `SELECT * FROM scheduled_posts WHERE did = ?
             ORDER BY run_at, id LIMIT 100`,
        )
        .bind(did)
        .all<DbRow>()
    return results.map(toScheduleRow)
}

/**
 * 自分の予約を削除し、削除した行を返す。
 * 実行中の予約は削除せず null を返す（実行を止めずに行が消えるのを防ぐ）。
 */
export const deleteSchedule = async (
    db: D1Database,
    did: string,
    id: string,
): Promise<ScheduleRow | null> => {
    const { results } = await db
        .prepare(
            `DELETE FROM scheduled_posts
             WHERE did = ? AND id = ? AND status != 'running' RETURNING *`,
        )
        .bind(did, id)
        .all<DbRow>()
    return results[0] ? toScheduleRow(results[0]) : null
}

/**
 * 行の `image_keys`（JSON 文字列）をキーの配列にする。壊れた値は空配列とみなす。
 *
 * Input: `'["schedules/d/s/g/0"]'` → Output: `["schedules/d/s/g/0"]`
 */
export const parseKeys = (imageKeys: string): string[] => {
    try {
        const keys: unknown = JSON.parse(imageKeys)
        return Array.isArray(keys)
            ? keys.filter((k): k is string => typeof k === "string")
            : []
    } catch {
        return []
    }
}
