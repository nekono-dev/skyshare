/**
 * スレッド投稿フォームの状態と画面を統合する。
 *
 * - クロスポストの対象は先頭セグメントのみ。
 * - SSR と hydration の一致のため、設定値はマウント後に反映する。
 */
import { useLocale, useT } from "@/components/i18n/useTranslation"
import { uploadGuestVideo } from "@/lib/guest"
import { type DeferredMessage } from "@/lib/i18n/translate"
import { createPortal } from "react-dom"
import {
  forwardRef,
  useEffect,
  useId,
  useImperativeHandle,
  useRef,
  useState,
} from "react"
import Loading from "@/components/common/Loading"
import { MAX_THREAD_POST_COUNT } from "@/lib/atproto/post"
import {
  readPostGateDefaultSetting,
  readSyncGateDefaultAfterPostSetting,
} from "@/lib/settings/postGateSettings"
import {
  readHashtagSuggestEnabledSetting,
  readMentionSuggestEnabledSetting,
} from "@/lib/settings/suggestSettings"
import type { IntentShareRequest } from "@/components/share/IntentShareDialog"
import RunAtPanel, {
  RunAtButton,
} from "@/components/composer/ThreadComposer/RunAtPicker"
import ChronoskyConnection from "@/components/schedule/ChronoskyConnection"
import { formatRunAtLabel } from "@/lib/schedule/runAtInput"
import {
  runAtOf,
  submitLabelKey,
  submitTarget,
} from "@/lib/schedule/scheduleMode"
import { useScheduleAvailability } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import CreatorModePanel, {
  CreatorModeButton,
} from "@/components/composer/ThreadComposer/CreatorModePanel"
import { useShareToggles } from "@/components/settings/Settings/useShareToggles"
import ShareTargetSelect from "@/components/common/select/ShareTargetSelect"
import QuitPanel from "@/components/composer/ThreadComposer/QuitPanel"
import ComposerDialogs from "./ComposerDialogs"
import { useDraftFlow } from "./hooks/useDraftFlow"
import { useHeaderSlot } from "./hooks/useHeaderSlot"
import { useRemainingSchedules } from "./hooks/useRemainingSchedules"
import { useScheduleEdit } from "./hooks/useScheduleEdit"
import { useScheduleFlow } from "./hooks/useScheduleFlow"
import { useThreadSubmit } from "./hooks/useThreadSubmit"
import { estimateSkyshareEntryUrl } from "@/lib/entry/estimateEntryUrl"
import { resolveCounterTargets } from "@/lib/share/counterReserve"
import ThreadSegmentForm from "./ThreadSegmentForm"
import {
  findCardSegmentIndex,
  addSegment,
  areAllSegmentsPostable,
  hasOverlongPost,
  canRemoveSegment,
  createEmptySegment,
  hasVideoSegment,
  pendingVideoState,
  removeSegment,
  type SegmentState,
} from "./rules/segments"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  /**
   * "dialog": PostLauncher の Overlay に埋め込まれるモーダル表示（既定値）。
   * "page": ページに常時表示する単独フォーム（post.astro 等）。dialog専用の
   * role="dialog"/aria-labelを省く。キャンセルボタンは同位置に置くが、
   * 閉じる代わりに入力内容をクリアする。
   */
  variant?: "dialog" | "page"
  onClose?: () => void
  onPosted?: () => void
  /**
   * 投稿先を選ぶ画面の表示を親へ委譲する。`postUri` は起点の投稿の AT URI。
   * PostLauncher のように投稿成功でこのフォームごと（Overlayごと）アンマウントされる
   * 親では、ダイアログも一緒に消えてしまうため、親側で描画できるようにする用途。
   * 未指定の場合はこのコンポーネント自身がダイアログを描画する。
   */
  onShareRequest?: (request: IntentShareRequest, postUri: string) => void
  avatarUrl?: string | null
  /** ハッシュタグ履歴（`hashtagHistorySettings.ts`）をアカウント別に分けるための識別子 */
  accountDid?: string | null
  /**
   * ログイン不要のゲスト用デモ表示。Bluesky認証セッションが要る予約は
   * 無効化する一方、投稿・動画のアップロード・下書きはブラウザ内の模擬（`@/lib/guest`）に差し替え、
   * その後の自動ポップアップ・WebShareAPI・投稿先選択ダイアログ等の
   * 後続処理は通常時と同じフローで実行して見た目を体験してもらう用途。
   */
  guestMode?: boolean
  /**
   * 真のとき、マウント直後に先頭セグメントの本文の入力欄へフォーカスする（既定は偽）。
   * PostLauncher のモーダルのように「開いた直後から入力する」用途で指定する。
   * 常時表示のフォームでは、表示しただけで画面が動いたりスマホのキーボードが出たりしないよう渡さない。
   */
  autoFocus?: boolean
  /**
   * 真のとき、フォームを閉じても内容を残す（既定は偽）。固定表示のフォームと新規投稿の画面で同じフォームを使い、
   * 閉じた後も固定表示の側に内容が見えている場合に指定する。画面を閉じる操作（背景・Esc）で確認を出さない。
   * 「キャンセル」は、これまでどおり確認してから内容を消す。
   */
  keepOnClose?: boolean
}

