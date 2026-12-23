/**
 * Chronosky（Bluesky の予約投稿サービス）の宛先と、呼び出しに要る権限を定義する。
 *
 * - OAuth のクライアント情報と API の呼び出しの両方から使うため、他のモジュールに依存しない。
 * - `aud` の `#` は、権限の文字列の中では `%23` と書き、ヘッダーの値では書き換えない。
 */

/** 利用者が登録とスケジューラの認可を行うページ */
export const CHRONOSKY_URL = "https://chronosky.app/"

/** 予約した画像の配信元。この下の `{did}/{cid}` で、認証なしで取得できる */
export const CHRONOSKY_IMAGE_BASE = "https://cdn.chronosky.app/temp/uploads"

/** PDS に転送先を伝えるヘッダーの値 */
export const CHRONOSKY_PROXY = "did:web:api.chronosky.app#scheduler_api"

/** Chronosky の予約の操作をまとめた権限と、添付画像の送信の権限 */
export const CHRONOSKY_SCOPE =
    "include:app.chronosky.authClient?aud=did:web:api.chronosky.app%23scheduler_api blob:image/*"
