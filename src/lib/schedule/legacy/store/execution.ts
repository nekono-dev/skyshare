/** 予約実行の状態遷移と進捗・履歴の保管を行う。 */
import type { D1Database } from "@/lib/platform/cfTypes"
import {
    CLAIM_LIMIT,
    type Progress,
    type ScheduleRow,
} from "@/lib/schedule/legacy/types"
import { changesOf, toScheduleRow, type DbRow } from "./rows"

/**
 * 実行時刻が到来した待機中の予約を、実行時刻の早い順に最大 limit 件、実行中にして返す。
 * 取り出しと遷移を1文で行うため、同じ予約を2回取り出すことはない。
 * limit は CLAIM_LIMIT を超えても CLAIM_LIMIT に丸める。
 */
export const claimDueSchedules = async (
    db: D1Database,
    now: number,
    limit: number,
): Promise<ScheduleRow[]> => {
    const n = Math.max(0, Math.min(limit, CLAIM_LIMIT))
    if (n === 0) return []
    const { results } = await db
        .prepare(
            `UPDATE scheduled_posts SET status = 'running', updated_at = ?
             WHERE id IN (
               SELECT id FROM scheduled_posts
               WHERE status = 'pending' AND run_at <= ?
               ORDER BY run_at, id LIMIT ?
             ) RETURNING *`,
        )
        .bind(now, now, n)
        .all<DbRow>()
    return results
        .map(toScheduleRow)
        .sort((a, b) => a.runAt - b.runAt || a.id.localeCompare(b.id))
}

/**
 * 定期実行の最初に、取り出す予約と回収する予約があるかを読み取りだけの1文で調べる。
 *
 * 処理の趣旨:
 * - D1 は、条件に合う行が無く何も変えない UPDATE でも数行を読んだと数える（開発環境の計測で 3〜5 行）。
 *   読み取りだけの SELECT なら約 1 行で済むため、予約が無い毎分の実行では UPDATE を流さない。
 * - 並びは実行時刻だけで決める。`id` でも並べると索引の外で並べ替えが要り、読む行が増える。
 *   同じ実行時刻の予約の間の順は、取り出しの結果に影響しない（どれも同じ回に実行される）。
 *
 * Input:
 * - `now`: 現在時刻（UNIX 秒）
 * - `staleSeconds`: 実行中のまま更新が無いと止まったとみなす秒数
 * - `limit`: 取り出す予約の最大件数（CLAIM_LIMIT に丸める）
 *
 * Output: `{ dueIds, hasStale }`。`dueIds` は時刻の来た待機中の予約の識別子（実行時刻の早い順）
 *
 * Example: 予約が無ければ `{ dueIds: [], hasStale: false }`
 */
export const findRunnable = async (
    db: D1Database,
    now: number,
    staleSeconds: number,
    limit: number,
): Promise<{ dueIds: string[]; hasStale: boolean }> => {
    const n = Math.max(0, Math.min(limit, CLAIM_LIMIT))
    const { results } = await db
        .prepare(
            `SELECT id, status FROM (
               SELECT id, status FROM scheduled_posts
               WHERE status = 'pending' AND run_at <= ?
               ORDER BY run_at LIMIT ?
             )
             UNION ALL
             SELECT id, status FROM (
               SELECT id, status FROM scheduled_posts
               WHERE status = 'running' AND updated_at < ?
               LIMIT 1
             )`,
        )
        .bind(now, n, now - staleSeconds)
        .all<{ id: string; status: string }>()
    return {
        dueIds: results.filter(r => r.status === "pending").map(r => r.id),
        hasStale: results.some(r => r.status === "running"),
    }
}

/**
 * 指定した待機中の予約を実行中にして、実行時刻の早い順に返す。
 * 待機中の行だけを変えるため、調べてから取り出すまでに別の実行が取り出した予約は返らない。
 *
 * Input: `ids`（`findRunnable` の `dueIds`）、`now`（UNIX 秒）
 * Output: 実行中にした予約の配列。`ids` が空なら D1 に問い合わせず空配列
 */
