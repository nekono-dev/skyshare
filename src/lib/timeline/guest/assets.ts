/** ゲスト表示で使う画像素材とサンプル Entry ページの URL を提供する。 */
import { siteOrigin } from "@/vars"

/** 作成済みリンクのカード画像と、その元になる投稿画像（OGP 取得ツールが読めるよう PNG にしている） */
export const SAMPLE_OG_IMAGE_PATH = "/materials/sample-og.png"
/** リンク未作成の投稿とスレッドで使う写真 */
export const SAMPLE_PHOTO_PATH = "/materials/sample-photo.png"

// 動画投稿のダミー。poster は静的画像、再生URLは実在しない（Timeline では再生しない）。
export const GUEST_VIDEO_POSTER_PATH = "/materials/sample-video-poster.png"
export const GUEST_VIDEO_PLAYLIST_URL =
    "https://video.bsky.app/watch/did%3Aplc%3Aguestdemo/bafkreiguestvideo/playlist.m3u8"

/**
 * ゲスト表示の「Entryを開く」から実際に遷移できるサンプル Entry ページ
 * （`src/pages/entries/sample.astro`）の URL。
 * ダミー Entry は実レコードを持たないため、すべてこのページへ遷移させる。
 */
export const GUEST_SAMPLE_ENTRY_PATH = `${siteOrigin}/entries/sample/`
