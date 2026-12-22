// v2 の src/lib/entry/entryText.ts と src/util/utf8Bytes.ts から移植。
// X用ページ(Skyshareエントリ)の見出しと説明文を組み立てる。
// v2は受け取った値をそのまま保存するため、既定値はクライアントで決める。

/** 保存できる長さの上限(文字数ではなくUTF-8のバイト数) */
const HEADING_MAX_BYTES = 100
const CAPTION_MAX_BYTES = 300
const HEADING_SUFFIX = " | Skyshare"

const encoder = new TextEncoder()
const countUtf8Bytes = (text: string): number => encoder.encode(text).length

/** 絵文字などを途中で分断しないよう、見た目の1文字ごとに切り詰める。 */
const truncateToUtf8Bytes = (text: string, maxBytes: number): string => {
    if (countUtf8Bytes(text) <= maxBytes) return text
    let result = ""
    let bytes = 0
    for (const { segment } of new Intl.Segmenter("ja-JP", {
        granularity: "grapheme",
    }).segment(text)) {
        const size = countUtf8Bytes(segment)
        if (bytes + size > maxBytes) break
        result += segment
        bytes += size
    }
    return result
}

/**
 * 見出しは「投稿者名 | Skyshare」、説明文は投稿の本文とする。
 * 見出しが空だとXのカードが正しく表示されないため、必ず値を入れる。
 * @param userName 投稿者の表示名(無ければハンドル)
 * @param postText 投稿の本文
 */
export const buildEntryText = ({
    userName,
    postText,
}: {
    userName: string
    postText: string
}): { heading: string; caption?: string } => {
    const name = truncateToUtf8Bytes(
        userName,
        HEADING_MAX_BYTES - countUtf8Bytes(HEADING_SUFFIX),
    )
    const caption = truncateToUtf8Bytes(postText.trim(), CAPTION_MAX_BYTES)
    return {
        heading: `${name}${HEADING_SUFFIX}`,
        ...(caption !== "" ? { caption } : {}),
    }
}
