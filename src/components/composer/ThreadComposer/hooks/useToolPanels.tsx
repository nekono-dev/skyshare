/**
 * 投稿フォームの道具の行のボタン（予約日時・フィード・クリエイターモード）と、押すと開く欄をまとめる。
 *
 * - 欄は同時に 1 つだけ開く。
 * - 予約とフィードへの追加は一緒に使えないため、片方を使っている間にもう片方を押すと、切り替えるかを聞く。
 */
import { useEffect, useState, type ReactNode } from "react"
import { useLocale, useT } from "@/components/i18n/useTranslation"
import ChronoskyConnection from "@/components/schedule/ChronoskyConnection"
import type { useScheduleAvailability } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import type { Feed } from "@/lib/bluefeed/client"
import { formatRunAtLabel } from "@/lib/schedule/runAtInput"
import { runAtOf } from "@/lib/schedule/scheduleMode"
import CreatorModePanel, { CreatorModeButton } from "../CreatorModePanel"
import FeedPanel, { FeedButton, SelectedFeed } from "../FeedPicker"
import RunAtPanel, { RunAtButton } from "../RunAtPicker"
import SwitchDialog from "../ToolPanel/SwitchDialog"
import type { useScheduleFlow } from "./useScheduleFlow"

type Params = {
  guestMode: boolean
  isSubmitting: boolean
  hasVideo: boolean
  /** 予約の道具を出すか */
  scheduleActive: boolean
  flow: Pick<
    ReturnType<typeof useScheduleFlow>,
    | "scheduleMode"
    | "runAtPickerOpen"
    | "setRunAtPickerOpen"
    | "handleRunAtChange"
  >
  availability: ReturnType<typeof useScheduleAvailability>
  /** 選んでいるフィード（`useSelectedFeed`） */
  feed: Feed | null
  setFeed: (next: Feed | null) => void
  /** ほかのページへ移る操作（書きかけの確認を挟む） */
  navigate: (url: string) => void
}

/** 選んだフィード。連携を切っている間と、予約日時を指定している間は null として扱う */
export const useSelectedFeed = (guestMode: boolean, scheduled: boolean) => {
  const [creatorMode] = useCreatorSetting("creatorMode")
  const [bluefeedSwitch] = useCreatorSetting("bluefeedEnabled")
  const [selected, setFeed] = useState<Feed | null>(null)
  const enabled = !guestMode && creatorMode && bluefeedSwitch
  // 切った後に入れ直したとき、前に選んだフィードが知らないうちに戻らないようにする
  useEffect(() => {
    if (!enabled || scheduled) setFeed(null)
  }, [enabled, scheduled])
  return {
    feed: enabled && !scheduled ? selected : null,
    setFeed,
  }
}

/** Output: `toolButtons` 道具の行のボタン / `modeButton` 「投稿」の左のボタン / `panel` 開いている欄 */
export const useToolPanels = ({
  guestMode,
  isSubmitting,
  hasVideo,
  scheduleActive,
  flow,
  availability,
  feed,
  setFeed,
  navigate,
}: Params): {
  toolButtons: ReactNode
  modeButton: ReactNode
  panel: ReactNode
} => {
  const { t } = useT()
  const locale = useLocale()
  const [modeButtonShown] = useCreatorSetting("creatorModeButton")
  const [creatorMode] = useCreatorSetting("creatorMode")
  const [bluefeedSwitch] = useCreatorSetting("bluefeedEnabled")
  const [opened, setOpened] = useState<
    "mode" | "feed" | "toSchedule" | "toFeed" | null
  >(null)
  const { scheduleMode, runAtPickerOpen, setRunAtPickerOpen } = flow
  const runAt = runAtOf(scheduleMode)
  const feedShown = !guestMode && creatorMode && bluefeedSwitch
  const toggle = (next: "mode" | "feed") => {
    setRunAtPickerOpen(false)
    setOpened(current => (current === next ? null : next))
  }
  const close = () => setOpened(null)

  return {
    toolButtons: (
      <>
        {scheduleActive && (
          <RunAtButton
            value={runAt}
            open={runAtPickerOpen}
            disabled={isSubmitting || (runAt === null && hasVideo)}
            disabledReason={
              hasVideo ? t("schedule.unavailableVideo") : undefined
            }
            locked={feed !== null}
            onClick={() => {
              if (feed) {
                setOpened("toSchedule")
                return
              }
              close()
              setRunAtPickerOpen(!runAtPickerOpen)
            }}
          />
        )}
        {feedShown && (
          <FeedButton
            value={feed}
            open={opened === "feed"}
            disabled={isSubmitting}
            locked={runAt !== null}
            onClick={() => {
              if (!runAt) {
                toggle("feed")
                return
              }
              setRunAtPickerOpen(false)
              setOpened("toFeed")
            }}
          />
        )}
      </>
    ),
    modeButton: modeButtonShown && (
      <CreatorModeButton
        open={opened === "mode"}
        disabled={isSubmitting}
        onClick={() => toggle("mode")}
      />
    ),
    panel:
      opened === "toSchedule" && feed ? (
        <SwitchDialog
          title={t("post.switch.toSchedule.title")}
          message={t("post.switch.toSchedule.message")}
          onSwitch={() => {
            setFeed(null)
            close()
            setRunAtPickerOpen(true)
          }}
          onClose={close}
        />
      ) : opened === "toFeed" ? (
        <SwitchDialog
          title={t("post.switch.toFeed.title")}
          message={t(
            scheduleMode.kind === "editing"
              ? "post.switch.toFeed.editing"
              : "post.switch.toFeed.message",
          )}
          // 編集中の予約を取り消せなければ、フィードは選ばせない
          onSwitch={async () =>
            setOpened((await flow.handleRunAtChange(null)) ? "feed" : null)
          }
          onClose={close}
        />
      ) : runAtPickerOpen ? (
        <RunAtPanel
          value={runAt}
          limits={availability.limits}
          connection={
            <ChronoskyConnection
              navigate={navigate}
              onReady={availability.reload}
            />
          }
          disabled={isSubmitting}
          // 編集中の予約は、すでに枠を使っている
          slots={
            availability.slots && {
              ...availability.slots,
              consumes: scheduleMode.kind !== "editing",
            }
          }
          onChange={next => void flow.handleRunAtChange(next)}
          onClose={() => setRunAtPickerOpen(false)}
        />
      ) : opened === "mode" && modeButtonShown ? (
        <CreatorModePanel
          disabled={isSubmitting}
          schedule={
            runAt && {
              label: formatRunAtLabel(runAt, locale),
              editing: scheduleMode.kind === "editing",
            }
          }
          onClearSchedule={() => flow.handleRunAtChange(null)}
          navigate={navigate}
          onClose={close}
        />
      ) : opened === "feed" && feedShown && runAt === null ? (
        <FeedPanel
          value={feed}
          disabled={isSubmitting}
          onChange={setFeed}
          onClose={close}
        />
      ) : feed ? (
        <SelectedFeed
          feed={feed}
          disabled={isSubmitting}
          onClear={() => setFeed(null)}
        />
      ) : null,
  }
}
