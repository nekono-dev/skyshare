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
  | "reloadDrafts"
  | "draftModalOpen"
  | "setDraftModalOpen"
  | "setDraftItems"
  | "requestNavigation"
> &
  Pick<ScheduleFlow, "scheduleLoading"> & {
    entryFormId: string
    draftTab: "drafts" | "schedules"
    setDraftTab: Dispatch<SetStateAction<"drafts" | "schedules">>
    /** 予約のタブを出すか（予約投稿がオンか、待機中の予約が残っているとき） */
    schedulesShown: boolean
    /** 予約の一覧の出し方。切っている間は取り消しだけにし、Chronosky に接続できていなければ設定へ案内する */
    scheduleList: {
      legacyOnly: boolean
      cancelOnly: boolean
      needsSetup: boolean
    }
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
    reloadDrafts,
    draftModalOpen,
    setDraftModalOpen,
    setDraftItems,
    requestNavigation,
    scheduleLoading,
    entryFormId,
    draftTab,
    setDraftTab,
    schedulesShown,
    scheduleList,
    applyScheduleToForm,
    shareRequest,
    setShareRequest,
  } = props
  const { t } = useT()
  const title = t(
    schedulesShown ? "post.composer.draftListTitle" : "post.composer.draftsTab",
  )
  const tab = schedulesShown ? draftTab : "drafts"
  return (
    <>
      {scheduleLoading && (
        <Loading overlay message={t("schedule.loadingEdit")} />
      )}

      <SettingsDialog
        open={draftModalOpen}
        onClose={() => setDraftModalOpen(false)}
        title={title}
        width="lg"
      >
        {schedulesShown && (
          <TabButtons
            idPrefix={`${entryFormId}-drafts`}
            ariaLabel={title}
            items={[
              { key: "drafts", label: t("post.composer.draftsTab") },
              { key: "schedules", label: t("post.composer.schedulesTab") },
            ]}
            value={tab}
            onChange={setDraftTab}
          />
        )}
        <div
          className={styles["draft-list-body"]}
          role="tabpanel"
          id={panelId(`${entryFormId}-drafts`, "drafts")}
          aria-labelledby={tabId(`${entryFormId}-drafts`, "drafts")}
          hidden={tab !== "drafts"}
        >
          <DraftListPanel
            items={draftItems}
            loading={draftListLoading}
            hasMore={hasMoreDrafts}
            onLoadMore={loadMoreDrafts}
            onReload={reloadDrafts}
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
          hidden={tab !== "schedules"}
        >
          <ScheduleList
            active={draftModalOpen && tab === "schedules"}
            legacyOnly={scheduleList.legacyOnly}
            cancelOnly={scheduleList.cancelOnly}
            onSelect={id => void applyScheduleToForm(id)}
            onOpenSettings={
              scheduleList.needsSetup
                ? () => {
                    setDraftModalOpen(false)
                    requestNavigation("/settings/")
                  }
                : undefined
            }
          />
        </div>
      </SettingsDialog>

      <IntentShareDialog
        request={shareRequest}
        keepOpenOnSelect
        onClose={() => setShareRequest(null)}
      />
    </>
  )
}

export default ComposerDialogs
