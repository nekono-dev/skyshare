// utils
import { useContext, Dispatch, SetStateAction } from "react"
import { useKey } from "react-use"
import type { KeyPredicate } from "react-use/lib/useKey"

// components
import { Profile_context, Session_context } from "../../common/contexts"
import ProcButton from "../../common/ProcButton"

// atproto
import { label } from "@/utils/atproto_api/labels"
import detectFacets from "@/utils/atproto_api/detectFacets"
import resolveHandle, {
    type resolveHandleResult,
} from "@/utils/atproto_api/resolveHandle"

// backend api
import {
    readSkyshareEntry,
    type EntryFormInput,
} from "@/lib/v2BackendAPI/buildEntryFormData"
import createV2Entry from "@/lib/v2BackendAPI/createV2Entry"
import { buildEntryText } from "@/lib/v2BackendAPI/entryText"
import getV2Session, { type V2Account } from "@/lib/v2BackendAPI/getV2Session"
import prepareEntryPage from "@/lib/prepareEntryPage"
import {
    createEntryThumbnail,
    createLinkCardThumbnail,
    processPostImages,
} from "@/lib/image"

// service
import { callbackPostOptions } from "../PostForm"
import { msgInfo, MediaData } from "../../common/types"
import saveTagToSavedTags from "../lib/saveTagList"
import { richTextFacetParser } from "@/utils/richTextParser"
import { bskyProfileURL } from "@/env/bsky"
import { isShareEnable } from "../lib/webshareApi"
import { preOpenPopup } from "../../intents/callPopup"

const sleep = (msec: number) =>
    new Promise(resolve => setTimeout(resolve, msec))