/**
 * 親（PostLauncher の Overlay など）から閉じ操作を要求するための命令的ハンドル。
 */
export type ThreadComposerHandle = {
  requestClose: () => void
}

/**
 * 投稿フォーム本体（スレッド投稿対応）を描画する。
 *
 * Input:
 * - `onClose`: フォームクローズ時コールバック
 * - `avatarUrl`: 表示用アバター URL
 *
 * Output:
 * - スレッド投稿対応の投稿入力 UI 一式
 */
export const Component = forwardRef<ThreadComposerHandle, Props>(
  function ThreadComposer(
    {
      variant = "dialog",
      onClose,
      onPosted,
      onShareRequest,
      avatarUrl,
      accountDid,
      guestMode = false,
      autoFocus = false,
      keepOnClose = false,
    },
    ref,
  ) {
    // ThreadComposerは常時表示のpinned form（Timeline）とPostLauncherのモーダルとで
    // 同一ページに複数インスタンスが同時にマウントされうる。id="entry-form"を
    // 固定文字列のままにすると、投稿ボタン(`form`属性で外部のform要素を参照)が
    // DOM上で先に出現する別インスタンスのform要素に誤って結びつき、
    // クリックしたのとは別インスタンスのsegments state（空のことが多い）で
    // 投稿されてしまう。インスタンスごとに一意なidにすることでこれを防ぐ。
    const translator = useT()
    const { t, raw } = translator
    const entryFormId = useId()
    const [languageCode, setLanguageCode] = useState("ja")
    // サムネ加工を作り直している最中の投稿（セグメントの id）
    const [pendingMaskSegmentIds, setPendingMaskSegmentIds] = useState<
      string[]
    >([])
    const [segments, setSegments] = useState<SegmentState[]>(() => [
      createEmptySegment("ja"),
    ])
    const [activeIndex, setActiveIndex] = useState(0)
    const shareToggles = useShareToggles()
    const [creatorButtonShown] = useCreatorSetting("creatorModeButton")
    const [creatorPanelOpen, setCreatorPanelOpen] = useState(false)
    const [creatorMode] = useCreatorSetting("creatorMode")
    const [scheduleSwitch] = useCreatorSetting("scheduleEnabled")
    const scheduleEnabled = !guestMode && creatorMode && scheduleSwitch
    // リンクカードの元に自分で選んだ投稿。null なら自動（画像か動画のある最も上の投稿）
    const [cardSegmentId, setCardSegmentId] = useState<string | null>(null)
    const cardIndex = findCardSegmentIndex(segments, cardSegmentId)
    useEffect(() => {
      // モードを切ったとき、選んだ投稿の画像や投稿そのものを外したときは、自動に戻す
      if (
        cardSegmentId !== null &&
        (!creatorMode || segments[cardIndex]?.id !== cardSegmentId)
      )
        setCardSegmentId(null)
    }, [cardIndex, cardSegmentId, creatorMode, segments])
    // 文字数カウンタ: 表示する共有先と、entryが作られる場合の予測URL（共有文末尾の上限補正用）。
    // entryは「画像/動画を含み、かつ画像を自分で添付しない」場合のみ作られる（submitThreadと同条件）。
    const counterTargets = resolveCounterTargets(
      shareToggles.autoPopupTarget,
      shareToggles.popupIntentInsteadOfWebshare,
    )
    const [hashtagSuggestEnabled] = useState(() =>
      readHashtagSuggestEnabledSetting(true),
    )
    const [mentionSuggestEnabled] = useState(() =>
      readMentionSuggestEnabledSetting(true),
    )

    // マウント時、および astro:page-load（View Transitions遷移でDOM/Reactインスタンスが
    // 再マウントされずに使い回された場合）のたびに、返信・引用設定のデフォルト値・
    // 同期トグルをlocalStorageから読み直す。「画面を開いた時は常に最後に編集された
    // デフォルト値」を実現するための再読込であり、`Settings`コンポーネントの
    // reloadRefパターンと同じ趣旨。先頭セグメントの返信/引用設定にのみ反映する
    // （ルートセグメントの設定を「デフォルト」として扱う）。
    const [syncGateDefaultAfterPost, setSyncGateDefaultAfterPost] = useState(
      () => readSyncGateDefaultAfterPostSetting(false),
    )
    useEffect(() => {
      const reload = () => {
        const defaultGate = readPostGateDefaultSetting()
        setSegments(prev =>
          prev.map((s, i) => (i === 0 ? { ...s, postGate: defaultGate } : s)),
        )
        setSyncGateDefaultAfterPost(readSyncGateDefaultAfterPostSetting(false))
      }
      reload()
      document.addEventListener("astro:page-load", reload)
      return () => document.removeEventListener("astro:page-load", reload)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])
    // ステータス文言は組み立て関数で保持し、描画時に現在の表示言語で評価する
    // （表示後に言語を切り替えても追従させるため）。
    const [status, setStatus] = useState<DeferredMessage | null>(null)
    // 投稿先選択ダイアログの共有対象。`onShareRequest` 未指定時のみこのstateで描画する。
    const [shareRequest, setShareRequest] = useState<IntentShareRequest | null>(
      null,
    )
    const [statusColor, setStatusColor] = useState<string | undefined>(
      undefined,
    )
    // 下書き・予約の画面のタブ。開くたびに下書きのタブへ戻す
    const [draftTab, setDraftTab] = useState<"drafts" | "schedules">("drafts")
    const locale = useLocale()
    const rootSegment = segments[0]
    const hasTextInput = segments.some(s => s.text.trim().length > 0)
    const isThread = segments.length > 1
    const {
      scheduleMode,
      setScheduleMode,
      runAtPickerOpen,
      setRunAtPickerOpen,
      editChoiceOpen,
      setEditChoiceOpen,
      editChoiceBusy,
      setEditChoiceBusy,
      scheduleLoading,
      setScheduleLoading,
      setRestoredFailedId,
      deleteRestoredFailedSilently,
      handleRunAtChange,
    } = useScheduleFlow({
      setStatus,
      setStatusColor,
    })
    const scheduledRunAt = runAtOf(scheduleMode)
    // 設定画面や別のタブで切られても、日時を指定している間は予約として扱い、すぐ公開されるのを防ぐ
    const scheduleActive = scheduleEnabled || scheduledRunAt !== null
    const {
      slots: scheduleSlots,
      needsSetup: scheduleNeedsSetup,
      limits: scheduleLimits,
      reload: reloadScheduleAvailability,
    } = useScheduleAvailability(scheduleActive)
    // 予約では entry を作らない（投稿された後に、タイムラインから作る）
    const makesLinkCard =
      !shareToggles.manualImageAttach && scheduledRunAt === null
    const willCreateEntry =
      makesLinkCard &&
      segments.some(segment => !!segment.imageEntry || !!segment.videoEntry)
    const estimatedEntryUrl = willCreateEntry
      ? estimateSkyshareEntryUrl(accountDid)
      : null

    const {
      draftModalOpen,
      setDraftModalOpen,
      draftItems,
      setDraftItems,
      draftListLoading,
      hasMoreDrafts,
      loadMoreDrafts,
      draftListError,
      loadedDraft,
      setLoadedDraft,
      draftSaveConfirmOpen,
      setDraftSaveConfirmOpen,
      setPendingNavigation,
      isSavingDraft,
      resetInputFields,
      openDraftPicker,
      applyDraftToForm,
      deleteDraftSilently,
      closeForm,
      requestNavigation,
      goToPendingNavigation,
      handleSaveDraftAndClose,
      handleDiscardDraftAndClose,
      requestClose,
    } = useDraftFlow({
      variant,
      onClose,
      guestMode,
      segments,
      setSegments,
      setActiveIndex,
      languageCode,
      hasTextInput,
      scheduleMode,
      setScheduleMode,
      setRestoredFailedId,
      setEditChoiceOpen,
      setDraftTab,
      setStatus,
      setStatusColor,
    })
    const { handleCancelScheduleAndClose, applyScheduleToForm } =
      useScheduleEdit({
        segments,
        setSegments,
        setActiveIndex,
        languageCode,
        setLanguageCode,
        scheduleMode,
        setScheduleMode,
        setRestoredFailedId,
        setEditChoiceOpen,
        setEditChoiceBusy,
        setScheduleLoading,
        setLoadedDraft,
        setDraftModalOpen,
        setPendingNavigation,
        setStatus,
        setStatusColor,
        closeForm,
        goToPendingNavigation,
      })
    const { remaining: schedulesRemaining, legacyOnly } = useRemainingSchedules(
      !guestMode && !scheduleEnabled,
      draftModalOpen,
    )
    const schedulesShown = scheduleEnabled || schedulesRemaining
    // 予約の UI（日時の指定・予約のタブ）を開くたびに、Chronosky との接続の状態と予約の件数を取り直す
    useEffect(() => {
      if (runAtPickerOpen) reloadScheduleAvailability()
    }, [runAtPickerOpen, reloadScheduleAvailability])
    useEffect(() => {
      if (draftModalOpen && draftTab === "schedules") {
        reloadScheduleAvailability()
      }
    }, [draftModalOpen, draftTab, reloadScheduleAvailability])
    const entryFormRef = useRef<HTMLFormElement>(null)
    // 新規投稿の画面では、下書きを見出しの行に置く
    const headerSlot = useHeaderSlot(entryFormRef, variant === "dialog")
    // マウント時だけ先頭の本文の入力欄へフォーカスする。入力欄が未描画なら何もしない。
    // スクロール位置を動かさない（preventScroll）のは、モーダルを開いた直後に背面や
    // フォームが跳ねないようにするため。
    useEffect(() => {
      if (!autoFocus) return
      entryFormRef.current
        ?.querySelector<HTMLElement>("[data-post-body-editor]")
        ?.focus({ preventScroll: true })
    }, [autoFocus])

    useImperativeHandle(ref, () => ({
      requestClose: () => {
        if (variant === "dialog" && keepOnClose) onClose?.()
        else requestClose()
      },
    }))

    /**
     * 「スレッドに追加」導線。末尾に空のセグメントを追加し、それを編集対象にする。
     */
    const handleAddSegment = () => {
      if (segments.length >= MAX_THREAD_POST_COUNT) return
      const nextIndex = segments.length
      setSegments(prev => addSegment(prev, languageCode))
      setActiveIndex(nextIndex)
    }

    /**
     * セグメントを1件削除する（先頭は削除不可、`segments.ts`のremoveSegmentが防御する）。
     *
     * Input:
     * - `index`: 削除対象のindex
     *
     * Output:
     * - なし
     */
    const handleRemoveSegment = (index: number) => {
      if (!canRemoveSegment(index)) return
      setSegments(prev => removeSegment(prev, index))
      setActiveIndex(prevActive => {
        if (index < prevActive) return prevActive - 1
        if (index === prevActive) return Math.max(0, index - 1)
        return prevActive
      })
    }

    // いずれかのセグメントがバックエンドの投稿条件を満たさない間は投稿ボタンを無効化する
    // 動画のアップロード・変換が完了するまで（失敗した動画が残る間も）投稿できない。
    // 取り外し（キャンセル）した場合のみ、完了を待たずに投稿できる。
    const videoPending = pendingVideoState(segments)
    // サムネの加工を作り直している間は、古いサムネで投稿しないよう待たせる
    const maskPending = pendingMaskSegmentIds.length > 0
    const overlong = hasOverlongPost(segments)
    const canSubmit =
      areAllSegmentsPostable(segments) &&
      videoPending === null &&
      !maskPending &&
      !overlong
    // 動画は予約に含められない（動画を含む間はカレンダーのボタンを無効にし、
    // 予約の日時の設定中は動画のボタンを無効にする）
    const hasVideo = hasVideoSegment(segments)
    const target = submitTarget(scheduleMode)
    // 予約として送信するときは、動画を含む投稿を送れない
    // 予約できるスレッドの件数は、通常の投稿より少ない
    const threadTooLong =
      target.kind !== "post" &&
      scheduleLimits !== null &&
      segments.length > scheduleLimits.maxThreadPosts
    const canSubmitNow =
      canSubmit && (target.kind === "post" || (!hasVideo && !threadTooLong))
    const { isSubmitting, handleScheduleSubmit, handleSubmit } =
      useThreadSubmit({
        segments,
        rootSegment,
        setStatus,
        setStatusColor,
        target,
        canSubmitNow,
        guestMode,
        accountDid,
        shareToggles,
        cardSegmentId,
        syncGateDefaultAfterPost,
        loadedDraft,
        setLoadedDraft,
        setScheduleMode,
        setShareRequest,
        onShareRequest,
        onPosted,
        resetInputFields,
        deleteDraftSilently,
        deleteRestoredFailedSilently,
      })

    const textButton = `${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]}`
    const draftsButton = (
      <button
        type="button"
        className={`${textButton} ${ui["ghost-button"]} ${ui["ghost-accent"]} ${ui["flush-end"]}`}
        disabled={isSubmitting}
        onClick={() => {
          void openDraftPicker()
        }}
      >
        {t(schedulesShown ? "post.composer.drafts" : "post.composer.draftsTab")}
      </button>
    )
    const formActions = {
      notice: threadTooLong && scheduleLimits && (
        <p role="alert" className={styles["thread-too-long"]}>
          {t("schedule.threadTooLong", { max: scheduleLimits.maxThreadPosts })}
        </p>
      ),
      // 固定表示のフォームでは、消すものが無い間は出さない
      cancel: (variant === "dialog" || hasTextInput) && (
        <button
          type="button"
          className={`${textButton} ${ui["ghost-button"]} ${ui["flush-start"]}`}
          disabled={isSubmitting}
          aria-expanded={draftSaveConfirmOpen || editChoiceOpen}
          onClick={requestClose}
        >
          {t("common.cancel")}
        </button>
      ),
      quitPanel: editChoiceOpen ? (
        <QuitPanel
          title={t("schedule.editCancel.title")}
          busy={editChoiceBusy}
          discard={{
            label: t("schedule.editCancel.cancelSchedule"),
            onClick: () => void handleCancelScheduleAndClose(),
          }}
          keep={{
            label: t("schedule.editCancel.keep"),
            onClick: () => {
              setEditChoiceOpen(false)
              closeForm()
              goToPendingNavigation()
            },
          }}
          back={{
            label: t("schedule.editCancel.continue"),
            onClick: () => {
              setEditChoiceOpen(false)
              setPendingNavigation(null)
            },
          }}
        />
      ) : draftSaveConfirmOpen ? (
        <QuitPanel
          title={t("entry.draft.saveConfirm")}
          busy={isSavingDraft}
          discard={{
            label: t("entry.draft.discard"),
            onClick: handleDiscardDraftAndClose,
          }}
          keep={{
            label: t(isSavingDraft ? "entry.draft.saving" : "entry.draft.save"),
            onClick: () => void handleSaveDraftAndClose(),
          }}
          back={{
            label: t("entry.draft.keepEditing"),
            onClick: () => {
              setDraftSaveConfirmOpen(false)
              setPendingNavigation(null)
            },
          }}
        />
      ) : null,
      drafts: draftsButton,
      shareTarget: (aside: React.ReactNode) => (
        <ShareTargetSelect
          aside={aside}
          value={shareToggles.shareTarget}
          onChange={shareToggles.onShareTargetChange}
          disabled={isSubmitting || scheduledRunAt !== null}
          note={
            scheduledRunAt !== null
              ? t("post.shareTarget.scheduled", {
                  date: formatRunAtLabel(scheduledRunAt, locale),
                })
              : undefined
          }
        />
      ),
      submit: (
        <div className={styles["submit-group"]}>
          {creatorButtonShown && (
            <CreatorModeButton
              open={creatorPanelOpen}
              disabled={isSubmitting}
              onClick={() => {
                setRunAtPickerOpen(false)
                setCreatorPanelOpen(open => !open)
              }}
            />
          )}
          <button
            className={`${textButton} ${ui["blue-button"]}`}
            type="submit"
            disabled={isSubmitting || !canSubmitNow}
            data-testid="composer-submit"
            title={
              guestMode
                ? t("post.composer.guestSubmitNotice")
                : target.kind !== "post" && hasVideo
                  ? t("schedule.unavailableVideo")
                  : undefined
            }
          >
            {t(submitLabelKey(scheduleMode, isThread))}
          </button>
        </div>
      ),
      panel: runAtPickerOpen ? (
        <RunAtPanel
          value={scheduledRunAt}
          limits={scheduleLimits}
          connection={
            <ChronoskyConnection
              navigate={requestNavigation}
              onReady={reloadScheduleAvailability}
            />
          }
          disabled={isSubmitting}
          // 編集中の予約は、すでに枠を使っている
          slots={
            scheduleSlots && {
              ...scheduleSlots,
              consumes: scheduleMode.kind !== "editing",
            }
          }
          onChange={next => void handleRunAtChange(next)}
          onClose={() => setRunAtPickerOpen(false)}
        />
      ) : (
        creatorButtonShown &&
        creatorPanelOpen && (
          <CreatorModePanel
            disabled={isSubmitting}
            schedule={
              scheduledRunAt && {
                label: formatRunAtLabel(scheduledRunAt, locale),
                editing: scheduleMode.kind === "editing",
              }
            }
            onClearSchedule={() => handleRunAtChange(null)}
            navigate={requestNavigation}
            onClose={() => setCreatorPanelOpen(false)}
          />
        )
      ),
    }

    return (
      <>
        <ComposerDialogs
          applyDraftToForm={applyDraftToForm}
          draftItems={draftItems}
          draftListError={draftListError}
          draftListLoading={draftListLoading}
          hasMoreDrafts={hasMoreDrafts}
          loadMoreDrafts={loadMoreDrafts}
          draftModalOpen={draftModalOpen}
          setDraftModalOpen={setDraftModalOpen}
          setDraftItems={setDraftItems}
          requestNavigation={requestNavigation}
          scheduleLoading={scheduleLoading}
          entryFormId={entryFormId}
          draftTab={draftTab}
          schedulesShown={schedulesShown}
          setDraftTab={setDraftTab}
          scheduleList={{
            legacyOnly: !scheduleEnabled && legacyOnly,
            cancelOnly: !scheduleEnabled,
            needsSetup: scheduleEnabled && scheduleNeedsSetup,
          }}
          applyScheduleToForm={applyScheduleToForm}
          shareRequest={shareRequest}
          setShareRequest={setShareRequest}
        />
        <div
          className={`${ui["base-card"]} ${ui["dialog-card"]} ${ui["base-padding"]} ${variant === "dialog" ? styles.fill : styles.inline}`}
        >
          {isSubmitting && (
            <Loading
              overlay
              message={
                target.kind === "post"
                  ? t("post.composer.posting")
                  : t("schedule.sending")
              }
            />
          )}
          {headerSlot && createPortal(draftsButton, headerSlot)}
          <form
            id={entryFormId}
            ref={entryFormRef}
            className={`${ui["dialog-body"]} ${variant === "dialog" ? styles.fill : ""}`}
            onSubmit={handleSubmit}
          >
            {segments.map((segment, index) => (
              <ThreadSegmentForm
                key={segment.id}
                index={index}
                segment={segment}
                isActive={index === activeIndex}
                hasNext={index < segments.length - 1}
                canRemove={canRemoveSegment(index)}
                avatarUrl={avatarUrl}
                accountDid={accountDid}
                uploadVideo={guestMode ? uploadGuestVideo : undefined}
                disabled={isSubmitting}
                variant={variant}
                hashtagSuggestEnabled={hashtagSuggestEnabled}
                mentionSuggestEnabled={mentionSuggestEnabled}
                onActivate={() => setActiveIndex(index)}
                canAddSegment={segments.length < MAX_THREAD_POST_COUNT}
                onThumbnailPendingChange={pending =>
                  setPendingMaskSegmentIds(prev =>
                    pending
                      ? prev.includes(segment.id)
                        ? prev
                        : [...prev, segment.id]
                      : prev.filter(id => id !== segment.id),
                  )
                }
                submitBlockedReason={
                  videoPending === "uploading"
                    ? "video.submit.waitUpload"
                    : videoPending === "error"
                      ? "video.submit.removeFailed"
                      : maskPending
                        ? "image.submit.waitMask"
                        : overlong
                          ? "post.submit.overlong"
                          : null
                }
                onAddSegment={handleAddSegment}
                onRemove={() => handleRemoveSegment(index)}
                onChange={next => {
                  setSegments(prev =>
                    prev.map((s, i) => (i === index ? next : s)),
                  )
                  if (index === 0) setLanguageCode(next.languageCode)
                }}
                onRequestSubmit={() => entryFormRef.current?.requestSubmit()}
                runAtPicker={
                  index === activeIndex && scheduleActive ? (
                    <RunAtButton
                      value={scheduledRunAt}
                      open={runAtPickerOpen}
                      disabled={
                        isSubmitting || (hasVideo && scheduledRunAt === null)
                      }
                      disabledReason={
                        hasVideo ? t("schedule.unavailableVideo") : undefined
                      }
                      onClick={() => {
                        setCreatorPanelOpen(false)
                        setRunAtPickerOpen(!runAtPickerOpen)
                      }}
                    />
                  ) : undefined
                }
                scheduled={scheduledRunAt !== null}
                linkCardDisabled={!makesLinkCard}
                cardIndex={cardIndex}
                onChooseCard={
                  creatorMode ? () => setCardSegmentId(segment.id) : undefined
                }
                formActions={formActions}
                // 予約では、先頭の投稿の制限がスレッド全体に使われる
                sharedPostGate={
                  scheduledRunAt !== null && index > 0
                    ? rootSegment.postGate
                    : null
                }
                counterTargets={counterTargets}
                estimatedEntryUrl={estimatedEntryUrl}
              />
            ))}

            {status !== null && (
              <div
                id="status"
                aria-live="polite"
                className={`${ui["base-component"]} ${ui["toolbar"]}`}
                style={{ color: statusColor }}
              >
                {status.format(translator)}
              </div>
            )}
          </form>
        </div>
      </>
    )
  },
)

export default Component
