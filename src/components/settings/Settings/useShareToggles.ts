/**
 * 共有系の設定（共有方法・自動ポップアップ先・画像の手動添付・長文省略・リンクカード優先・
 * Mastodon/Misskey のインスタンスドメイン）の state と localStorage への保存を持つフック。
 *
 * - `PostForm` と `Settings` の両方が使い、どちらで変えても同じ保存先に書く。
 * - 画像の手動添付が ON の間、長文省略は OFF として扱い保存値も OFF にして、表示と保存を一致させる。
 *   リンクカード優先は適用しないだけで保存値は書き換えない（操作不能の表示は呼び出し側が行う）。
 * - 初期値は SSR と同じ固定値にし、マウント後の `reload()` で実値を反映する（ハイドレーション不一致を避けるため）。
 */
import { useCallback, useEffect, useState } from "react"
import {
    DEFAULT_AUTO_POPUP_TARGET,
    DEFAULT_LINK_CARD_PRIORITY,
    readAutoPopupTargetSetting,
    readLinkCardPrioritySetting,
    readManualImageAttachSetting,
    readMastodonInstanceDomainSetting,
    readMisskeyInstanceDomainSetting,
    readPopupIntentInsteadOfWebshareSetting,
    readTruncateIntentTextSetting,
    removeMastodonInstanceDomainSetting,
    removeMisskeyInstanceDomainSetting,
    writeAutoPopupTargetSetting,
    writeLinkCardPrioritySetting,
    writeManualImageAttachSetting,
    writeMastodonInstanceDomainSetting,
    writeMisskeyInstanceDomainSetting,
    writePopupIntentInsteadOfWebshareSetting,
    writeTruncateIntentTextSetting,
} from "@/lib/settings/shareSettings"
import type { AutoPopupTarget } from "@/lib/share/autoPopupTarget"
import {
    fromShareTarget,
    toShareTarget,
    type ShareTarget,
} from "@/lib/share/shareTarget"
import { isValidInstanceDomain } from "@/lib/share/intent"

export type UseShareTogglesResult = {
    popupIntentInsteadOfWebshare: boolean
    autoPopupTarget: AutoPopupTarget
    /** 投稿後に開く共有先。上の 2 つの値を 1 つの選択として見せたもの */
    shareTarget: ShareTarget
    manualImageAttach: boolean
    /** X/タイッツー向け共有文の長文省略。manualImageAttachがtrueの間は常にfalse */
    truncateIntentText: boolean
    /** 「Skyshareのリンクカードを優先表示」の保存値（ManualImageAttach による補正はしない） */
    preferSkyshareLinkCard: boolean
    /** 共有文に適用する実効値。ManualImageAttach がtrueの間は常にfalse */
    effectivePreferSkyshareLinkCard: boolean
    /** Mastodonインスタンスのドメイン（例: "mastodon.social"）。未設定は空文字 */
    mastodonInstanceDomain: string
    /** Misskeyインスタンスのドメイン（例: "misskey.io"）。未設定は空文字 */
    misskeyInstanceDomain: string
    onPopupIntentInsteadOfWebshareChange: (next: boolean) => void
    onAutoPopupTargetChange: (next: AutoPopupTarget) => void
    onShareTargetChange: (next: ShareTarget) => void
    onManualImageAttachChange: (next: boolean) => void
    onTruncateIntentTextChange: (next: boolean) => void
    onPreferSkyshareLinkCardChange: (next: boolean) => void
    onMastodonInstanceDomainChange: (next: string) => void
    onMisskeyInstanceDomainChange: (next: string) => void
    /** localStorage上の最新値を読み直し、stateへ反映する（書き込みは行わない） */
    reload: () => void
}

/**
 * 共有系設定一式の state と変更ハンドラを提供する。
 *
 * Input:
 * - なし
 *
 * Output:
 * - 現在値、各設定の変更ハンドラ、および明示的な再読み込み用の `reload`
 */
