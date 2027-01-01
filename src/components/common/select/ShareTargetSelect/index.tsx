/**
 * 投稿後に開く共有先を選ぶ、横 1 列の切り替えボタン。
 *
 * - 全部の名前が収まる場所では名前も並べる。収まらなければ選んだものだけ、スマホの幅では絵だけにする。
 * - 値の保存は呼び出し側が行う。
 */
import { useEffect, useRef, type ReactNode } from "react"
import InlineIcon, { type InlineIconName } from "@/components/common/InlineIcon"
import SegmentedControl from "@/components/common/input/SegmentedControl"
import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { watchFit } from "@/lib/platform/watchFit"
import { SHARE_TARGETS, type ShareTarget } from "@/lib/share/shareTarget"
import styles from "./index.module.css"

const TARGETS: Record<
  ShareTarget,
  { icon: InlineIconName; name: PlainMessageKey; next: PlainMessageKey }
> = {
  menu: {
    icon: "share",
    name: "post.shareTarget.menu",
    next: "post.shareTarget.next.menu",
  },
  ask: {
    icon: "choose",
    name: "post.shareTarget.ask",
    next: "post.shareTarget.next.ask",
  },
  x: {
    icon: "x",
    name: "post.shareTarget.x",
    next: "post.shareTarget.next.x",
  },
  taittsuu: {
    icon: "taittsuu",
    name: "post.shareTarget.taittsuu",
    next: "post.shareTarget.next.taittsuu",
  },
  mastodon: {
    icon: "mastodon",
    name: "post.shareTarget.mastodon",
    next: "post.shareTarget.next.mastodon",
  },
  misskey: {
    icon: "misskey",
    name: "post.shareTarget.misskey",
    next: "post.shareTarget.next.misskey",
  },
}

type Props = {
  value: ShareTarget
  onChange: (next: ShareTarget) => void
  disabled?: boolean
  /** 上に出す説明。既定は、選んでいる共有先で次に起きること（「投稿後にXを開く」など） */
  note?: string
  /** 説明と同じ行の右に並べるもの */
  aside?: ReactNode
}

/** 例: `<ShareTargetSelect value="x" onChange={fn} />` → 上に「投稿後にXを開く」、下に 6 つのボタン */
const ShareTargetSelect = ({
  value,
  onChange,
  disabled = false,
  note,
  aside,
}: Props) => {
  const { t } = useT()
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const host = ref.current
    const row = host?.querySelector<HTMLElement>("[role=radiogroup]")
    if (host && row) return watchFit(host, row)
  }, [])
  return (
    <div ref={ref} className={styles.container}>
      <div className={styles.head}>
        <p className={styles.note}>{note ?? t(TARGETS[value].next)}</p>
        {aside}
      </div>
      <SegmentedControl
        value={value}
        options={SHARE_TARGETS.map(target => ({
          value: target,
          ariaLabel: t(TARGETS[target].name),
          label: (
            <>
              <span className={target === "x" ? styles["dark-ink"] : undefined}>
                <InlineIcon name={TARGETS[target].icon} />
              </span>
              <span className={styles.name}>{t(TARGETS[target].name)}</span>
            </>
          ),
        }))}
        onChange={onChange}
        ariaLabel={t("post.shareTarget.label")}
        disabled={disabled}
        className={disabled ? styles.disabled : undefined}
      />
    </div>
  )
}

export default ShareTargetSelect
