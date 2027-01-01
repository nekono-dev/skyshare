/** 旧方式の許可の途中の状態を後片付けする。 */
import type { D1Database } from "@/lib/platform/cfTypes"
import { changesOf } from "./rows"

/** 認可の開始から戻りまでに許す秒数（10分） */
export const OAUTH_STATE_TTL_SECONDS = 10 * 60

/** 期限を過ぎた認可の途中の状態を削除し、削除した件数を返す */
export const purgeOAuthStates = async (
    db: D1Database,
    now: number,
): Promise<number> => {
    const result = await db
        .prepare("DELETE FROM schedule_oauth_states WHERE created_at < ?")
        .bind(now - OAUTH_STATE_TTL_SECONDS)
        .run()
    return changesOf(result)
}
