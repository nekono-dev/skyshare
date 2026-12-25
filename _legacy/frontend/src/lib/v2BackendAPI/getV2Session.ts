import { z } from "zod"
import { requestV2, toErrorMessage, V2ApiError } from "./request"

const errorName = "V2SessionError"

const ZodAccount = z.object({
    did: z.string(),
    handle: z.string(),
    displayName: z.string().optional(),
    avatarUrl: z.string().optional(),
    isActive: z.boolean(),
})
export type V2Account = z.infer<typeof ZodAccount>

const ZodAccounts = z.object({ accounts: z.array(ZodAccount) })

/**
 * v2バックエンド GET /v2/bsky/session から、有効なアカウントを取得する。
 * @returns 有効なアカウント。未ログイン・有効期限切れの場合はnull
 */
export const getV2Session = async (): Promise<V2Account | null> => {
    const response = await requestV2(errorName, "/v2/bsky/session/")
    if (response.status === 401) {
        return null
    }
    const body = ZodAccounts.safeParse(
        response.ok ? await response.json().catch(() => undefined) : undefined,
    )
    if (!body.success) {
        throw new V2ApiError(
            errorName,
            toErrorMessage(
                response.status,
                {},
                "ログイン状態を確認できませんでした。",
            ),
        )
    }
    return body.data.accounts.find(account => account.isActive) ?? null
}

export default getV2Session