export const claimSchedulesByIds = async (
    db: D1Database,
    ids: string[],
    now: number,
): Promise<ScheduleRow[]> => {
    const target = ids.slice(0, CLAIM_LIMIT)
    if (target.length === 0) return []
    const { results } = await db
        .prepare(
            `UPDATE scheduled_posts SET status = 'running', updated_at = ?
             WHERE status = 'pending'
               AND id IN (${target.map(() => "?").join(", ")})
             RETURNING *`,
        )
        .bind(now, ...target)
        .all<DbRow>()
    return results
        .map(toScheduleRow)
        .sort((a, b) => a.runAt - b.runAt || a.id.localeCompare(b.id))
}

/**
 * 実行中の予約の進捗を保存する。実行中でなければ更新せず false を返す
 * （別の実行に回収された予約への書き込みを防ぐ）。
 */
export const saveProgress = async (
    db: D1Database,
    id: string,
    progress: Progress,
    now: number,
    attempts?: number,
): Promise<boolean> => {
    const result = await db
        .prepare(
            `UPDATE scheduled_posts
             SET progress = ?, attempts = COALESCE(?, attempts), updated_at = ?
             WHERE id = ? AND status = 'running'`,
        )
        .bind(JSON.stringify(progress), attempts ?? null, now, id)
        .run()
    return changesOf(result) > 0
}

/**
 * 実行中の予約を、進捗を保ったまま待機中へ戻す。
 * countAttempt が真のときだけ再試行の回数を1増やす。
 */
export const releaseSchedule = async (
    db: D1Database,
    id: string,
    countAttempt: boolean,
    now: number,
): Promise<void> => {
    await db
        .prepare(
            `UPDATE scheduled_posts
             SET status = 'pending', attempts = attempts + ?, updated_at = ?
             WHERE id = ? AND status = 'running'`,
        )
        .bind(countAttempt ? 1 : 0, now, id)
        .run()
}

/**
 * 実行中の予約を失敗として終了する。
 * 失敗の予約は、利用者がフォームへ書き戻せるよう内容と画像を残す（履歴の保持期間で削除する）。
 */
export const failSchedule = async (
    db: D1Database,
    id: string,
    lastError: string,
    now: number,
): Promise<void> => {
    await db
        .prepare(
            `UPDATE scheduled_posts
             SET status = 'failed', last_error = ?, updated_at = ?, finished_at = ?
             WHERE id = ? AND status = 'running'`,
        )
        .bind(lastError, now, now, id)
        .run()
}

/**
 * 実行中の予約を、投稿を終えたものとして削除する。
 * 成功した予約は履歴に残さない。実行中でなければ（別の実行に回収された）何もしない。
 */
export const completeSchedule = async (
    db: D1Database,
    id: string,
): Promise<void> => {
    await db
        .prepare(
            "DELETE FROM scheduled_posts WHERE id = ? AND status = 'running'",
        )
        .bind(id)
        .run()
}

/**
 * 実行中のまま staleSeconds より長く更新のない予約を待機中へ戻す。
 * 戻した予約は再試行の回数を1増やす。戻した件数を返す。
 */
export const requeueStale = async (
    db: D1Database,
    now: number,
    staleSeconds: number,
): Promise<number> => {
    const result = await db
        .prepare(
            `UPDATE scheduled_posts
             SET status = 'pending', attempts = attempts + 1, updated_at = ?
             WHERE status = 'running' AND updated_at < ?`,
        )
        .bind(now, now - staleSeconds)
        .run()
    return changesOf(result)
}

/**
 * 失敗から retentionSeconds を過ぎた予約を削除し、削除した行を返す。
 * 呼び出し側は、返った行の画像のキーが残っていれば画像を削除する。
 */
export const purgeFinished = async (
    db: D1Database,
    now: number,
    retentionSeconds: number,
): Promise<ScheduleRow[]> => {
    const { results } = await db
        .prepare(
            `DELETE FROM scheduled_posts
             WHERE status = 'failed' AND finished_at < ?
             RETURNING *`,
        )
        .bind(now - retentionSeconds)
        .all<DbRow>()
    return results.map(toScheduleRow)
}

export const STALE_SECONDS = 600
export const FINISHED_RETENTION_SECONDS = 7 * 24 * 60 * 60
