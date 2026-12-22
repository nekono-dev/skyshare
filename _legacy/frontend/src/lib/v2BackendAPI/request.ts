import { v2BackendEndpoint } from "./endpoint"

/** v2バックエンドの呼び出しの失敗。画面には`${name}: ${message}`の形で表示される。 */
export class V2ApiError extends Error {
    constructor(name: string, message: string) {
        super(message)
        this.name = name
    }
}

/**
 * v2バックエンドを呼び出す。認証は同一オリジンのHttpOnly Cookieに任せる。
 * 通信自体に失敗した場合だけ例外を投げ、状態コードの判定は呼び出し側が行う。
 * @param errorName 失敗時に画面へ表示するエラー名
 */
export const requestV2 = async (
    errorName: string,
    path: string,
    init?: RequestInit,
): Promise<Response> => {
    try {
        return await fetch(`${v2BackendEndpoint}${path}`, {
            credentials: "same-origin",
            ...init,
        })
    } catch {
        throw new V2ApiError(errorName, "サーバへ接続できませんでした。")
    }
}

/** 状態コードを日本語の文言へ変換する。個別の文言があればそちらを優先する。 */
export const toErrorMessage = (
    status: number,
    messages: Record<number, string>,
    fallback: string,
): string =>
    messages[status] ??
    (status === 429
        ? "リクエストが多すぎます。しばらくしてからやり直してください。"
        : `${fallback}(status ${status})`)
