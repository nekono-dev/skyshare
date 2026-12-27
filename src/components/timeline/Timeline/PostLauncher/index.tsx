/**
 * 新規投稿のボタンと、押したときに開く画面。
 *
 * - ボタンは、スマホ幅では右下に浮かべ、サイドバーのある幅ではサイドバーの中に置く。
 * - 投稿フォームは持たず、`children`（置き場所）として受け取る。固定表示のフォームと同じものを使うため。
 * - 小画面ではフォームの拡張が下方向に進むよう Overlay の上端を固定する。
 */
import { useT } from "@/components/i18n/useTranslation"
import React, { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import Overlay from "@/components/common/dialog/Overlay"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"
import pic from "@/images/pen.svg"

/**
 * Input:
 * - `open`: 新規投稿の画面を開いているか
 * - `onOpen`: ボタンを押したとき
 * - `onRequestClose`: 背景・Esc で閉じようとしたとき（実際に閉じるかは呼び出し側が決める）
 * - `children`: 画面の中身
 */
const PostLauncher: React.FC<{
  open: boolean
  onOpen: () => void
  onRequestClose: () => void
  children: React.ReactNode
}> = ({ open, onOpen, onRequestClose, children }) => {
  const { t } = useT()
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
        className={`${ui["base-button"]} ${ui["blue-button"]} ${ui["nontext-button"]} ${ui["lg-button"]} ${styles["launcher-delta"]}`}
        type="button"
        onClick={onOpen}
        aria-expanded={open}
      >
        <img src={pic.src} width={24} height={24} />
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
              className={styles["sidebar-action-icon"]}
            />
            <span className={styles["sidebar-action-label"]}>
              {t("post.launcher.new")}
            </span>
          </button>,
          sidebarActionEl,
        )}

      <Overlay
        open={open}
        onClose={onRequestClose}
        backdropClassName={styles["postform-backdrop"]}
      >
        {children}
      </Overlay>
    </>
  )
}

export default PostLauncher
