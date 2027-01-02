/**
 * 投稿後に開く共有先（6 択）と、保存している 2 つの設定値の対応を確かめる。
 */
import { describe, expect, it } from "vitest"
import { AUTO_POPUP_TARGETS } from "@/lib/share/autoPopupTarget"
import {
    fromShareTarget,
    SHARE_TARGETS,
    toShareTarget,
} from "@/lib/share/shareTarget"

describe("share target", () => {
    it.each(AUTO_POPUP_TARGETS)(
        "ポップアップを開く設定で %s なら、同じ共有先になる",
        autoPopupTarget => {
            expect(
                toShareTarget({
                    popupIntentInsteadOfWebshare: true,
                    autoPopupTarget,
                }),
            ).toBe(autoPopupTarget)
        },
    )

    it.each(AUTO_POPUP_TARGETS)(
        "ポップアップを開かない設定なら、%s が残っていても共有メニューになる",
        autoPopupTarget => {
            expect(
                toShareTarget({
                    popupIntentInsteadOfWebshare: false,
                    autoPopupTarget,
                }),
            ).toBe("menu")
        },
    )

    it.each(SHARE_TARGETS)(
        "%s を保存して読み戻すと、同じ共有先になる",
        target => {
            const saved = fromShareTarget(target)
            expect(
                toShareTarget({
                    popupIntentInsteadOfWebshare:
                        saved.popupIntentInsteadOfWebshare,
                    autoPopupTarget: saved.autoPopupTarget ?? "taittsuu",
                }),
            ).toBe(target)
        },
    )

    it("共有メニューを選んでも、前に選んだ共有先を書き換えない", () => {
        expect(fromShareTarget("menu").autoPopupTarget).toBeUndefined()
    })
})
