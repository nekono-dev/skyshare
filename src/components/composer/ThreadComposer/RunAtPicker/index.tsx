/**
 * 投稿の実行日時を選ぶボタンと、投稿フォームの中で開く欄。
 *
 * - 既定値は設定済み日時か翌日の同時刻（秒以下切り捨て）。端末のタイムゾーンで入力する。
 * - サーバーの許可範囲と予約枠に基づいて設定可否を示す。
 * - Chronosky に接続できていない間は、日時の代わりに接続の案内を出す。
 */
import { useState, type ReactNode } from "react"
import calendarIcon from "@/images/calendar.svg"
import calendarWhiteIcon from "@/images/calendar-white.svg"
import SchedulerNotice, {
  type SchedulerAuthorization,
} from "@/components/schedule/SchedulerNotice"
import { useT } from "@/components/i18n/useTranslation"
import {
  checkRunAt,
  defaultRunAt,
  fromLocalInputValue,
  toLocalInputValue,
  type RunAtLimits,
} from "@/lib/schedule/runAtInput"
import ToolPanel from "../ToolPanel"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"

/** 件数を表示する枠。待機中の予約と、30 日間に予約した件数 */
const SLOT_KINDS = ["pending", "monthly"] as const
/** `max` の null は無制限 */
type SlotCount = { used: number; max: number | null }

/** 枠が埋まっているか */
const isFull = ({ used, max }: SlotCount): boolean =>
  max !== null && used >= max

/** 予約の枠。`consumes` はこの予約が新たに枠を使うか（編集中の予約は使わない） */
export type ScheduleSlots = Record<(typeof SLOT_KINDS)[number], SlotCount> & {
  consumes: boolean
}

/** 上限に対する割合。上限が 0 なら埋まっているとみなす */
const percent = (count: number, max: number): string =>
  `${max > 0 ? Math.min(100, (count / max) * 100) : 100}%`

type ButtonProps = {
  value: Date | null
  /** 日時の欄が開いているか */
  open: boolean
  disabled: boolean
  /** ボタンを押せない理由（title に出す） */
  disabledReason?: string
  /** 一緒に使えない道具を使っているか。薄く見せるが、押すと切り替えるかを聞く */
  locked?: boolean
  onClick: () => void
}

