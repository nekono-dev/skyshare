/**
 * 新規投稿のボタンと、押したときに開く画面。
 *
 * - ボタンは、サイドバーのある幅ではその中に、スマホ幅では右下に浮かべる。固定表示のフォームと重なる間は、
 *   フォームの中のボタンを覆わないよう隠す。
 * - 投稿フォームは持たず、`children`（置き場所）として受け取る。固定表示のフォームと同じものを使うため。
 * - スマホ幅では、画面の下半分に開き、文章が増えると上へ広がる。
 */
import { useT } from "@/components/i18n/useTranslation"
import React, { useEffect, useRef, useState } from "react"
import { createPortal } from "react-dom"
import Overlay from "@/components/common/dialog/Overlay"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"
import pic from "@/images/pen.svg"
import closeIcon from "@/images/close-muted.svg"

/**
 * ボタンの高さまで `target` が届いているか。
 *
 * 画面のうちボタンのある高さの帯だけを見張る。どちらも画面の幅いっぱいに近いため、横の重なりは調べない。
 */
const useOverlap = (
  buttonRef: React.RefObject<HTMLElement | null>,
  target: HTMLElement | null,
): boolean => {
  const [overlaps, setOverlaps] = useState(false)
  useEffect(() => {
    setOverlaps(false)
    if (!target) return
    let observer: IntersectionObserver | undefined
    const observe = () => {
      observer?.disconnect()
      const rect = buttonRef.current?.getBoundingClientRect()
      // 広い画面では、このボタンを表示しない
      if (!rect || rect.height === 0) return
      observer = new IntersectionObserver(
        ([entry]) => setOverlaps(entry.isIntersecting),
        {
          rootMargin: `${-Math.round(rect.top)}px 0px ${-Math.round(window.innerHeight - rect.bottom)}px`,
        },
      )
      observer.observe(target)
    }
    observe()
    window.addEventListener("resize", observe)
    return () => {
      observer?.disconnect()
      window.removeEventListener("resize", observe)
    }
  }, [buttonRef, target])
  return overlaps
}

/**
 * Input:
 * - `open`: 新規投稿の画面を開いているか
 * - `onOpen`: ボタンを押したとき
 * - `onRequestClose`: 背景・Esc で閉じようとしたとき（実際に閉じるかは呼び出し側が決める）
 * - `avoid`: 重なる間、スマホ幅のボタンを隠す相手（固定表示のフォームとアンケート）。なければ null
 * - `children`: 画面の中身
 */
const PostLauncher: React.FC<{
  open: boolean
  onOpen: () => void
  onRequestClose: () => void
  avoid: HTMLElement | null
  children: React.ReactNode
}> = ({ open, onOpen, onRequestClose, avoid, children }) => {
  const { t } = useT()
  const floatingButtonRef = useRef<HTMLButtonElement>(null)
  const covered = useOverlap(floatingButtonRef, avoid)
  // Sidebar が用意する領域へ Portal で置き、フローティングボタンと同じ open 状態を共有する。
  const [sidebarActionEl, setSidebarActionEl] = useState<HTMLElement | null>(
    null,
  )
  useEffect(() => {
    setSidebarActionEl(document.getElementById("sidebar-action"))
  }, [])

  return (
    <>
      <button
        ref={floatingButtonRef}
        className={[
          ui["base-button"],
          ui["blue-button"],
          ui["nontext-button"],
          ui["lg-button"],
          styles["launcher-delta"],
          covered && styles["launcher-covered"],
        ]
          .filter(Boolean)
          .join(" ")}
        type="button"
        onClick={onOpen}
        aria-expanded={open}
        aria-label={t("post.launcher.new")}
      >
        <img src={pic.src} width={24} height={24} alt="" />
      </button>

      {sidebarActionEl &&
        createPortal(
          <button
            className={`${ui["base-button"]} ${ui["blue-button"]} ${ui["text-button"]} ${styles["sidebar-action"]}`}
            type="button"
            onClick={onOpen}
            aria-expanded={open}
            aria-label={t("post.launcher.new")}
          >
            <img
              src={pic.src}
              width={20}
              height={20}
              alt=""
              className={styles["sidebar-action-icon"]}
            />
            <span className={styles["sidebar-action-label"]}>
              {t("post.launcher.new")}
            </span>
          </button>,
          sidebarActionEl,
        )}

      <Overlay open={open} onClose={onRequestClose} mobile="tall-sheet">
        <div
          role="dialog"
          aria-label={t("post.composer.formAria")}
          className={styles.dialog}
        >
          <div className={styles.header} data-composer-header>
            <h2 className={styles.title}>{t("post.launcher.new")}</h2>
            {/* 「下書き・予約」を、投稿フォームがここに置く */}
            <div className={styles.slot} data-composer-header-slot />
            <button
              type="button"
              className={`${ui["base-button"]} ${ui["white-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
              aria-label={t("common.close")}
              onClick={onRequestClose}
            >
              <img src={closeIcon.src} width={20} height={20} alt="" />
            </button>
          </div>
          <div className={styles.body}>{children}</div>
        </div>
      </Overlay>
    </>
  )
}

export default PostLauncher
