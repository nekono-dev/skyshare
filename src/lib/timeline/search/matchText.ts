/**
 * 投稿本文を複数の語で検索し、一致した範囲を返す。
 *
 * - 全角と半角、大文字と小文字を区別せず、語の途中でも一致とする。
 */

/** 複数の語の扱い。`any` はどれか、`all` はすべてを含む投稿に一致する */
export type SearchMode = "any" | "all"

/** 本文中の一致範囲（文字列の位置。`end` は含まない） */
export type MatchRange = { start: number; end: number }

/** 1文字と、続けて書く濁点・結合文字をまとめて取り出す（半角カナの「ﾊﾞ」を1つの「バ」にするため） */
const CHARACTER = /[\s\S][\p{M}\uFF9E\uFF9F]*/gu

const normalizeCharacter = (value: string): string =>
    value.normalize("NFKC").toLowerCase()

/**
 * 比較用の文字列へ変換する。
 *
 * 例: 入力 `"ＡＢｃ ﾊﾞｽ"` → 出力 `"abc バス"`
 */
export const normalizeForSearch = (text: string): string =>
    text.replace(CHARACTER, normalizeCharacter)

/**
 * 入力欄の文字列を空白で区切り、登録済みの語に足す。
 * 表記だけが違う語（比較用に変換すると同じになる語）は足さない。
 *
 * 例: 入力 `(["新刊"], "通販　新刊")` → 出力 `["新刊", "通販"]`
 */
export const addSearchWords = (words: string[], input: string): string[] => {
    const result = [...words]
    const known = new Set(words.map(normalizeForSearch))
    for (const word of input.split(/\s+/)) {
        const normalized = normalizeForSearch(word)
        if (normalized === "" || known.has(normalized)) continue
        known.add(normalized)
        result.push(word)
    }
    return result
}

/**
 * 入力途中の文字列を、空白で区切り終えた部分と、まだ入力中の最後の語に分ける。
 *
 * 例: 入力 `"新刊 通"` → 出力 `{ completed: "新刊 ", rest: "通" }`
 */
export const splitCompletedWords = (
    input: string,
): { completed: string; rest: string } => {
    const rest = /\S*$/.exec(input)?.[0] ?? ""
    return { completed: input.slice(0, input.length - rest.length), rest }
}

/**
 * 変換済みの本文が検索条件に一致するかを判定する。
 *
 * Input:
 * - `normalizedText`・`normalizedWords`: `normalizeForSearch` で変換した本文と語
 * - `mode`: 複数の語の扱い
 *
 * Output:
 * - 一致すれば `true`。語が無ければ `false`
 */
export const matchesWords = (
    normalizedText: string,
    normalizedWords: string[],
    mode: SearchMode,
): boolean => {
    if (normalizedWords.length === 0) return false
    const includes = (word: string) => normalizedText.includes(word)
    return mode === "all"
        ? normalizedWords.every(includes)
        : normalizedWords.some(includes)
}

/**
 * 元の本文のうち、いずれかの語に一致する範囲を返す。
 *
 * Input:
 * - `text`: 変換前の本文
 * - `words`: 検索する語（変換前でもよい）
 *
 * Output:
 * - 開始位置の順に並び、重なりの無い範囲。隣り合う範囲は1つにまとめる
 *
 * 例: 入力 `("新刊ＡＢ", ["ab"])` → 出力 `[{ start: 2, end: 4 }]`
 */
export const findMatchRanges = (
    text: string,
    words: string[],
): MatchRange[] => {
    // 変換で文字数が変わりうるため、変換後の1文字ごとに元の範囲を控える
    let normalized = ""
    const origins: MatchRange[] = []
    for (const match of text.matchAll(CHARACTER)) {
        const origin = {
            start: match.index,
            end: match.index + match[0].length,
        }
        const converted = normalizeCharacter(match[0])
        normalized += converted
        for (let i = 0; i < converted.length; i++) origins.push(origin)
    }

    const ranges: MatchRange[] = []
    for (const word of words.map(normalizeForSearch)) {
        if (word === "") continue
        let at = normalized.indexOf(word)
        while (at !== -1) {
            ranges.push({
                start: origins[at].start,
                end: origins[at + word.length - 1].end,
            })
            at = normalized.indexOf(word, at + 1)
        }
    }

    const merged: MatchRange[] = []
    for (const range of ranges.sort((a, b) => a.start - b.start)) {
        const last = merged.at(-1)
        if (last && range.start <= last.end) {
            last.end = Math.max(last.end, range.end)
        } else {
            merged.push({ ...range })
        }
    }
    return merged
}
