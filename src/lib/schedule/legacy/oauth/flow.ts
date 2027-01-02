/**
 * 旧方式の予約のために得た Bluesky の許可を、更新または取り消す。新しい許可は受け付けない。
 *
 * - Cron 経路は WebCrypto と fetch で動き、`@atproto/*` のランタイム依存を読み込まない（Workers Free の CPU 上限 10 ms）。
 * - トークン・鍵・応答本文はログに出さない。
 */
import type { ScheduleEnv } from "@/lib/platform/cfTypes"
import { loadClientKey } from "@/lib/oauth/client"
import { type OAuthCredential } from "./storedCredential"
import { type DpopSession, createDpopSession } from "@/lib/oauth/dpop"
import {
    type TokenFailure,
    requestTokens,
    revokeToken,
} from "@/lib/oauth/token"

/** トークンの更新の失敗の分類 */
export type RefreshFailure = TokenFailure

export type RefreshResult =
    | {
          ok: true
          accessToken: string
          /** 回転した新しい更新用トークン。呼び出し側が投稿の前に保管する */
          credential: OAuthCredential
          dpop: DpopSession
      }
    | { ok: false; kind: RefreshFailure }

/**
 * 更新用トークンで、新しいアクセストークンと更新用トークンを得る。
 *
 * Input:
 * - `did`: 予約のアカウント（応答の `sub` と照合する）
 * - `onRequest`: 送る直前に呼ぶ（通信の予算の消費）。偽で送らない
 *
 * Output: アクセストークンと、DPoP の証明に使う状態と、更新後の認可の情報
 */
export const refreshTokens = async (
    env: Pick<ScheduleEnv, "OAUTH_CLIENT_KEY">,
    input: {
        did: string
        credential: OAuthCredential
        now: number
        onRequest?: () => boolean
    },
    fetchImpl: typeof fetch = fetch,
): Promise<RefreshResult> => {
    const client = await loadClientKey(env.OAUTH_CLIENT_KEY)
    const { credential } = input
    const dpop = await createDpopSession(credential.dpopJwk)
    const result = await requestTokens(
        {
            tokenEndpoint: credential.tokenEndpoint,
            issuer: credential.issuer,
            client,
            clientId: credential.clientId,
            grant: {
                type: "refresh_token",
                refreshToken: credential.refreshToken,
            },
            dpop,
            now: input.now,
            onRequest: input.onRequest,
        },
        fetchImpl,
    )
    if (!result.ok) return { ok: false, kind: result.kind }
    if (result.tokens.sub !== input.did) return { ok: false, kind: "Invalid" }
    return {
        ok: true,
        accessToken: result.tokens.accessToken,
        credential: { ...credential, refreshToken: result.tokens.refreshToken },
        dpop,
    }
}

/**
 * 更新用トークンを認可サーバーで取り消す。失敗しても例外を投げない（保管の削除は呼び出し側が行う）。
 */
export const revokeCredential = async (
    env: Pick<ScheduleEnv, "OAUTH_CLIENT_KEY">,
    credential: OAuthCredential,
    now: number,
    fetchImpl: typeof fetch = fetch,
): Promise<void> => {
    const client = await loadClientKey(env.OAUTH_CLIENT_KEY)
    const dpop = await createDpopSession(credential.dpopJwk)
    await revokeToken(
        {
            revocationEndpoint: credential.revocationEndpoint,
            issuer: credential.issuer,
            client,
            clientId: credential.clientId,
            refreshToken: credential.refreshToken,
            dpop,
            now,
        },
        fetchImpl,
    )
}
