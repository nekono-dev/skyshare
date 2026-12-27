/**
 * ハッシュタグの候補（自分が使ったタグと、投稿の検索で見つかったタグ）の組み立て。
 *
 * - 自分が使ったタグ（`src/lib/settings/hashtagHistorySettings.ts`）は通信せずに得られるため、先に出す。
 *   検索の結果（`src/lib/atproto/suggest.ts`）は後から下に足し、先に出した候補の位置は変えない。
 */
import { readHashtagHistory } from "@/lib/settings/hashtagHistorySettings"
import type { TagSuggestion } from "@/lib/atproto/suggest"

export type HashtagCandidate = { tag: string; source: "history" | "search" }

const HASHTAG_SUGGEST_LIMIT = 5

/** 自分が使ったタグのうち、前方が一致するものを新しい順に返す。`accountDid` が未解決なら空配列。 */
export const getHistoryTagCandidates = (
    prefix: string,
    accountDid?: string | null,
): HashtagCandidate[] =>
    readHashtagHistory(accountDid)
        .filter(e => e.tag.toLowerCase().startsWith(prefix.toLowerCase()))
        .slice(0, HASHTAG_SUGGEST_LIMIT)
        .map(e => ({ tag: e.tag, source: "history" }))

/**
 * 既に出している候補の下に、検索で見つかったタグを足す。
 *
 * Input:
 * - `prefix`: 入力中のタグ（"#"は含まない）
 * - `current`: 既に出している候補
 * - `found`: 検索で見つかったタグ
 *
 * Output:
 * - 候補の配列（最大 `HASHTAG_SUGGEST_LIMIT` 件）。前方が一致しないものと、大文字・小文字だけが違う重複は除く
 */
export const appendTagCandidates = (
    prefix: string,
    current: HashtagCandidate[],
    found: TagSuggestion[],
): HashtagCandidate[] => {
    const result = [...current]
    for (const { tag } of found) {
        const key = tag.toLowerCase()
        if (!key.startsWith(prefix.toLowerCase())) continue
        if (result.some(c => c.tag.toLowerCase() === key)) continue
        result.push({ tag, source: "search" })
    }
    return result.slice(0, HASHTAG_SUGGEST_LIMIT)
}
