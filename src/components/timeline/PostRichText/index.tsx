/**
 * 投稿本文をリンク付きで表示する。
 * 外側の要素と改行の扱いは呼び出し側が担い、サーバー描画でもリンクを利用できる。
 */
import { Fragment, type ReactNode } from "react"
import { segmentRichText, type PostFacet } from "@/lib/atproto/richTextSegments"
import { findMatchRanges } from "@/lib/timeline/search/matchText"
import styles from "./index.module.css"

type Props = {
  text: string
  /** 本文の facets。未指定・空なら本文をそのまま描画する */
  facets?: PostFacet[]
  /** 本文中で強調する語（検索結果の表示用） */
  highlightWords?: string[]
}

/**
 * 本文をリンク付きで描画する。
 *
 * Input:
 * - `text`: 投稿本文
 * - `facets`: 本文の facets
 * - `highlightWords`: 強調する語。未指定・空なら強調しない
 *
 * Output:
 * - リンクと文字の並び（Fragment）
 *
 * 例:
 * - 入力: `text="hi #a"`, `facets=[tag 3-5]`
 * - 出力: `hi <a href="https://bsky.app/hashtag/a">#a</a>`
 */
const Component = ({ text, facets = [], highlightWords = [] }: Props) => {
  const segments = segmentRichText(text, facets)
  const ranges = findMatchRanges(text, highlightWords)

  /** 本文の `offset` 文字目から始まる区間を、強調する範囲で分けて描画する */
  const renderText = (value: string, offset: number) => {
    const parts: ReactNode[] = []
    let cursor = 0
    for (const range of ranges) {
      const start = Math.max(range.start - offset, 0)
      const end = Math.min(range.end - offset, value.length)
      if (start >= end) continue
      if (start > cursor) parts.push(value.slice(cursor, start))
      parts.push(
        <mark key={start} className={styles["highlight"]}>
          {value.slice(start, end)}
        </mark>,
      )
      cursor = end
    }
    if (cursor < value.length) parts.push(value.slice(cursor))
    return parts
  }

  let position = 0
  return (
    <>
      {segments.map((segment, index) => {
        const content = renderText(segment.text, position)
        position += segment.text.length
        return segment.href ? (
          <a
            key={index}
            className={styles["link"]}
            href={segment.href}
            target="_blank"
            rel="noopener noreferrer"
          >
            {content}
          </a>
        ) : (
          <Fragment key={index}>{content}</Fragment>
        )
      })}
    </>
  )
}

export default Component
