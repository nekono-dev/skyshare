import { requestV2, toErrorMessage, V2ApiError } from "./request"

const errorName = "V2SessionError"

/**
 * v2バックエンド DELETE /v2/bsky/session/{did} を呼び出してログアウトする。
 * 既にログアウト済み(404)の場合は成功として扱う。
 */
export const deleteV2Session = async (did: string): Promise<void> => {
    // didの「:」を%3Aに変換すると、v2側で一致せず404になるため、そのまま渡す
    const response = await requestV2(errorName, `/v2/bsky/session/${did}/`, {
        method: "DELETE",
    })
    if (!response.ok && response.status !== 404) {
        throw new V2ApiError(
            errorName,
            toErrorMessage(response.status, {}, "ログアウトに失敗しました。"),
        )
    }
}

export default deleteV2Session
