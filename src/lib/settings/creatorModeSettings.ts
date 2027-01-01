/**
 * クリエイターモードの設定を、ブラウザごとに保存する。
 *
 * - 設定画面と、同じ画面に複数ある投稿フォームで値をそろえるため、変更を購読できるようにする。
 * - SSR や localStorage を使えないとき、読み書きに失敗したときは既定値を使う。
 */

/** 設定の名前（localStorage のキー）と既定値 */
export const CREATOR_SETTING_DEFAULTS = {
    /** クリエイターモードを使うか */
    creatorMode: false,
    /** 投稿フォームに切り替えのボタンを出すか */
    creatorModeButton: true,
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
    listeners.add(listener)
    window.addEventListener("storage", listener)
    return () => {
        listeners.delete(listener)
        window.removeEventListener("storage", listener)
    }
}
