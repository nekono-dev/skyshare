/** ゲスト表示で使う画像素材と Entry の模擬表示のパス を提供する。 */
/** 作成済みリンクのカード画像と、その元になる投稿画像（OGP 取得ツールが読めるよう PNG にしている） */
export const SAMPLE_OG_IMAGE_PATH = "/materials/sample-og.png"
/** リンク未作成のスレッドで使う写真 */
export const SAMPLE_PHOTO_PATH = "/materials/sample-photo.png"

// 動画投稿の素材。poster は動画の 1 コマ目と同じ絵で、動画は本物の投稿と同じ HLS 形式（6 秒・無音）で置く。
export const GUEST_VIDEO_POSTER_PATH = "/materials/sample-video-poster.png"
export const GUEST_VIDEO_PLAYLIST_URL = "/materials/sample-video/playlist.m3u8"
/** 動画投稿から作ったリンクのカード画像（本物と同じ位置に再生マークを重ねている） */
export const GUEST_VIDEO_OG_IMAGE_PATH = "/materials/sample-video-og.png"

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
