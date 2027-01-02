/**
 * クリエイターモードの設定を、ブラウザごとに保存する。
 *
 * - 設定画面と、同じ画面に複数ある投稿フォームで値をそろえるため、変更を購読できるようにする。
 * - SSR や localStorage を使えないとき、読み書きに失敗したときは既定値を使う。
 * - 以前の方式で予約投稿を使っていた人は、モードと予約投稿をオンで始める。
 */

/** 設定の名前（localStorage のキー）と既定値 */
export const CREATOR_SETTING_DEFAULTS = {
    /** クリエイターモードを使うか */
    creatorMode: false,
    /** 投稿フォームに切り替えのボタンを出すか */
    creatorModeButton: true,
    /** 予約投稿を使うか。クリエイターモードがオンの間だけ効く */
    scheduleEnabled: false,
    /** bluefeed と連携するか。クリエイターモードがオンの間だけ効く */
    bluefeedEnabled: false,
}

export type CreatorSettingName = keyof typeof CREATOR_SETTING_DEFAULTS

const listeners = new Set<() => void>()

/**
 * 設定を読む。
 *
 * Input: `name`: 設定の名前
 * Output: 保存した値。未保存・読めないときは既定値
 */
export const readCreatorSetting = (name: CreatorSettingName): boolean => {
    const fallback = CREATOR_SETTING_DEFAULTS[name]
    if (typeof window === "undefined") return fallback
    try {
        const raw = window.localStorage.getItem(name)
        return raw === null ? fallback : raw === "true"
    } catch {
        return fallback
    }
}

/** 一度でも選んだ設定か（既定値のままではないか） */
export const hasCreatorSetting = (name: CreatorSettingName): boolean => {
    try {
        return window.localStorage.getItem(name) !== null
    } catch {
        return false
    }
}

/** 以前の方式が、予約投稿の登録の有無を最大 7 日残す cookie。値は URI エンコードした JSON */
const LEGACY_SCHEDULE_COOKIE = "skyshare_schedule"

/**
 * 以前の方式で予約投稿を有効にしていた人の設定を、最初の 1 回だけ引き継ぐ。
 *
 * Example: cookie が `skyshare_schedule={"registered":true}` で、予約投稿が未設定 → モードと予約投稿をオンにする
 */
const adoptLegacySchedule = (): void => {
    if (hasCreatorSetting("scheduleEnabled")) return
    const value = document.cookie
        .split("; ")
        .find(part => part.startsWith(`${LEGACY_SCHEDULE_COOKIE}=`))
        ?.slice(LEGACY_SCHEDULE_COOKIE.length + 1)
    if (!value) return
    try {
        if (JSON.parse(decodeURIComponent(value)).registered !== true) return
    } catch {
        return
    }
    writeCreatorSetting("scheduleEnabled", true)
    writeCreatorSetting("creatorMode", true)
}

/** 設定を保存し、購読中の画面へ知らせる */
export const writeCreatorSetting = (
    name: CreatorSettingName,
    value: boolean,
): void => {
    try {
        window.localStorage.setItem(name, String(value))
    } catch {
        // 保存できなくても、画面の操作は止めない
    }
    listeners.forEach(listener => listener())
}

/** 設定の変更を購読する。別のタブでの変更も受け取る。戻り値は購読をやめる関数 */
export const subscribeCreatorSettings = (
    listener: () => void,
): (() => void) => {
    adoptLegacySchedule()
    listeners.add(listener)
    window.addEventListener("storage", listener)
    return () => {
        listeners.delete(listener)
        window.removeEventListener("storage", listener)
    }
}