export const Component = ({
    postText,
    language,
    selfLabel,
    options,
    mediaData,
    callback,
    isProcessing,
    setProcessing,
    setMsgInfo,
    disabled,
    userAgent,
}: {
    postText: string
    language: string
    selfLabel: label.value | null
    options: {
        noGenerateOgp: boolean
        useWebAPI: boolean
        autoPopup: boolean
    }
    mediaData: MediaData
    callback: (options: callbackPostOptions) => void
    isProcessing: boolean
    setProcessing: Dispatch<SetStateAction<boolean>>
    setMsgInfo: Dispatch<SetStateAction<msgInfo>>
    disabled: boolean
    userAgent: string
}) => {
    // セッション
    const { session } = useContext(Session_context)
    const { profile } = useContext(Profile_context)
    /** Apple製品利用者の可能性がある場合True */
    const isAssumedAsAppleProdUser = userAgent.includes("mac os x")

    /**
     * v2で有効なアカウントが、画面に表示中のアカウントと同じことを確かめる。
     * ログイン状態はv2と共通のため、別のタブで切り替わっていることがある。
     */
    const confirmAccount = async (): Promise<V2Account> => {
        const account = await getV2Session()
        if (account === null) {
            throw new Error(
                "ログインの有効期限が切れました。必要に応じて本文を下書きに保存し、ページを再読み込みしてログインし直してください。",
            )
        }
        if (account.did !== session.did) {
            throw new Error(
                `ログイン中のアカウントが @${account.handle} に切り替わっています。必要に応じて本文を下書きに保存し、ページを再読み込みしてください。`,
            )
        }
        return account
    }

    const handlePost = async () => {
        const isValidPost = (): boolean => {
            let result: boolean = postText.length >= 1
            if (typeof mediaData !== "undefined") {
                result = result || mediaData.images.length > 0
            }
            return result
        }

        if (!isValidPost()) {
            setMsgInfo({
                msg: "ポスト本文が存在しないか、メディアが添付されていません。",
                isError: true,
            })
            return
        }

        const initializePost = () => {
            setProcessing(true)
            // Postを押したら強制的にフォーカスアウトイベントを発火
        }
        initializePost()
        // 投稿の完了後に開くとブラウザに止められるため、クリックの直後に開いておく
        const popupWindow = options.autoPopup ? preOpenPopup() : null
        try {
            const accountCheck = confirmAccount()
            // プレビューへ送るテキストを別途初期化
            const callbackPostOptions: callbackPostOptions = {
                externalPostText: postText,
                previewTitle: undefined,
                previewData: undefined,
                isNeedChangeMode: true,
                popupWindow,
            }
            // WebShareAPI対応
            if (options.useWebAPI) {
                const url =
                    mediaData?.type === "external"
                        ? mediaData.meta.url
                        : undefined
                const files =
                    mediaData?.type === "images" ? mediaData.files : undefined

                const shareData = {
                    text: callbackPostOptions.externalPostText,
                    url: url,
                    files: files,
                }
                if (isShareEnable({ setMsgInfo, shareData })) {
                    try {
                        // 暫定対処: 本文をクリップボードにコピーする、コピー例外はスルーする
                        navigator.clipboard
                            .writeText(shareData.text)
                            .then(() => {
                                setMsgInfo({
                                    msg: "本文をクリップボードにコピーしました",
                                    isError: false,
                                })
                            })
                            .catch(() => {
                                setMsgInfo({
                                    msg: "クリップボードへの本文コピーに失敗しました",
                                    isError: true,
                                })
                            })
                        // 投稿できない状態のまま共有だけが行われるのを防ぐ
                        await Promise.all([sleep(1000), accountCheck])
                        await navigator.share(shareData).then(() => {
                            setMsgInfo({
                                msg: "共有が完了しました!",
                                isError: false,
                            })
                            callbackPostOptions.isNeedChangeMode = false
                        })
                    } catch (e: unknown) {
                        let msg = "Unexpected Unknown Error"
                        let isError: boolean = false
                        if (e instanceof Error) {
                            if (e.name === "AbortError") {
                                msg =
                                    "共有が中断されたため、投稿をキャンセルしました"
                                // // WebShareAPIをSafariで動かす場合、HTTPSのホストでしか利用できない成約がある
                                // } else if (e.name === "NotAllowedError") {
                                //     msg = "On Safari, localhost not allowed to use WebShareAPI with media attached."
                            } else {
                                msg = e.name + ": " + e.message
                                isError = true
                            }
                        }
                        setMsgInfo({
                            msg: msg,
                            isError: isError,
                        })
                        setProcessing(false)
                        return
                    }
                }
            }
            const account = await accountCheck
            setMsgInfo({
                msg: "レコードを作成中...",
                isError: false,
            })
            // facetを取得
            const facets = await detectFacets({ text: postText })
            // ポストにタグが含まれる場合は保存
            saveTagToSavedTags({ postText })

            // 投稿の文字制限を解除（API側に処理させる）
            // また、ツリー投稿機能の実装の際は分割方法を検討すること

            // intent投稿側の表示をURLにする機能の実装
            // mentionを検出
            const richTextLinkParser = new richTextFacetParser("mention")
            const parseResult = richTextLinkParser.getFacet(postText)

            // facetを参照せず、再度取得
            const resolveHandleTasks: Array<Promise<resolveHandleResult>> = []
            parseResult.forEach(value => {
                const mentionHandle = value
                resolveHandleTasks.push(
                    resolveHandle({
                        handle: mentionHandle.slice(1),
                    }),
                )
            })
            const resultResolveHandle = await Promise.allSettled(
                resolveHandleTasks,
            ).then(values => {
                const result: Array<resolveHandleResult | null> = []
                values.forEach(value => {
                    if (value.status !== "rejected") {
                        result.push(value.value)
                        value.value
                    } else {
                        result.push(null)
                    }
                })
                return result
            })
            // didが取得できた項目に関して置き換え処理
            resultResolveHandle.forEach((value, index) => {
                const mentionHandle = parseResult[index]
                const callbackPostText = callbackPostOptions.externalPostText
                if (value !== null) {
                    callbackPostOptions.externalPostText =
                        callbackPostText.replace(
                            mentionHandle,
                            new URL(
                                mentionHandle.slice(1),
                                bskyProfileURL,
                            ).toString(),
                        )
                }
            })

            const entryInput: EntryFormInput = {
                text: postText,
                langs: [language],
                facets,
                selfLabel: selfLabel !== null ? selfLabel.val : undefined,
            }
            if (mediaData?.type === "images" && mediaData.images.length > 0) {
                const blobs = mediaData.images.map(value => value.blob)
                setMsgInfo({
                    msg: "画像を処理中...",
                    isError: false,
                })
                const processed = await processPostImages(blobs)
                entryInput.images = processed.map((value, index) => ({
                    ...value,
                    alt: mediaData.images[index].alt,
                }))
                if (!options.noGenerateOgp) {
                    const entryText = buildEntryText({
                        userName:
                            account.displayName ||
                            profile?.displayName ||
                            account.handle,
                        postText,
                    })
                    entryInput.entry = {
                        visual: await createEntryThumbnail(blobs),
                        ...entryText,
                    }
                }
            } else if (mediaData?.type === "external") {
                const { url, title, description } = mediaData.meta
                const blob = mediaData.images[0]?.blob
                entryInput.linkCard = {
                    url,
                    title,
                    description,
                    // 外部OGPがない場合はサムネイルなしのカードとする
                    thumbnail: blob
                        ? await createLinkCardThumbnail(blob)
                        : undefined,
                }
                // Bluesky側Post本文にURLのリンクカードがない場合はintent宛に埋め込む
                if (!callbackPostOptions.externalPostText.includes(url)) {
                    callbackPostOptions.externalPostText += `${postText !== "" ? "\n" : ""}${url}`
                }
                callbackPostOptions.previewData = blob
                callbackPostOptions.previewTitle = title
            }

            setMsgInfo({
                msg: "Blueskyへポスト中...",
                isError: false,
            })
            const result = await createV2Entry(entryInput)
            setMsgInfo({
                msg: "Blueskyへポストしました!",
                isError: false,
            })

            if (entryInput.entry) {
                const entryPage = readSkyshareEntry(result)
                if (entryPage === undefined) {
                    throw new Error(
                        "Blueskyへの投稿は成功しましたが、X用ページの作成に失敗しました。",
                    )
                }
                setMsgInfo({
                    msg: "X用ページの準備中...",
                    isError: false,
                })
                await prepareEntryPage(entryPage)
                // 本文にX用ページのURLを付与
                callbackPostOptions.externalPostText += `${
                    postText !== "" ? "\n" : ""
                }${entryPage.url}`
                callbackPostOptions.previewTitle = entryInput.entry.heading
                callbackPostOptions.previewData = entryInput.entry.visual
                setMsgInfo({
                    msg: "X用ポストの作成が完了しました!",
                    isError: false,
                })
            }
            // callbackを起動
            callback(callbackPostOptions)
        } catch (error: unknown) {
            popupWindow?.close()
            let msg: string = "Unexpected Unknown Error"
            if (error instanceof Error) {
                msg = error.name + ": " + error.message
            }
            setMsgInfo({
                msg: msg,
                isError: true,
            })
        }
        setProcessing(false)
    }

    /**
     * Ctrl+Enterが押されたかどうかを判定します
     * @param e キーボードイベント
     * @returns Ctrl+Enterが押された場合true
     */
    const isCtrlEnterPressed: KeyPredicate = e => {
        if (e.key === "Enter") {
            if (isAssumedAsAppleProdUser) {
                return e.metaKey === true
            }
            return e.ctrlKey === true
        }
        return false
    }

    // Ctrl+Enterが押された場合に投稿する
    useKey(isCtrlEnterPressed, () => {
        handlePost().catch((e: unknown) => {
            const msg: string =
                e instanceof Error
                    ? `${e.name}: ${e.message}`
                    : "Unexpected Error@PostForm.tsx"
            setMsgInfo({
                msg: msg,
                isError: true,
            })
        })
    })

    return (
        <ProcButton
            buttonID="post"
            handler={handlePost}
            isProcessing={isProcessing}
            context={<span className={["my-auto"].join(" ")}>投稿</span>}
            color="blue"
            className={["my-0", "py-0.5", "align-middle"]}
            disabled={disabled}
        />
    )
}
export default Component
