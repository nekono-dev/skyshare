/**
 * 投稿の内容から共有文を作り、選んだ SNS の投稿画面をポップアップで開く。
 *
 * - 長文の省略と投稿先のドメインの設定は、画面を開いた後に変わり得るため、開くたびに読み直す。
 */
import {
    readMastodonInstanceDomainSetting,
    readMisskeyInstanceDomainSetting,
    readTruncateIntentTextSetting,
    resolveMastodonInstanceDomain,
    resolveMisskeyInstanceDomain,
} from "@/lib/settings/shareSettings"
import {
    buildIntentText,
    buildIntentUrl,
    resolveTruncateLimit,
    type IntentTarget,
} from "@/lib/share/intent"
import { openIntentPopup } from "./openIntentPopup"

export type IntentShareRequest = {
    /** intent テキストの元になる投稿本文 */
    postText: string
    /** 発行済み skyshare entry の URL（無ければ `null`） */
    entryUrl: string | null
    /** 投稿に添付されたリンクカードの元URL（無ければ空文字） */
    linkCardUrl: string
}

/** 投稿先のドメイン。X・タイッツーは空文字、保存値が不正な形式なら null */
const resolveDomain = (target: IntentTarget): string | null => {
    if (target === "mastodon")
        return resolveMastodonInstanceDomain(
            readMastodonInstanceDomainSetting(""),
        )
    if (target === "misskey")
        return resolveMisskeyInstanceDomain(
            readMisskeyInstanceDomainSetting(""),
        )
    return ""
}

/** その SNS へ共有できるか（投稿先のドメインの設定が不正な形式なら偽） */
export const canShareTo = (target: IntentTarget): boolean =>
    resolveDomain(target) !== null

/** 選んだ SNS の投稿画面を開く。共有できない SNS では何もしない */
export const openIntentShare = (
    target: IntentTarget,
    { postText, entryUrl, linkCardUrl }: IntentShareRequest,
): void => {
    const domain = resolveDomain(target)
    if (domain === null) return
    const text = buildIntentText(postText, entryUrl ?? "", linkCardUrl, {
        truncateLimit: resolveTruncateLimit(
            target,
            readTruncateIntentTextSetting(false),
        ),
    })
    const url = buildIntentUrl(target, text, {
        instanceDomain: domain || undefined,
    })
    if (url) void openIntentPopup(url)
}
