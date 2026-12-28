/**
 * 「…」のボタンと、押すとそのすぐ下に出るメニュー。行に並べきれない操作をまとめる。
 *
 * - 項目を選ぶ・外側を押す・Esc・画面を送ると閉じる。閉じたら、焦点を「…」へ戻す。
 * - 上下の矢印キーで項目を移る。使えない項目は消さずに、押せない見た目で残す。
 */
import { useEffect, useRef, useState } from "react"
import FloatingBox from "@/components/common/dialog/FloatingBox"
import moreIcon from "@/images/more-muted.svg"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type MenuItem = {
  key: string
  label: string
  /** 取り消せない操作は真にする */
  danger?: boolean
  disabled?: boolean
  /** 使えない理由など */
  title?: string
} & ({ href: string } | { onSelect: () => void })

type Props = {
  /** 「…」のボタンとメニューの名前（読み上げ用） */
  ariaLabel: string
  items: MenuItem[]
}

const MenuButton = ({ ariaLabel, items }: Props) => {
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState<{
    top: number
    left: number
  } | null>(null)
  const open = position !== null
  const close = () => setPosition(null)
  const closeAndRefocus = () => {
    close()
    buttonRef.current?.focus({ preventScroll: true })
  }
  /** 送った直後に押すと、開いた後にスクロールの通知が届く。ボタンが動いていなければ閉じない */
  const closeIfMoved = () => {
    const box = buttonRef.current?.getBoundingClientRect()
    if (
      box &&
      position &&
      Math.abs(box.bottom - position.top) < 1 &&
      Math.abs(box.right - position.left) < 1
    )
      return
    close()
  }
  const enabledItems = () => [
    ...(listRef.current?.querySelectorAll<HTMLElement>(
      '[role="menuitem"]:not([aria-disabled="true"])',
    ) ?? []),
  ]

  useEffect(() => {
    if (!open) return
    enabledItems()[0]?.focus({ preventScroll: true })
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node
      if (
        !listRef.current?.contains(target) &&
        !buttonRef.current?.contains(target)
      )
        close()
    }
    document.addEventListener("pointerdown", handlePointerDown)
    return () => document.removeEventListener("pointerdown", handlePointerDown)
  }, [open])

  const handleKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation()
      closeAndRefocus()
      return
    }
    if (event.key === "Tab") {
      close()
      return
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key]
    if (!step) return
    event.preventDefault()
    const list = enabledItems()
    const index = list.indexOf(document.activeElement as HTMLElement)
    list[(index + step + list.length) % list.length]?.focus()
  }

  const toggle = () => {
    if (open) {
      close()
      return
    }
    const box = buttonRef.current!.getBoundingClientRect()
    setPosition({ top: box.bottom, left: box.right })
  }

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={toggle}
      >
        <img src={moreIcon.src} width={20} height={20} alt="" />
      </button>
      <FloatingBox
        open={open}
        position={position}
        align="end"
        onDismiss={closeIfMoved}
        className={styles.box}
      >
        <div
          ref={listRef}
          role="menu"
          aria-label={ariaLabel}
          className={styles.menu}
          onKeyDown={handleKeyDown}
        >
          {items.map(item => {
            const shared = {
              role: "menuitem",
              tabIndex: -1,
              title: item.title,
              "aria-disabled": item.disabled || undefined,
              className: `${styles.item} ${item.danger ? styles.danger : ""}`,
            }
            if ("href" in item)
              return (
                <a
                  key={item.key}
                  {...shared}
                  href={item.disabled ? undefined : item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (!item.disabled) closeAndRefocus()
                  }}
                >
                  {item.label}
                </a>
              )
            return (
              <button
                key={item.key}
                {...shared}
                type="button"
                onClick={() => {
                  if (item.disabled) return
                  closeAndRefocus()
                  item.onSelect()
                }}
              >
                {item.label}
              </button>
            )
          })}
        </div>
      </FloatingBox>
    </>
  )
}

export default MenuButton