/** 道具の行に置く、日時の欄を開くボタン。日時を指定している間は青く塗る */
export const RunAtButton = ({
  value,
  open,
  disabled,
  disabledReason,
  locked = false,
  onClick,
}: ButtonProps) => {
  const { t } = useT()
  return (
    <button
      type="button"
      className={`${ui["base-button"]} ${value ? ui["blue-button"] : ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
      aria-label={t("schedule.picker.button")}
      aria-pressed={value !== null}
      aria-expanded={open}
      title={(disabled && disabledReason) || t("schedule.picker.button")}
      disabled={disabled}
      data-testid="schedule-picker-button"
      onClick={onClick}
    >
      <img
        src={value ? calendarWhiteIcon.src : calendarIcon.src}
        width={18}
        height={18}
        className={`${styles.icon} ${locked ? styles.locked : ""}`}
        alt=""
      />
    </button>
  )
}

type Props = {
  value: Date | null
  /** null のとき（接続の確認前・予約を使えないとき）は、日時の代わりに `connection` を出す */
  limits: (RunAtLimits & { authorization?: SchedulerAuthorization }) | null
  /** Chronosky との接続の状態と、使えるようにする操作 */
  connection: ReactNode
  disabled: boolean
  /** 予約の枠。取得前・取得の失敗は null（枠の表示を出さない） */
  slots?: ScheduleSlots | null
  onChange: (next: Date | null) => void
  onClose: () => void
}

/** 投稿フォームの中で開く、日時の欄 */
const RunAtPanel = ({
  value,
  limits,
  connection,
  disabled,
  slots = null,
  onChange,
  onClose,
}: Props) => {
  const { t } = useT()
  const [input, setInput] = useState(() =>
    toLocalInputValue(value ?? defaultRunAt(new Date())),
  )

  // 範囲の判定。解釈できない入力は tooSoon として扱う
  const picked = fromLocalInputValue(input)
  const range =
    limits && picked ? checkRunAt(picked, new Date(), limits) : "tooSoon"
  const rangeMessage = !limits
    ? ""
    : range === "tooSoon"
      ? t("schedule.range.tooSoon", {
          minutes: Math.ceil(limits.minLeadSeconds / 60),
        })
      : range === "tooLate"
        ? t("schedule.range.tooLate", {
            days: Math.floor(limits.maxLeadSeconds / 86400),
          })
        : ""

  // 新たに枠を使う予約で空きが無ければ、日時を設定できない
  const fullKind = slots?.consumes
    ? SLOT_KINDS.find(kind => isFull(slots[kind]))
    : undefined

  const button = `${ui["base-button"]} ${ui["text-button"]}`
  return (
    <ToolPanel
      title={t("schedule.picker.title")}
      onClose={onClose}
      inlineActions={
        <button
          type="button"
          className={`${button} ${ui["white-button"]}`}
          onClick={onClose}
        >
          {t("schedule.picker.close")}
        </button>
      }
      actions={
        (value || limits) && (
          <>
            {value && (
              <button
                type="button"
                className={`${button} ${ui["red-button"]}`}
                disabled={disabled}
                onClick={() => {
                  onClose()
                  onChange(null)
                }}
              >
                {t("schedule.picker.clear")}
              </button>
            )}
            {limits && (
              <button
                type="button"
                className={`${button} ${ui["blue-button"]}`}
                disabled={
                  disabled ||
                  range !== "ok" ||
                  !picked ||
                  fullKind !== undefined
                }
                onClick={() => {
                  if (!picked) return
                  onClose()
                  onChange(picked)
                }}
              >
                {t("schedule.picker.set")}
              </button>
            )}
          </>
        )
      }
    >
      {limits ? (
        <div className={styles.content}>
          <div>
            <label htmlFor="schedule-run-at">
              {t("schedule.picker.runAt")}
            </label>
            <div className={ui["base-input-box"]}>
              <input
                className={ui["base-input-field"]}
                id="schedule-run-at"
                type="datetime-local"
                value={input}
                onChange={e => setInput(e.target.value)}
              />
            </div>
          </div>
          {slots && (
            <div className={styles.slots} data-testid="schedule-slots">
              {SLOT_KINDS.map(kind => {
                const { used, max } = slots[kind]
                const count =
                  max === null
                    ? t("schedule.picker.slotsUnlimited", { used })
                    : t("schedule.picker.slotsCount", { used, max })
                return (
                  <div
                    key={kind}
                    className={styles.slot}
                    data-full={isFull(slots[kind])}
                  >
                    <div className={styles["slot-label"]}>
                      <span>{t(`schedule.picker.slots.${kind}`)}</span>
                      <span className={styles["slot-count"]}>{count}</span>
                    </div>
                    {max !== null && (
                      <div
                        className={styles["slot-bar"]}
                        role="meter"
                        aria-label={t(`schedule.picker.slots.${kind}`)}
                        aria-valuemin={0}
                        aria-valuemax={max}
                        aria-valuenow={Math.min(used, max)}
                        aria-valuetext={count}
                      >
                        <span
                          className={styles["slot-used"]}
                          style={{ width: percent(used, max) }}
                        />
                        {slots.consumes && !fullKind && (
                          <span
                            className={styles["slot-next"]}
                            style={{ width: percent(1, max) }}
                          />
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
              {fullKind && (
                <div className={styles.error} role="alert">
                  {t(`schedule.picker.slotsFull.${fullKind}`)}
                </div>
              )}
            </div>
          )}
          <SchedulerNotice
            authorization={limits.authorization}
            runAt={picked}
          />
          {rangeMessage && (
            <div className={styles.error} role="alert">
              {rangeMessage}
            </div>
          )}
        </div>
      ) : (
        connection
      )}
    </ToolPanel>
  )
}
export default RunAtPanel
