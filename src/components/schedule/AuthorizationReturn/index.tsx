/**
 * Chronosky の権限を加える OAuth の戻りを完了し、結果を全ページ共通で表示する。
 *
 * - 戻り値は再送防止のため先に URL から除き、SameSite cookie が届かない OAuth 戻りはこのページから完了する。
 * - API クライアントは戻り値がある場合だけ読み込む。
 */
import { useEffect, useState } from "react"
import ChoiceDialog from "@/components/common/dialog/ChoiceDialog"
import { useT } from "@/components/i18n/useTranslation"
import { readAuthorizationFragment } from "@/lib/oauth/callbackFragment"
import { notifyScheduleChange } from "@/components/schedule/ScheduleSetting/useScheduleAvailability"

/**
 * 認可の戻りの結果から、表示する文言のキーを決める。
 *
 * Example: `authResultKey("ok")` → `"schedule.connection.authorized"`、未知の分類は汎用の失敗の文言
 */
export const authResultKey = (
  result: string,
):
  | "schedule.connection.authorized"
  | "schedule.authResult.Denied"
  | "schedule.authResult.AccountMismatch"
  | "schedule.authResult.failed" => {
  switch (result) {
    case "ok":
      return "schedule.connection.authorized"
    case "Denied":
      return "schedule.authResult.Denied"
    case "AccountMismatch":
      return "schedule.authResult.AccountMismatch"
    default:
      return "schedule.authResult.failed"
  }
}

export const Component = () => {
  const { t } = useT()
  const [result, setResult] = useState<string | null>(null)

  useEffect(() => {
    const returned = readAuthorizationFragment(
      window.location.hash,
      "chronosky",
    )
    if (!returned) return
    const url = new URL(window.location.href)
    url.hash = ""
    window.history.replaceState(window.history.state, "", url.toString())
    let cancelled = false
    void (async () => {
      let next: string
      try {
        const { completeSessionAuthorization } =
          await import("@/client/openapi/client")
        const res = await completeSessionAuthorization(returned)
        next = res.status === 200 ? res.data.result : "failed"
      } catch {
        next = "failed"
      }
      if (cancelled) return
      setResult(next)
      if (next === "ok") notifyScheduleChange()
    })()
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <ChoiceDialog
      open={result !== null}
      onClose={() => setResult(null)}
      ariaLabel={t("schedule.authResult.title")}
      description={result === null ? undefined : t(authResultKey(result))}
      buttons={[
        {
          key: "close",
          label: t("schedule.authResult.close"),
          variant: "blue",
          onClick: () => setResult(null),
        },
      ]}
    />
  )
}

export default Component