export const useShareToggles = (): UseShareTogglesResult => {
    // 初期値は必ずSSR時と同じ固定値（localStorageを読まない）にする。
    // 実際の値は、マウント後の useEffect（reload）でのみ反映する。
    const [popupIntentInsteadOfWebshare, setPopupIntentInsteadOfWebshare] =
        useState(false)
    const [autoPopupTarget, setAutoPopupTarget] = useState<AutoPopupTarget>(
        DEFAULT_AUTO_POPUP_TARGET,
    )
    const [manualImageAttach, setManualImageAttach] = useState(false)
    const [truncateIntentText, setTruncateIntentText] = useState(false)
    const [preferSkyshareLinkCard, setPreferSkyshareLinkCard] = useState(
        DEFAULT_LINK_CARD_PRIORITY,
    )
    const [mastodonInstanceDomain, setMastodonInstanceDomain] = useState("")
    const [misskeyInstanceDomain, setMisskeyInstanceDomain] = useState("")

    const onPopupIntentInsteadOfWebshareChange = (next: boolean) => {
        setPopupIntentInsteadOfWebshare(next)
        writePopupIntentInsteadOfWebshareSetting(next)
    }

    const onAutoPopupTargetChange = (next: AutoPopupTarget) => {
        setAutoPopupTarget(next)
        writeAutoPopupTargetSetting(next)
    }

    const onShareTargetChange = (next: ShareTarget) => {
        const settings = fromShareTarget(next)
        onPopupIntentInsteadOfWebshareChange(
            settings.popupIntentInsteadOfWebshare,
        )
        if (settings.autoPopupTarget !== undefined)
            onAutoPopupTargetChange(settings.autoPopupTarget)
    }

    /**
     * ManualImageAttach の変更を反映する。
     *
     * 処理の趣旨:
     * - ONにする場合のみ、skyshare URLを付けない設定と矛盾する TruncateIntentText を
     *   強制OFFにし、保存値もOFFへ更新する（UI表示と保存値の不整合を作らないため）。
     *   OFFへ戻しても TruncateIntentText は自動では復帰しない。
     *
     * Input:
     * - `next`: 変更後の値
     */
    const onManualImageAttachChange = (next: boolean) => {
        setManualImageAttach(next)
        writeManualImageAttachSetting(next)
        if (next) {
            setTruncateIntentText(false)
            writeTruncateIntentTextSetting(false)
        }
    }

    /**
     * TruncateIntentText の変更を反映する。
     *
     * 処理の趣旨:
     * - ManualImageAttach がONの間は操作を無視する（強制OFFを維持するため）。
     *
     * Input:
     * - `next`: 変更後の値
     */
    const onTruncateIntentTextChange = (next: boolean) => {
        if (manualImageAttach) {
            return
        }
        setTruncateIntentText(next)
        writeTruncateIntentTextSetting(next)
    }

    /**
     * 「Skyshareのリンクカードを優先表示」の変更を反映する。
     *
     * 処理の趣旨:
     * - ManualImageAttach がONの間は操作を無視する（切り替えは操作不能の表示になるため）。
     *
     * Input:
     * - `next`: 変更後の値
     */
    const onPreferSkyshareLinkCardChange = (next: boolean) => {
        if (manualImageAttach) {
            return
        }
        setPreferSkyshareLinkCard(next)
        writeLinkCardPrioritySetting(next)
    }

    /**
     * Mastodonインスタンスのドメインの変更を反映する。
     *
     * 処理の趣旨:
     * - 入力中の表示（state）は常に更新するが、localStorageへの保存は妥当な形式の場合のみ行う。
     *   入力途中の不正な値を保存してしまわないようにするため。空文字が明示的に指定された
     *   場合は、保存済みの値そのものを削除する（空文字での上書きではなく明示的な削除）。
     *
     * Input:
     * - `next`: 変更後のドメイン文字列
     */
    const onMastodonInstanceDomainChange = (next: string) => {
        setMastodonInstanceDomain(next)

        if (isValidInstanceDomain(next)) {
            writeMastodonInstanceDomainSetting(next)
        } else if (next.trim() === "") {
            removeMastodonInstanceDomainSetting()
        }
    }

    /**
     * Misskeyインスタンスのドメインの変更を反映する。
     *
     * 処理の趣旨:
     * - Mastodonと同じく、入力中の表示（state）は常に更新し、localStorageへの保存は
     *   妥当な形式の場合のみ行う。空文字が指定された場合は保存済みの値を削除する。
     *
     * Input:
     * - `next`: 変更後のドメイン文字列
     */
    const onMisskeyInstanceDomainChange = (next: string) => {
        setMisskeyInstanceDomain(next)

        if (isValidInstanceDomain(next)) {
            writeMisskeyInstanceDomainSetting(next)
        } else if (next.trim() === "") {
            removeMisskeyInstanceDomainSetting()
        }
    }

    /**
     * localStorage上の最新値を読み直し、stateへ反映する。
     *
     * 処理の趣旨:
     * - 他画面での変更や、Astroのクライアント側ページ遷移でこのフックのReactインスタンスが
     *   再マウントされずに再利用される場合に、呼び出し側から明示的に呼び出して最新状態へ
     *   同期するために提供する。
     * - ManualImageAttachがONで TruncateIntentText の保存値がtrueの場合は、保存値もOFFへ補正する。
     *
     * Output:
     * - なし（stateを最新のlocalStorage値へ置き換える）
     */
    const reload = useCallback(() => {
        setPopupIntentInsteadOfWebshare(
            readPopupIntentInsteadOfWebshareSetting(false),
        )
        setAutoPopupTarget(
            readAutoPopupTargetSetting(DEFAULT_AUTO_POPUP_TARGET),
        )
        const nextManualImageAttach = readManualImageAttachSetting(false)
        setManualImageAttach(nextManualImageAttach)
        const savedTruncate = readTruncateIntentTextSetting(false)
        if (nextManualImageAttach && savedTruncate) {
            writeTruncateIntentTextSetting(false)
        }
        setTruncateIntentText(nextManualImageAttach ? false : savedTruncate)
        setPreferSkyshareLinkCard(
            readLinkCardPrioritySetting(DEFAULT_LINK_CARD_PRIORITY),
        )
        setMastodonInstanceDomain(readMastodonInstanceDomainSetting(""))
        setMisskeyInstanceDomain(readMisskeyInstanceDomainSetting(""))
    }, [])

    // マウント直後に一度だけ実行し、固定初期値から実際のlocalStorage値へ更新する。
    useEffect(() => {
        reload()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    return {
        popupIntentInsteadOfWebshare,
        autoPopupTarget,
        shareTarget: toShareTarget({
            popupIntentInsteadOfWebshare,
            autoPopupTarget,
        }),
        manualImageAttach,
        truncateIntentText,
        preferSkyshareLinkCard,
        effectivePreferSkyshareLinkCard:
            !manualImageAttach && preferSkyshareLinkCard,
        mastodonInstanceDomain,
        misskeyInstanceDomain,
        onPopupIntentInsteadOfWebshareChange,
        onAutoPopupTargetChange,
        onShareTargetChange,
        onManualImageAttachChange,
        onTruncateIntentTextChange,
        onPreferSkyshareLinkCardChange,
        onMastodonInstanceDomainChange,
        onMisskeyInstanceDomainChange,
        reload,
    }
}
