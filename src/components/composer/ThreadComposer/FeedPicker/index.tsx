/**
 * 投稿を加える bluefeed のフィードを選ぶボタンと、投稿フォームの中で開く一覧。
 *
 * - 一覧は、欄を開くたびに取得する（フィードは bluefeed の側で変わるため）。
 * - 数が多いときは欄の中を送る。続きがあると分かるよう、最後の行を半分だけ見せる。
 */
import { useCallback, useEffect, useRef, useState } from "react"
import { listBluefeedFeeds } from "@/client/openapi/client"
import type { ListBluefeedFeeds200 } from "@/client/openapi/model"
import PanelIconButton from "@/components/common/section/PanelIconButton"
import { renderSlots } from "@/components/i18n/renderSlots"
import { useT } from "@/components/i18n/useTranslation"
import feedIcon from "@/images/feed.svg"
import feedWhiteIcon from "@/images/feed-white.svg"
import type { Feed } from "@/lib/bluefeed/client"
import { BLUEFEED_URL } from "@/lib/bluefeed/service"
import ui from "@/styles/ui.module.css"
import ToolPanel from "../ToolPanel"
import styles from "./index.module.css"

type ButtonProps = {
  /** 選んでいるフィード */
  value: Feed | null
  open: boolean
  disabled: boolean
  /** 一緒に使えない道具を使っているか。薄く見せるが、押すと切り替えるかを聞く */
  locked?: boolean
  onClick: () => void
}

/** 道具の行に置く、一覧を開くボタン。フィードを選んでいる間は青く塗る */
export const FeedButton = ({
  value,
  open,
  disabled,
  locked = false,
  onClick,
}: ButtonProps) => {
  const { t } = useT()
  return (
    <button
      type="button"
      className={`${ui["base-button"]} ${value ? ui["blue-button"] : ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
      aria-label={t("bluefeed.picker.title")}
      aria-pressed={value !== null}
      aria-expanded={open}
      title={t("bluefeed.picker.title")}
      disabled={disabled}
      data-testid="feed-picker-button"
      onClick={onClick}
    >
      <img
        src={(value ? feedWhiteIcon : feedIcon).src}
        className={`${styles.icon} ${locked ? styles.locked : ""}`}
        alt=""
      />
    </button>
  )
}

/** 選んだフィードと、外すボタン。一覧を閉じている間に出す */
export const SelectedFeed = ({
  feed,
  disabled,
  onClear,
}: {
  feed: Feed
  disabled: boolean
  onClear: () => void
}) => {
  const { t } = useT()
  return (
    <div className={styles.selected} data-testid="selected-feed">
      <img src={feedIcon.src} width={18} height={18} alt="" />
      <span className={styles.name}>
        {t("bluefeed.picker.selected", { name: feed.name })}
      </span>
      {!disabled && (
        <PanelIconButton
          kind="close"
          ariaLabel={t("bluefeed.picker.clear")}
          onClick={onClear}
        />
      )}
    </div>
  )
}

type Props = {
  value: Feed | null
  disabled: boolean
  onChange: (next: Feed | null) => void
  onClose: () => void
}

const FeedPanel = ({ value, disabled, onChange, onClose }: Props) => {
  const { t, raw } = useT()
  const [result, setResult] = useState<ListBluefeedFeeds200 | null>(null)
  // 閉じた後や、取り直した後に届いた古い応答を使わないための通し番号
  const requestRef = useRef(0)
  const load = useCallback(async () => {
    const id = ++requestRef.current
    setResult(null)
    let next: ListBluefeedFeeds200 = { state: "unavailable" }
    try {
      const res = await listBluefeedFeeds()
      if (res.status === 200) next = res.data
      else if (res.status === 401) next = { state: "permissionRequired" }
    } catch {
      // 取得できなかったものとして扱う
    }
    if (id === requestRef.current) setResult(next)
  }, [])
  useEffect(() => {
    void load()
    return () => {
      requestRef.current += 1
    }
  }, [load])

  const feeds = result?.state === "ready" ? (result.feeds ?? []) : null
  const message = !result
    ? t("bluefeed.picker.loading")
    : !feeds
      ? renderSlots(
          raw(
            result.state === "permissionRequired"
              ? "bluefeed.permissionRequired"
              : "bluefeed.picker.loadFailed",
          ),
          { link: <a href="/accounts/">{t("bluefeed.reauthorize.link")}</a> },
        )
      : feeds.length === 0 &&
        renderSlots(raw("bluefeed.picker.empty"), {
          link: (
            <a href={BLUEFEED_URL} target="_blank" rel="noopener noreferrer">
              bluefeed
            </a>
          ),
        })
  const choices: { key: string; label: string; feed: Feed | null }[] = [
    { key: "", label: t("bluefeed.picker.none"), feed: null },
    ...(feeds ?? []).map(feed => ({ key: feed.rkey, label: feed.name, feed })),
  ]
  return (
    <ToolPanel
      title={t("bluefeed.picker.title")}
      onClose={onClose}
      headerAction={<span className={styles.note}>bluefeed</span>}
      inlineHead={
        <div className={styles.head}>
          <strong>{t("bluefeed.picker.title")}</strong>
          <span className={styles.note}>bluefeed</span>
          <PanelIconButton
            kind="close"
            ariaLabel={t("common.close")}
            onClick={onClose}
          />
        </div>
      }
    >
      {message && (
        <p className={styles.message} role="status">
          {message}
        </p>
      )}
      {result && (!feeds || feeds.length === 0) && (
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]} ${styles.reload}`}
          onClick={() => void load()}
        >
          {t("bluefeed.picker.reload")}
        </button>
      )}
      {feeds && feeds.length > 0 && (
        <div
          role="radiogroup"
          aria-label={t("bluefeed.picker.title")}
          className={styles.list}
        >
          {choices.map(({ key, label, feed }) => (
            <label
              key={key}
              className={styles.row}
              // 指やマウスで選んだら、そのまま閉じる。矢印キーで選んでいる間（detail が 0）は閉じない
              onClick={event => {
                if (disabled || event.detail === 0) return
                onChange(feed)
                onClose()
              }}
            >
              <input
                type="radio"
                name="bluefeed-feed"
                checked={(value?.rkey ?? "") === key}
                disabled={disabled}
                onChange={() => onChange(feed)}
              />
              <span className={styles.name}>{label}</span>
            </label>
          ))}
        </div>
      )}
    </ToolPanel>
  )
}

export default FeedPanel
