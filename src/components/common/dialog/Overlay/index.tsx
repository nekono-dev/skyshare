/**
 * 入れ子に対応したモーダル用オーバーレイ。
 *
 * - 背景上の押下と解放が両方背景で起きた場合に閉じ、内容領域からのドラッグでは閉じない。
 * - Esc は最前面のインスタンスだけが処理し、スクロール位置は共有ロックで復元する。
 * - ブラウザでは `document.body` に portal 描画する。
 */
import React, { useEffect, useLayoutEffect, useRef } from "react"
import { createPortal } from "react-dom"
import { keepTyping } from "./rules/keepTyping"
import { acquireScrollLock, releaseScrollLock } from "./rules/scrollLock"
import { attachSheetDrag } from "./rules/sheetDrag"
import { attachVisibleArea } from "./rules/visibleArea"
import styles from "./index.module.css"

/**
 * クリックで閉じられるモーダル用オーバーレイコンポーネント。
 *
 * 責務と処理概要:
 * - `open` が `true` のときだけ背景と内容を描画する。
 * - 背景上での押下（mousedown）と離す（mouseup）が両方とも背景自身で発生した場合のみ
 *   `onClose` を呼ぶ。内容領域内でのテキスト選択ドラッグ中にマウスが背景側で
 *   離された場合に誤ってダイアログが閉じてしまうのを防ぐため。
 * - Esc キー押下でも `onClose` を呼ぶ。Overlay は入れ子になりうるため、
 *   モジュール共有スタックで表示中インスタンスを管理し、最前面（最後に開いた）
 *   インスタンスだけが反応するようにする。
 * - 表示中は背面のスクロールを止め、スクロール操作が内容領域（PostForm など）へ向くようにする。
 *   ロック自体は `scrollLock`（参照カウント方式）に委譲し、投稿フォーム内で
 *   下書き保存確認やクロップダイアログなど Overlay が入れ子になっても、
 *   一番外側が保存したスクロール位置だけを基準に正しく復元されるようにする。
 * - ブラウザ環境では `createPortal` で `document.body` 配下へ描画する。
 * - `mobile` で、スマホ幅での置き方を選ぶ。どちらも、中身のどこからでも下に引いて閉じられる。
 *   `sheet` は画面の下側に置く。`tall-sheet` は、半分ほどの高さで開いて中身に合わせて上へ広がり、キーボードの上に収まる。
 *   それより広い画面では、どちらも中央に置く。
 */

type Props = {
  open: boolean
  onClose: () => void
  children: React.ReactNode
  backdropClassName?: string
  contentClassName?: string
  contentStyle?: React.CSSProperties
  /** スマホ幅での置き方。指定しなければ、広い画面と同じく中央に置く */
  mobile?: "sheet" | "tall-sheet"
}

/** スマホ幅の置き方を使う幅。index.module.css の境界と揃える */
const MOBILE_QUERY = "(max-width: 639px)"

// 表示中の Overlay インスタンスを開いた順に積む共有スタック。
// Esc キーは最前面（末尾）のインスタンスだけが処理する。
const openOverlayStack: symbol[] = []

/**
 * オーバーレイと内容領域を描画する。
 *
 * Input:
 * - `open`: 表示状態
 * - `onClose`: 背景を押下→離すが両方とも背景自身で完結した場合のクローズ処理
 * - `children`: 表示する内容
 * - `backdropClassName`: 背景領域に追加するクラス名（内容の配置位置調整などに使用）
 * - `contentClassName`: 内容領域に追加するクラス名
 * - `mobile`: スマホ幅での置き方
 *
 * Output:
 * - `open=false` の場合 `null`
 * - `open=true` の場合 オーバーレイ JSX（環境に応じて通常描画/Portal描画）
 *
 * 例:
 * - 入力: `{ open: true, children: <Dialog /> }`
 * - 出力: 画面全体の backdrop 上に Dialog を表示
 */
const Overlay: React.FC<Props> = ({
  open,
  onClose,
  children,
  backdropClassName,
  contentClassName,
  contentStyle,
  mobile,
}) => {
  const contentRef = useRef<HTMLDivElement>(null)
  const pressedOnBackdrop = useRef(false)
  const instanceIdRef = useRef<symbol | undefined>(undefined)
  if (!instanceIdRef.current) instanceIdRef.current = Symbol("overlay")
  const backToTypingRef = useRef(() => {})
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open || typeof document === "undefined") return

    acquireScrollLock()

    const instanceId = instanceIdRef.current!
    openOverlayStack.push(instanceId)

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return
      if (openOverlayStack[openOverlayStack.length - 1] !== instanceId) return
      onCloseRef.current()
    }
    document.addEventListener("keydown", handleKeyDown)

    return () => {
      releaseScrollLock()
      document.removeEventListener("keydown", handleKeyDown)
      const idx = openOverlayStack.indexOf(instanceId)
      if (idx !== -1) openOverlayStack.splice(idx, 1)
    }
  }, [open])

  // 投稿フォームに重ねて開いたとき、閉じたら入力の続きへ戻す
  useLayoutEffect(() => {
    if (!open || !mobile || !window.matchMedia(MOBILE_QUERY).matches) return
    const back = keepTyping()
    backToTypingRef.current = back
    return back
  }, [open, mobile])

  useEffect(() => {
    const content = contentRef.current
    if (!open || !mobile || !content) return
    if (!window.matchMedia(MOBILE_QUERY).matches) return
    const detach = [
      attachSheetDrag(
        content,
        () => onCloseRef.current(),
        () => backToTypingRef.current(),
      ),
    ]
    if (mobile === "tall-sheet")
      detach.push(attachVisibleArea(content.parentElement!))
    return () => detach.forEach(fn => fn())
  }, [open, mobile])

  if (!open) return null

  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    pressedOnBackdrop.current = e.target === e.currentTarget
  }

  const handleBackdropMouseUp = (e: React.MouseEvent<HTMLDivElement>) => {
    const shouldClose =
      pressedOnBackdrop.current && e.target === e.currentTarget
    pressedOnBackdrop.current = false
    if (shouldClose) onClose()
  }

  const overlay = (
    <div
      className={[styles.backdrop, mobile && styles[mobile], backdropClassName]
        .filter(Boolean)
        .join(" ")}
      onMouseDown={handleBackdropMouseDown}
      onMouseUp={handleBackdropMouseUp}
      role="presentation"
    >
      <div
        ref={contentRef}
        data-overlay-content
        className={[styles.content, contentClassName].filter(Boolean).join(" ")}
        style={contentStyle}
      >
        {children}
      </div>
    </div>
  )

  if (typeof document === "undefined") {
    return overlay
  }

  return createPortal(overlay, document.body)
}

export default Overlay
