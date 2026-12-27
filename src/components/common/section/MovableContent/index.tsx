/**
 * 中身の状態を保ったまま、画面の中の置き場所を移すための部品。
 *
 * - 中身は、React の外で作った 1 つの要素（入れ物）へ Portal で描画する。置き場所（`MovableSlot`）が
 *   入れ物ごと受け取るため、移しても中身は作り直されず、入力・画像・送信中の処理が続く。
 * - 置き場所はいくつあってもよい。`active` な置き場所が入れ物を受け取る。同時に `active` にするのは 1 つだけにする。
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react"
import { createPortal } from "react-dom"

/** サーバーでは useLayoutEffect が動かず警告も出るため、何もしない関数に置き換える。 */
const isServer = typeof window === "undefined"
const useBrowserLayoutEffect = isServer ? () => {} : useLayoutEffect

/** `dangerouslySetInnerHTML` の値。描画のたびに変わると中身が消されるため、同じものを使い回す。 */
const KEEP_EXISTING_HTML = { __html: "" }

/**
 * 中身の入れ物を作る。サーバーと最初の描画では null。
 *
 * Output: 入れ物の要素。部品が消えるまで同じものを返す
 */
export const useMovableHost = (): HTMLElement | null => {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useBrowserLayoutEffect(() => {
    setHost(document.createElement("div"))
  }, [])
  return host
}

/**
 * 入れ物へ中身を描画する。
 *
 * すべての `MovableSlot` より後ろに書く。React は並び順に useLayoutEffect を実行するため、前に書くと、
 * 中身が自分の大きさを測る時点で入れ物がまだ画面に置かれておらず、高さを誤る。
 */
export const MovableContent = ({
  host,
  children,
}: {
  host: HTMLElement | null
  children: ReactNode
}) => (host ? createPortal(children, host) : null)

/**
 * 入れ物を `slot` へ移す。要素を移すとスクロール位置が失われるため、覚えておいて戻す。
 */
const moveHost = (host: HTMLElement, slot: HTMLElement): void => {
  const scrolled = Array.from(host.querySelectorAll<HTMLElement>("*"))
    .filter(element => element.scrollTop > 0)
    .map(element => ({ element, top: element.scrollTop }))
  slot.replaceChildren(host)
  scrolled.forEach(({ element, top }) => {
    element.scrollTop = top
  })
}

type SlotProps = {
  host: HTMLElement | null
  /** 真のとき、入れ物を受け取る（既定は真） */
  active?: boolean
  /**
   * サーバーが HTML に含める中身。JavaScript が動くまで見せておき、入れ物を受け取るときに差し替える。
   * ブラウザでは描画しない（同じ中身を 2 つ動かさないため）。
   */
  serverContent?: ReactNode
}

/**
 * 入れ物の置き場所。入れ物を渡している間は、後ろの内容が動かないよう元の高さを保つ。
 */
export const MovableSlot = ({
  host,
  active = true,
  serverContent,
}: SlotProps) => {
  const slotRef = useRef<HTMLDivElement>(null)
  useBrowserLayoutEffect(() => {
    const slot = slotRef.current
    if (!slot || !host || !active) return
    moveHost(host, slot)
    slot.style.minHeight = ""
    return () => {
      slot.style.minHeight = `${slot.offsetHeight}px`
    }
  }, [host, active])

  if (isServer) return <div>{serverContent}</div>
  return (
    <div
      ref={slotRef}
      suppressHydrationWarning
      dangerouslySetInnerHTML={KEEP_EXISTING_HTML}
    />
  )
}
