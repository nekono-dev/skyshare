/**
 * お試し表示に最初から出す固定の投稿を、表示言語ごとに提供する。
 * SSR と CSR の描画を一致させるため、日時などの値は固定している。
 */
import { parseAtUri } from "@/lib/atproto/atUri"
import type { Locale } from "@/lib/i18n/locale"
import type { Translator } from "@/lib/i18n/translate"
import { buildGuestSamples, type GuestSample } from "./posts"

export type { GuestSample }

// 内容は言語だけで決まる固定データのため、Workers のリクエスト間で共有しても混ざらない
const cache = new Map<Locale, GuestSample[]>()

/** 指定言語の固定の投稿を、新しい順に返す（言語ごとに初回だけ組み立てる）。 */
export const getGuestFixedSamples = (translator: Translator): GuestSample[] => {
    const cached = cache.get(translator.locale)
    if (cached) return cached
    const built = buildGuestSamples(translator.t)
    cache.set(translator.locale, built)
    return built
}

/** 共有リンクのレコードキーから固定の投稿を探す。該当がなければ `undefined`。 */
export const findGuestFixedSample = (
    translator: Translator,
    rkey: string,
): GuestSample | undefined =>
    getGuestFixedSamples(translator).find(
        ({ entry }) => entry && parseAtUri(entry.uri)?.rkey === rkey,
    )
