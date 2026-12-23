/** 旧方式の予約の認証情報を暗号化して保管し、不要になったものを探す。 */
import type { D1Database } from "@/lib/platform/cfTypes"
import {
    decryptToken,
    encryptToken,
} from "@/lib/schedule/legacy/credentialCrypto"
import { changesOf } from "./rows"

/**
 * 認証情報（リフレッシュトークン）を暗号化して、アカウントごとに1件だけ保管する。
 *
 * Input:
 * - `opts.authorized`: 真なら新しく許可を得たものとして、許可の時刻を `now` にする
 *   （トークンの回転による保管し直しでは偽にし、許可の時刻を保つ）
 * Example: `await saveCredential(db, key, { did, service, token }, now, { authorized: true })`
 */
export const saveCredential = async (
    db: D1Database,
    secret: string,
    c: { did: string; service: string; token: string },
    now: number,
    opts: { authorized?: boolean } = {},
): Promise<void> => {
    const enc = await encryptToken(secret, c.did, c.token)
    await db
        .prepare(
            `INSERT INTO schedule_credentials
               (did, service, token_enc, updated_at, authorized_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (did) DO UPDATE SET
               service = excluded.service,
               token_enc = excluded.token_enc,
               updated_at = excluded.updated_at,
               authorized_at = CASE WHEN ? THEN excluded.authorized_at
                                    ELSE schedule_credentials.authorized_at END`,
        )
        .bind(c.did, c.service, enc, now, now, opts.authorized ? 1 : 0)
        .run()
}

/**
 * 保管した認証情報を復号して返す。無いときは null。
 * 復号に失敗したら例外を投げる。
 */
export const loadCredential = async (
    db: D1Database,
    secret: string,
    did: string,
): Promise<{ service: string; token: string } | null> => {
    const row = await db
        .prepare(
            "SELECT service, token_enc FROM schedule_credentials WHERE did = ?",
        )
        .bind(did)
        .first<{ service: string; token_enc: string }>()
    if (!row) return null
    return {
        service: row.service,
        token: await decryptToken(secret, did, row.token_enc),
    }
}

/**
 * 予約の有無によらず、アカウントの認証情報を削除する。
 * 不要になったときと、実行で認証の失効が分かったときに使う。
 *
 * Input: `did`
 * Output: なし
 * Example: `await deleteCredential(db, did)`
 */
export const deleteCredential = async (
    db: D1Database,
    did: string,
): Promise<void> => {
    await db
        .prepare("DELETE FROM schedule_credentials WHERE did = ?")
        .bind(did)
        .run()
}

/**
 * 待機中も実行中の予約もないアカウントを返す。新しい旧方式の予約は作れないため、その認証情報はもう使われない。
 *
 * Input: `limit`（一度に返す最大の件数）
 */
export const listUnneededCredentials = async (
    db: D1Database,
    limit: number,
): Promise<string[]> => {
    const { results } = await db
        .prepare(
            `SELECT did FROM schedule_credentials WHERE NOT EXISTS (
                SELECT 1 FROM scheduled_posts
                WHERE scheduled_posts.did = schedule_credentials.did
                  AND status IN ('pending', 'running')
             ) ORDER BY updated_at LIMIT ?`,
        )
        .bind(limit)
        .all<{ did: string }>()
    return results.map(row => row.did)
}
