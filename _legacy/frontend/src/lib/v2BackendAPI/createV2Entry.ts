import {
    buildEntryFormData,
    isEntryResponse,
    type EntryFormInput,
    type EntryResponse,
} from "./buildEntryFormData"
import { requestV2, toErrorMessage, V2ApiError } from "./request"

const errorName = "V2EntryError"

/**
 * v2バックエンド POST /v2/entry を呼び出し、投稿とX用ページをまとめて作成する。
 * 画像のアップロードとレコードの作成はv2側が行う。
 */
export const createV2Entry = async (
    input: EntryFormInput,
): Promise<EntryResponse> => {
    const response = await requestV2(errorName, "/v2/entry/", {
        method: "POST",
        body: buildEntryFormData(input),
    })
    if (!response.ok) {
        throw new V2ApiError(
            errorName,
            toErrorMessage(
                response.status,
                {
                    400: "投稿の内容が正しくありません。",
                    401: "ログインの有効期限が切れました。ページを再読み込みして、ログインし直してください。",
                },
                "Blueskyへの投稿に失敗しました。",
            ),
        )
    }
    const body: unknown = await response.json().catch(() => undefined)
    if (!isEntryResponse(body)) {
        throw new V2ApiError(errorName, "投稿の結果を確認できませんでした。")
    }
    return body
}

export default createV2Entry
