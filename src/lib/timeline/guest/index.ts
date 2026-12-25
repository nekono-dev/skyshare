/**
 * ログイン不要のゲスト表示で使うスレッド・Entry の固定データを、表示言語ごとに提供する。
 * 実際の Bluesky API に接続せず、利用者に機能を紹介するデータを返す。
 * SSR と CSR の描画を一致させるため、日時などの値は固定している。
 */
import { parseAtUri } from "@/lib/atproto/atUri"
import type { Locale } from "@/lib/i18n/locale"
import type { Translator } from "@/lib/i18n/translate"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import type { EntryDeleteScope } from "@/lib/timeline/resolveEntryDeleteScope"
import { buildGuestDeleteScopes, buildGuestEntries } from "./entries"
import { buildGuestSamples, type GuestSample } from "./posts"

export { SAMPLE_OG_IMAGE_PATH, guestEntryPath } from "./assets"

type GuestDummyData = {
    samples: GuestSample[]
    threads: ThreadGroup[]
    entries: TimelineSkyshareEntry[]
    deleteScopes: Record<string, EntryDeleteScope>
}

/**
 * ゲスト表示用データを、指定言語の文言で組み立てる。
 *
 * SSR と CSR で同じ HTML にするため、実行時刻に依存する値を使わない。
 *
 * Input:
 * - `t`: 表示言語の翻訳関数
 *
 * Output:
 * - サンプル・スレッド・Entry・削除範囲判定テーブルの一式
 */
const buildGuestDummyData = (t: Translator["t"]): GuestDummyData => {
    const samples = buildGuestSamples(t)
    const threads = samples.map(({ thread }) => thread)
    return {
        samples,
        threads,
        entries: buildGuestEntries(threads),
        deleteScopes: buildGuestDeleteScopes(threads),
    }
}

// 言語ごとの組み立て結果を使い回す（内容は言語のみに依存する固定データのため、
// モジュール共有しても Workers のリクエスト間で状態が混ざることはない）。
const cache = new Map<Locale, GuestDummyData>()

/**
 * 指定言語のゲスト表示用データを返す（言語ごとに初回のみ組み立てる）。
 *
 * Input:
 * - `translator`: 表示言語の翻訳関数
 *
 * Output:
 * - ゲスト表示用データの一式
 */
export const getGuestDummyData = (translator: Translator): GuestDummyData => {
    const cached = cache.get(translator.locale)
    if (cached) return cached
    const built = buildGuestDummyData(translator.t)
    cache.set(translator.locale, built)
    return built
}

/**
 * Entry のレコードキーから、模擬表示するサンプルを探す。
 *
 * Input:
 * - `translator`: 表示言語の翻訳関数
 * - `rkey`: ダミー Entry のレコードキー
 *
 * Output:
 * - スレッドと Entry の組（お試しで作成する前の Entry も含む）。該当がなければ `undefined`
 */
export const findGuestSample = (
    translator: Translator,
    rkey: string,
): GuestSample | undefined =>
    getGuestDummyData(translator).samples.find(
        ({ entry }) => parseAtUri(entry.uri)?.rkey === rkey,
    )
