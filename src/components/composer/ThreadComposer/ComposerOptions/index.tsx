/**
 * 「投稿の設定」の画面に並べる、共有の内容・投稿後の設定・固定表示の切り替え。
 *
 * - スレッドのどの投稿から開いても同じ値を扱う（返信・ラベルなどは投稿ごと）。
 * - 値の保存は投稿フォームの本体が行う。
 */
import { useT } from "@/components/i18n/useTranslation"
import SettingList from "@/components/settings/SettingList"
import type { useShareToggles } from "@/components/settings/Settings/useShareToggles"

type Props = {
  disabled: boolean
  shareToggles: ReturnType<typeof useShareToggles>
  syncGateDefaultAfterPost: boolean
  onSyncGateDefaultAfterPostChange: (next: boolean) => void
  effectivePinnedFormDisabled: boolean
  timelineHidden: boolean
  onPinnedFormDisabledChange: (next: boolean) => void
}

const ComposerOptions = ({
  disabled,
  shareToggles,
  syncGateDefaultAfterPost,
  onSyncGateDefaultAfterPostChange,
  effectivePinnedFormDisabled,
  timelineHidden,
  onPinnedFormDisabledChange,
}: Props) => {
  const { t } = useT()
  return (
    <SettingList
      items={[
        {
          key: "composer-manualImageAttach",
          label: t("settings.manualImageAttach.label"),
          description: t("post.settings.manualImageAttachNote"),
          checked: shareToggles.manualImageAttach,
          disabled,
          onCheckedChange: shareToggles.onManualImageAttachChange,
        },
        {
          key: "composer-preferSkyshareLinkCard",
          label: t("settings.linkCardPriority.label"),
          checked: shareToggles.preferSkyshareLinkCard,
          disabled: disabled || shareToggles.manualImageAttach,
          onCheckedChange: shareToggles.onPreferSkyshareLinkCardChange,
        },
        {
          key: "composer-truncateIntentText",
          label: t("settings.truncateIntentText.label"),
          checked: shareToggles.truncateIntentText,
          disabled: disabled || shareToggles.manualImageAttach,
          onCheckedChange: shareToggles.onTruncateIntentTextChange,
        },
        {
          key: "composer-syncGateDefaultAfterPost",
          label: t("settings.syncGate.label"),
          checked: syncGateDefaultAfterPost,
          disabled,
          onCheckedChange: onSyncGateDefaultAfterPostChange,
        },
        {
          key: "composer-pinnedFormDisabled",
          label: t("settings.pinnedFormDisabled.label"),
          checked: effectivePinnedFormDisabled,
          disabled: disabled || timelineHidden,
          onCheckedChange: onPinnedFormDisabledChange,
        },
      ]}
    />
  )
}

export default ComposerOptions
