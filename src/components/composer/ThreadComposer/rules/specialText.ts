/**
 * 英数字を、太字や筆記体に見える Unicode の文字へ置き換える。
 *
 * - 変換はこの中だけで行い、外部のサービスには接続しない。日本語と記号は変えない。
 * - リンクが壊れないよう、ハッシュタグ・メンション・URL は変えない。
 */
import { computeHighlightSegments } from "./facetHighlightSegments"

/** 選べる書体（画面の並び順） */
export const SPECIAL_TEXT_STYLES = [
    "bold",
    "italic",
    "script",
    "mono",
    "outline",
    "blackletter",
] as const
export type SpecialTextStyle = (typeof SPECIAL_TEXT_STYLES)[number]

export type TextRange = { start: number; end: number }

/** 書体ごとの、A・a・0 に当たる文字の番号。0 がなければ数字は変えない */
const BASES: Record<
    SpecialTextStyle,
    { upper: number; lower: number; digit?: number }
> = {
    bold: { upper: 0x1d5d4, lower: 0x1d5ee, digit: 0x1d7ec },
    italic: { upper: 0x1d608, lower: 0x1d622 },
    script: { upper: 0x1d4d0, lower: 0x1d4ea },
    mono: { upper: 0x1d670, lower: 0x1d68a, digit: 0x1d7f6 },
    outline: { upper: 0x1d538, lower: 0x1d552, digit: 0x1d7d8 },
    blackletter: { upper: 0x1d56c, lower: 0x1d586 },
}

/** 袋文字のうち、並びから外れた場所にある大文字 */
const OUTLINE_EXCEPTIONS: Record<string, string> = {
    C: "ℂ",
    H: "ℍ",
    N: "ℕ",
    P: "ℙ",
    Q: "ℚ",
    R: "ℝ",
    Z: "ℤ",
}

const LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"

const styleChar = (char: string, style: SpecialTextStyle): string => {
    if (style === "outline" && char in OUTLINE_EXCEPTIONS)
        return OUTLINE_EXCEPTIONS[char]
    const { upper, lower, digit } = BASES[style]
    const code = char.charCodeAt(0)
    if (/^[A-Z]$/.test(char)) return String.fromCodePoint(upper + code - 65)
    if (/^[a-z]$/.test(char)) return String.fromCodePoint(lower + code - 97)
    if (/^[0-9]$/.test(char) && digit !== undefined)
        return String.fromCodePoint(digit + code - 48)
    return char
}

/** 変換した文字から、元の英数字を引く表 */
const PLAIN_CHARS = new Map(
    SPECIAL_TEXT_STYLES.flatMap(style =>
        [...LETTERS].map(char => [styleChar(char, style), char] as const),
    ),
)

const convert = (text: string, style: SpecialTextStyle | null): string =>
    [...text]
        .map(char => {
            const plain = PLAIN_CHARS.get(char) ?? char
            return style ? styleChar(plain, style) : plain
        })
        .join("")

/**
 * 本文の範囲の書体を変える。すでに変えてある文字は、新しい書体に置き換える。
 *
 * Input:
 * - `text`: 本文
 * - `range`: 変える範囲（UTF-16 の位置）。null なら本文全体
 * - `style`: 書体。null なら普通の文字に戻す
 *
 * Output: 変えた後の本文と、変えた部分の範囲
 *
 * 例: `applySpecialText("Hi #tag", null, "bold")` は `{ text: "𝗛𝗶 #tag", range: { start: 0, end: 9 } }`
 */
export const applySpecialText = (
    text: string,
    range: TextRange | null,
    style: SpecialTextStyle | null,
): { text: string; range: TextRange } => {
    const target = range ?? { start: 0, end: text.length }
    let position = 0
    let before = ""
    let changed = ""
    let after = ""
    for (const segment of computeHighlightSegments(text)) {
        const from = Math.max(target.start - position, 0)
        const to = Math.max(target.end - position, 0)
        const inside = segment.text.slice(from, to)
        before += segment.text.slice(0, from)
        changed += segment.highlighted ? inside : convert(inside, style)
        after += segment.text.slice(Math.max(from, to))
        position += segment.text.length
    }
    return {
        text: before + changed + after,
        range: { start: before.length, end: before.length + changed.length },
    }
}

/** 見本に出す長さ。これより長い文は、欄の幅に入りきらない */
const SAMPLE_LENGTH = 60

/**
 * 書体を選ぶボタンに出す見本。書体の違いが分かるよう、最初に変わる英字（なければ数字）から始める。
 * 変わる文字がなければ null。
 *
 * 例: `specialTextSample("新作 new", null, "bold")` は `"𝗻𝗲𝘄"`
 */
export const specialTextSample = (
    text: string,
    range: TextRange | null,
    style: SpecialTextStyle,
): string | null => {
    const charsOf = (next: SpecialTextStyle | null) => {
        const changed = applySpecialText(text, range, next)
        return [...changed.text.slice(changed.range.start, changed.range.end)]
    }
    const plain = charsOf(null)
    const bold = charsOf("bold")
    const changes = (char: string, index: number) => char !== bold[index]
    const letter = plain.findIndex(
        (char, index) => /[A-Za-z]/.test(char) && changes(char, index),
    )
    const start = letter >= 0 ? letter : plain.findIndex(changes)
    return start < 0
        ? null
        : charsOf(style)
              .slice(start, start + SAMPLE_LENGTH)
              .join("")
              .trim()
}
