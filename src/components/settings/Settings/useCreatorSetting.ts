/**
 * クリエイターモードの設定を読み書きする React フック。どこで変えても、開いている画面すべてに反映する。
 */
import { useSyncExternalStore } from "react"
import {
    CREATOR_SETTING_DEFAULTS,
    readCreatorSetting,
    subscribeCreatorSettings,
    writeCreatorSetting,
    type CreatorSettingName,
} from "@/lib/settings/creatorModeSettings"

/**
 * Input: `name`: 設定の名前
 * Output: `[今の値, 変更する関数]`。サーバーでの描画と最初の描画では既定値
 */
export const useCreatorSetting = (
    name: CreatorSettingName,
): [boolean, (next: boolean) => void] => [
    useSyncExternalStore(
        subscribeCreatorSettings,
        () => readCreatorSetting(name),
        () => CREATOR_SETTING_DEFAULTS[name],
    ),
    next => writeCreatorSetting(name, next),
]
