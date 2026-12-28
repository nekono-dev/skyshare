/**
 * 投稿フォームで使う下書き・予約・認証・共有などのダイアログをまとめて表示する。
 * 開閉状態と処理は投稿フォーム本体が管理する。
 */
import { type Dispatch, type SetStateAction } from "react"
import { useT } from "@/components/i18n/useTranslation"
import Loading from "@/components/common/Loading"
import SettingsDialog from "@/components/common/dialog/SettingsDialog"
import TabButtons, {
  panelId,
  tabId,
} from "@/components/common/section/TabButtons"
import ChoiceDialog from "@/components/common/dialog/ChoiceDialog"
import DraftListPanel from "@/components/composer/ThreadComposer/DraftListPanel"
import ScheduleList from "@/components/composer/ThreadComposer/ScheduleList"
import IntentShareDialog, {
  type IntentShareRequest,
} from "@/components/share/IntentShareDialog"
import styles from "./index.module.css"
import type { useDraftFlow } from "../hooks/useDraftFlow"
import type { useScheduleFlow } from "../hooks/useScheduleFlow"

type DraftFlow = ReturnType<typeof useDraftFlow>
type ScheduleFlow = ReturnType<typeof useScheduleFlow>

type Props = Pick<
  DraftFlow,
  | "applyDraftToForm"
  | "draftItems"
  | "draftListError"
  | "draftListLoading"
  | "hasMoreDrafts"
  | "loadMoreDrafts"
  | "draftModalOpen"
  | "setDraftModalOpen"
  | "setDraftItems"
  | "requestNavigation"
> &
  Pick<
    ScheduleFlow,
    "scheduleLoading" | "setupGuideOpen" | "setSetupGuideOpen"
  > & {
    entryFormId: string
    draftTab: "drafts" | "schedules"
    setDraftTab: Dispatch<SetStateAction<"drafts" | "schedules">>
    /** 真なら予約のタブを出さない（予約を使えないお試し表示） */
    schedulesHidden: boolean
    scheduleRegistered: boolean | null
    applyScheduleToForm: (id: string) => Promise<void>
    shareRequest: IntentShareRequest | null
    setShareRequest: Dispatch<SetStateAction<IntentShareRequest | null>>
  }

/**
 * 投稿フォームのダイアログ群（読み込み中の表示・下書きと予約の一覧・確認・認証・共有）を描画する。
 * 開閉の状態と処理は投稿フォームの本体（フック）が持ち、この部品は描画と操作の受け渡しだけを行う。
 */
const ComposerDialogs = (props: Props) => {
  const {
    applyDraftToForm,
    draftItems,
    draftListError,
    draftListLoading,
    hasMoreDrafts,
    loadMoreDrafts,
    draftModalOpen,
    setDraftModalOpen,
    setDraftItems,
    requestNavigation,
    scheduleLoading,
    setupGuideOpen,
    setSetupGuideOpen,
    entryFormId,
    draftTab,
    setDraftTab,
    schedulesHidden,
    scheduleRegistered,
    applyScheduleToForm,
    shareRequest,
    setShareRequest,
  } = props
  const { t } = useT()
  return (
    <>
      {scheduleLoading && (
        <Loading overlay message={t("schedule.loadingEdit")} />
      )}

      <SettingsDialog
        open={draftModalOpen}
        onClose={() => setDraftModalOpen(false)}
        title={t("post.composer.draftListTitle")}
        width="lg"
      >
        <TabButtons
          idPrefix={`${entryFormId}-drafts`}
          ariaLabel={t("post.composer.draftListTitle")}
          items={[
            { key: "drafts", label: t("post.composer.draftsTab") },
            ...(schedulesHidden
              ? []
              : [
                  {
                    key: "schedules" as const,
                    label: t("post.composer.schedulesTab"),
                  },
                ]),
          ]}
          value={draftTab}
          onChange={setDraftTab}
        />
        <div
          className={styles["draft-list-body"]}
          role="tabpanel"
          id={panelId(`${entryFormId}-drafts`, "drafts")}
          aria-labelledby={tabId(`${entryFormId}-drafts`, "drafts")}
          hidden={draftTab !== "drafts"}
        >
          <DraftListPanel
            items={draftItems}
            loading={draftListLoading}
            hasMore={hasMoreDrafts}
            onLoadMore={loadMoreDrafts}
            error={draftListError ? t(draftListError) : undefined}
            onSelectDraft={draft => {
              setDraftModalOpen(false)
              applyDraftToForm(draft)
              setDraftItems(prev => prev.filter(item => item.id !== draft.id))
            }}
          />
        </div>
        <div
          className={styles["draft-list-body"]}
          role="tabpanel"
          id={panelId(`${entryFormId}-drafts`, "schedules")}
          aria-labelledby={tabId(`${entryFormId}-drafts`, "schedules")}
          hidden={draftTab !== "schedules"}
        >
          <ScheduleList
            active={draftModalOpen && draftTab === "schedules"}
            onSelect={id => void applyScheduleToForm(id)}
            onOpenSettings={
              scheduleRegistered === false
                ? () => {
                    setDraftModalOpen(false)
                    requestNavigation("/settings/")
                  }
                : undefined
            }
          />
        </div>
      </SettingsDialog>

      <ChoiceDialog
        open={setupGuideOpen}
        onClose={() => setSetupGuideOpen(false)}
        ariaLabel={t("schedule.setupGuide.title")}
        description={t("schedule.setupGuide.message")}
        buttons={[
          {
            key: "openSettings",
            label: t("schedule.setupGuide.open"),
            variant: "blue",
            onClick: () => {
              setSetupGuideOpen(false)
              requestNavigation("/settings/")
            },
          },
          {
            key: "close",
            label: t("schedule.setupGuide.close"),
            variant: "gray",
            onClick: () => setSetupGuideOpen(false),
          },
        ]}
      />

      <IntentShareDialog
        request={shareRequest}
        keepOpenOnSelect
        onClose={() => setShareRequest(null)}
      />
    </>
  )
}

export default ComposerDialogs
