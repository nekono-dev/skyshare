import { defaultService } from "@/utils/atproto_api/base"
import { requestV2, toErrorMessage, V2ApiError } from "./request"

const errorName = "V2SessionError"

// v2の画面が「未ログイン」を覚えておくためのキー(v2のsrc/lib/session/activeAccountSession.ts)。
// 残っていると、同じタブでv2へ移動したときに未ログインの表示になる。
const v2UnauthenticatedKey = "skyshare:session-unauthenticated"

/**
 * v2バックエンド POST /v2/bsky/session を呼び出してログインする。
 * 成功するとv2がHttpOnly Cookieを発行し、以後の呼び出しはそのCookieで認証される。
 * トークンは応答に含まれないため、v1側では保持しない。
 */
export const createV2Session = async ({
    identifier,
    password,
}: {
    identifier: string
    password: string
}): Promise<void> => {
    const response = await requestV2(errorName, "/v2/bsky/session/", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password, service: defaultService }),
    })
    if (!response.ok) {
        throw new V2ApiError(
            errorName,
            toErrorMessage(
                response.status,
                {
                    401: "ログインに失敗しました。IDとAppPasswordを確認してください。",
                    409: "連携できるアカウント数の上限に達しています。先にSkyshare v2の画面で他のアカウントをログアウトしてください。",
                },
                "ログインに失敗しました。",
            ),
        )
    }
    try {
        sessionStorage.removeItem(v2UnauthenticatedKey)
    } catch {
        // sessionStorageを使えない環境では、v2側も記録していない
    }
}

export default createV2Session
