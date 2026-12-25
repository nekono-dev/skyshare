/** ゲスト表示で使う画像素材と Entry の模擬表示のパス を提供する。 */
/** 作成済みリンクのカード画像と、その元になる投稿画像（OGP 取得ツールが読めるよう PNG にしている） */
export const SAMPLE_OG_IMAGE_PATH = "/materials/sample-og.png"
/** リンク未作成の投稿とスレッドで使う写真 */
export const SAMPLE_PHOTO_PATH = "/materials/sample-photo.png"

// 動画投稿のダミー。poster は静的画像、再生URLは実在しない（Timeline では再生しない）。
export const GUEST_VIDEO_POSTER_PATH = "/materials/sample-video-poster.png"
export const GUEST_VIDEO_PLAYLIST_URL =
    "https://video.bsky.app/watch/did%3Aplc%3Aguestdemo/bafkreiguestvideo/playlist.m3u8"

/**
 * ゲスト表示の Entry を模擬表示するページ（`src/pages/entries/sample/`）のパスを作る。
 *
 * - 画面内のリンクにはこのパスを使い、表示中のサイトの中で開く。外部への共有には `siteOrigin` を付ける。
 *
 * Input:
 * - `rkey`: ダミー Entry のレコードキー
 *
 * 例:
 * - 入力: `"guestthread"` → 出力: `"/entries/sample/guestthread/"`
 */
export const guestEntryPath = (rkey: string): string =>
    `/entries/sample/${rkey}/`
