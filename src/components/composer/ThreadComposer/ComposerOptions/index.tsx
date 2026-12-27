/**
 * 投稿フォームの共有方法、投稿後の設定、固定表示のオプションを表示する。
 * 値の保存と画面状態は投稿フォーム本体が管理する。
 */
import { useT } from "@/components/i18n/useTranslation"
import ShareTargetSelect from "@/components/common/select/ShareTargetSelect"
import Collapsible from "@/components/common/section/Collapsible"
import ToggleSwitch from "@/components/common/input/ToggleSwitch"
import type { useShareToggles } from "@/components/settings/Settings/useShareToggles"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

type Props = {
  isSubmitting: boolean
  /** 予約として送るか。共有画面を開かないため、共有先を選べなくする */
  scheduled: boolean
  shareToggles: ReturnType<typeof useShareToggles>
  syncGateDefaultAfterPost: boolean
  onSyncGateDefaultAfterPostChange: (next: boolean) => void
  effectivePinnedFormDisabled: boolean
  timelineHidden: boolean
  onPinnedFormDisabledChange: (next: boolean) => void
}

/**
 * 投稿後に開く共有先と、「詳細オプション」（共有の内容・投稿後の設定・固定表示）を描画する。
 * 値の保存と画面の状態は投稿フォームの本体が持ち、この部品は値の表示と操作だけを行う。
 */
const ComposerOptions = ({
  isSubmitting,
  scheduled,
  shareToggles,
  syncGateDefaultAfterPost,
  onSyncGateDefaultAfterPostChange,
  effectivePinnedFormDisabled,
  timelineHidden,
  onPinnedFormDisabledChange,
}: Props) => {
  const { t } = useT()
  return (
    <div className={styles.container}>
      <ShareTargetSelect
        value={shareToggles.shareTarget}
        onChange={shareToggles.onShareTargetChange}
        disabled={isSubmitting || scheduled}
        note={scheduled ? t("post.shareTarget.scheduled") : undefined}
      />
      {/* 情報量を抑えるため、初期状態は閉じて表示する。 */}
      <Collapsible label={t("post.composer.moreOptions")}>
        <div className={ui["toggle-box"]}>
          <ToggleSwitch
            checked={shareToggles.manualImageAttach}
            disabled={isSubmitting}
            label={t("post.composer.manualImageAttach")}
            onCheckedChange={shareToggles.onManualImageAttachChange}
          />
          <ToggleSwitch
            checked={shareToggles.preferSkyshareLinkCard}
            disabled={isSubmitting || shareToggles.manualImageAttach}
            label={t("post.composer.linkCardPriority")}
            onCheckedChange={shareToggles.onPreferSkyshareLinkCardChange}
          />
          <ToggleSwitch
            checked={shareToggles.truncateIntentText}
            disabled={isSubmitting || shareToggles.manualImageAttach}
            label={t("post.composer.truncateIntentText")}
            onCheckedChange={shareToggles.onTruncateIntentTextChange}
          />
          <ToggleSwitch
            checked={syncGateDefaultAfterPost}
            disabled={isSubmitting}
            label={t("settings.syncGate.label")}
            onCheckedChange={onSyncGateDefaultAfterPostChange}
          />
          <ToggleSwitch
            checked={effectivePinnedFormDisabled}
            disabled={isSubmitting || timelineHidden}
            label={t("settings.pinnedFormDisabled.label")}
            onCheckedChange={onPinnedFormDisabledChange}
          />
        </div>
      </Collapsible>
    </div>
  )
}

export default ComposerOptions
