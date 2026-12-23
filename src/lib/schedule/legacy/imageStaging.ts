/** 旧方式の予約の画像を R2 から読み出し、削除する。読み出しは所有アカウントのキーに限る。 */
import type { R2Bucket } from "@/lib/platform/cfTypes"

/**
 * 画像を削除する。キーが空なら何もしない。
 *
 * Input: `bucket`、削除するキーの配列
 * Output: なし（R2 の失敗は例外として呼び出し側へ伝える）
 * Example: `await removeImages(r2, row.imageKeys)`
 */
export const removeImages = async (
    bucket: R2Bucket,
    keys: string[],
): Promise<void> => {
    if (keys.length === 0) return
    await bucket.delete(keys)
}

/**
 * 予約の画像を番号で読み出す。
 *
 * Input:
 * - `did`: 要求したアカウント。キーが `schedules/{did}/` で始まるときだけ読む
 * - `keys`: 予約の行の画像のキーの配列
 * - `index`: 画像の番号
 *
 * Output: バイト列と MIME。範囲外の番号・別アカウントのキー・存在しない画像は null
 *
 * Example: `await getImage(r2, did, ["schedules/did/s1/g1/0"], 0)` → `{ bytes, mime: "image/png" }`
 */
export const getImage = async (
    bucket: R2Bucket,
    did: string,
    keys: string[],
    index: number,
): Promise<{ bytes: ArrayBuffer; mime: string } | null> => {
    const key = Number.isInteger(index) ? keys[index] : undefined
    if (typeof key !== "string" || !key.startsWith(`schedules/${did}/`)) {
        return null
    }
    const object = await bucket.get(key)
    if (!object) return null
    return {
        bytes: await object.arrayBuffer(),
        mime: object.httpMetadata?.contentType || "application/octet-stream",
    }
}
