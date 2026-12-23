/**
 * 予約投稿を使うかの設定をブラウザに保持する。
 *
 * - 有効にした利用者についてだけ Chronosky に問い合わせるため、既定は無効にする。
 * - SSR や localStorage の利用不可時は、無効として扱う。
 */

const SCHEDULE_ENABLED_KEY = "scheduleEnabled"

/** 予約投稿を有効にしているか */
export const readScheduleEnabledSetting = (): boolean => {
    if (typeof window === "undefined") return false
    try {
        return window.localStorage.getItem(SCHEDULE_ENABLED_KEY) === "true"
    } catch {
        return false
    }
}

/** 予約投稿の有効・無効を保存する。保存に失敗しても例外を投げない */
export const writeScheduleEnabledSetting = (value: boolean): void => {
    if (typeof window === "undefined") return
    try {
        window.localStorage.setItem(SCHEDULE_ENABLED_KEY, String(value))
    } catch {
        // 保存できない環境では、次に開いたときに無効へ戻る
    }
}
