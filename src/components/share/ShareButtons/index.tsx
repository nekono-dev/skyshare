/**
 * 共有先（共有メニュー・X・タイッツー・Mastodon・Misskey）を横に並べたボタン。
 *
 * - ダイアログを使わず、押した場所で共有先を選ぶために使う。続けて別の共有先も選べるよう、選んでも閉じない。
 * - 共有メニューは、端末が対応しているときだけ出す。
 */
import { useEffect, useRef, type ReactNode } from "react"
import InlineIcon from "@/components/common/InlineIcon"
import {
  canShareTo,
  openIntentShare,
  type IntentShareRequest,
} from "@/components/share/IntentShareDialog/openIntentShare"
import { useT } from "@/components/i18n/useTranslation"
import closeIcon from "@/images/close-muted.svg"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /** 共有する内容。設定の変更を反映するため、押すたびに呼ぶ */
  getRequest: () => IntentShareRequest
  /** 端末の共有メニューを開く。使えない端末では null */
  onOpenMenu: (() => void) | null
  /** 共有メニューを開く準備中か */
  isMenuBusy?: boolean
  onClose: () => void
}

const TARGETS = ["x", "taittsuu", "mastodon", "misskey"] as const
const COLORS = {
  x: "black-button",
  taittsuu: "taittsuu-button",
  mastodon: "mastodon-button",
  misskey: "misskey-button",
} as const

const ShareButtons = ({
  getRequest,
  onOpenMenu,
  isMenuBusy = false,
  onClose,
}: Props) => {
  const { t } = useT()
  const closeRef = useRef<HTMLButtonElement>(null)
  // 押したボタンと入れ替わりに出るため、焦点を引き継ぐ
  useEffect(() => closeRef.current?.focus({ preventScroll: true }), [])

  const button = (
    key: string,
    label: string,
    color: string,
    icon: ReactNode,
    onClick: () => void,
    disabled = false,
  ) => (
    <button
      key={key}
      type="button"
      className={`${ui["base-button"]} ${ui["nontext-button"]} ${ui["md-button"]} ${color} ${styles.target}`}
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
    </button>
  )

  return (
    <div
      role="group"
      aria-label={t("post.shareDialog.aria")}
      className={styles.row}
      onKeyDown={event => {
        if (event.key === "Escape") onClose()
      }}
    >
      <button
        ref={closeRef}
        type="button"
        className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
        aria-label={t("post.card.closeShare")}
        onClick={onClose}
      >
        <img src={closeIcon.src} width={20} height={20} alt="" />
      </button>
      {onOpenMenu &&
        button(
          "menu",
          t("post.shareTarget.menu"),
          ui["gray-button"],
          <InlineIcon name="share" />,
          onOpenMenu,
          isMenuBusy,
        )}
      {TARGETS.map(target =>
        button(
          target,
          t(`post.shareDialog.${target}`),
          ui[COLORS[target]],
          <span className={target === "taittsuu" ? undefined : styles.white}>
            <InlineIcon name={target} />
          </span>,
          () => openIntentShare(target, getRequest()),
          !canShareTo(target),
        ),
      )}
    </div>
  )
}

export default ShareButtons
