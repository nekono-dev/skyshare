/**
 * Bluesky OAuth ログインの認可開始と、認可応答の検証・セッション作成を行う。
 *
 * - ログイン前の途中状態はサーバーに保存せず、完了 API に限る 10 分の HttpOnly Cookie に置く。
 * - DID 文書から PDS を辿って発行元を検証し、別の認可サーバーの主張を受け付けない。
 * - トークン・認可コード・鍵をログに出さない。
 */
import {
    SESSION_SCOPE,
    SESSION_WITH_CHRONOSKY_SCOPE,
    clientIdFor,
    loadClientKey,
    redirectUriFor,
} from "@/lib/oauth/client"
import {
    discoverAuthorizationServer,
    readAuthorizationServer,
    resolvePdsUrl,
} from "@/lib/oauth/discovery"
import { createDpopSession } from "@/lib/oauth/dpop"
import { getOAuthClientSecret } from "@/lib/oauth/env"
import {
    type EcPrivateJwk,
    generateEcJwk,
    isEcPrivateJwk,
    randomString,
} from "@/lib/oauth/jose"
import { isLoopbackClientId } from "@/lib/oauth/loopback"
import { publicAuthServer } from "@/env"
import { createDpopFetch } from "@/lib/oauth/resourceFetch"
import { pushAuthorizationRequest, requestTokens } from "@/lib/oauth/token"
import {
    decodeBase64Utf8,
    encodeBase64Utf8,
    getCookieFromHeader,
    type OAuthSession,
} from "./cookies"

/** 途中の状態の cookie */
const PENDING_COOKIE = "oauth_login_pending"

/** 途中の状態の cookie を送るパス（開始と完了の API に限る） */
const PENDING_COOKIE_PATH = "/v2/bsky/session/authorization/"

/** 認可の開始から完了までに許す秒数 */
const PENDING_MAX_AGE = 10 * 60

/** ログインの途中の状態 */
export type PendingLogin = {
    state: string
    verifier: string
    dpopJwk: EcPrivateJwk
    issuer: string
    tokenEndpoint: string
    revocationEndpoint?: string
    clientId: string
    redirectUri: string
    /** 許可の取り直しのとき、戻ってくるはずのアカウント */
    expectedDid?: string
}

/** ログインの完了の失敗の分類。画面の文言の選択に使う */
export type LoginFailure =
    | "Denied"
    | "StateInvalid"
    | "IssuerMismatch"
    | "TokenFailed"
    | "AccountUnverified"
    | "AccountMismatch"
    | "NotConfigured"

const cookieAttributes = (maxAge: number): string => {
    const parts = [
        `Path=${PENDING_COOKIE_PATH}`,
        `Max-Age=${maxAge}`,
        "HttpOnly",
        "SameSite=Strict",
    ]
    if (process.env.PUBLIC_NODE_ENV === "production") parts.push("Secure")
    return parts.join("; ")
}

/**
 * 途中の状態を入れる `Set-Cookie` の値。完了の API は同じサイトのページから呼ぶため、Strict で届く。
 *
 * 例: `pendingCookie(pending)` → `"oauth_login_pending=<base64>; Path=/v2/bsky/session/authorization/; Max-Age=600; HttpOnly; SameSite=Strict"`
 */
export const pendingCookie = (pending: PendingLogin): string =>
    `${PENDING_COOKIE}=${encodeBase64Utf8(JSON.stringify(pending))}; ${cookieAttributes(PENDING_MAX_AGE)}`

/** 途中の状態の cookie を消す `Set-Cookie` の値 */
export const clearPendingCookie = (): string =>
    `${PENDING_COOKIE}=; ${cookieAttributes(0)}`

/**
 * 要求の cookie から途中の状態を読む。
 *
 * 想定する入力形状(最小要件):
 * - `PendingLogin` の JSON の base64
 *
 * Output: 途中の状態。無い・壊れている・形が違うときは null
 */
export const readPendingCookie = (
    cookieHeader: string | null,
): PendingLogin | null => {
    const raw = getCookieFromHeader(cookieHeader ?? "", PENDING_COOKIE)
    if (!raw) return null
    try {
        const v = JSON.parse(decodeBase64Utf8(raw)) as Record<string, unknown>
        return typeof v.state === "string" &&
            typeof v.verifier === "string" &&
            isEcPrivateJwk(v.dpopJwk) &&
            typeof v.issuer === "string" &&
            typeof v.tokenEndpoint === "string" &&
            typeof v.clientId === "string" &&
            typeof v.redirectUri === "string" &&
            (v.expectedDid === undefined || typeof v.expectedDid === "string")
            ? (v as unknown as PendingLogin)
            : null
    } catch {
        return null
    }
}

/**
 * ログインを開始する。
 *
 * - Bluesky の認可サーバーでログインできるのは、Bluesky がホスティングするアカウントだけである。
 *
 * Input:
 * - `origin`: 配信しているオリジン（クライアントの識別子と戻り先を決める）
 * - `loginHint`: 再ログインのとき、認可の画面で入力済みにするハンドル（省略可）
 * - `chronoskyDid`: Chronosky の権限を加えて許可を取り直すアカウント（通常のログインでは省く）
 * - `now`: 現在時刻（UNIX 秒）
 *
 * Output:
 * - 成功: 認可の画面の住所と、cookie に入れる途中の状態
 * - 失敗: 秘密鍵の未設定は 500、認可サーバーの探索・PAR の失敗は 502
 *
 * 例:
 * - 入力: `{ origin: "https://skyshare.example.com", now }`
 * - 出力: `{ ok: true, url: "https://bsky.social/oauth/authorize?...", pending }`
 */
export const startOAuthLogin = async (
    input: {
        origin: string
        loginHint?: string
        chronoskyDid?: string
        now: number
    },
    fetchImpl: typeof fetch = fetch,
): Promise<
    | { ok: true; url: string; pending: PendingLogin }
    | { ok: false; status: 500 | 502 }
> => {
    const clientId = clientIdFor(input.origin)
    const client = await loadClientKey(await getOAuthClientSecret())
    // 開発用の公開クライアントは秘密鍵を持たない
    if (!client && !isLoopbackClientId(clientId)) {
        console.error("oauth login: client key not configured")
        return { ok: false, status: 500 }
    }
    // ログインの認可を受ける認可サーバー（既定は Bluesky の共通の認可サーバー）
    const authServer = publicAuthServer
    const as = await readAuthorizationServer(authServer, fetchImpl)
    if (!as) return { ok: false, status: 502 }

    const dpopJwk = await generateEcJwk()
    const state = randomString()
    const verifier = randomString(32)
    const redirectUri = redirectUriFor(input.origin)
    const par = await pushAuthorizationRequest(
        {
            as,
            client,
            clientId,
            redirectUri,
            scope: input.chronoskyDid
                ? SESSION_WITH_CHRONOSKY_SCOPE
                : SESSION_SCOPE,
            state,
            verifier,
            loginHint: input.chronoskyDid ?? input.loginHint,
            dpop: await createDpopSession(dpopJwk),
            now: input.now,
        },
        fetchImpl,
    )
    if (!par.ok) {
        return { ok: false, status: par.kind === "NotConfigured" ? 500 : 502 }
    }
    return {
        ok: true,
        url: par.url,
        pending: {
            state,
            verifier,
            dpopJwk,
            issuer: as.issuer,
            tokenEndpoint: as.tokenEndpoint,
            ...(as.revocationEndpoint
                ? { revocationEndpoint: as.revocationEndpoint }
                : {}),
            clientId,
            redirectUri,
            ...(input.chronoskyDid ? { expectedDid: input.chronoskyDid } : {}),
        },
    }
}

/**
 * ログインを完了する（認可の画面からの戻り）。
 *
 * Input:
 * - `pending`: cookie から読んだ途中の状態（無ければ null）
 * - `query`: 戻りの項目（`code`・`state`・`iss`、拒否のときは `error`）
 * - `now`: 現在時刻（UNIX 秒）
 *
 * Output: OAuth のセッション、または失敗の分類（分類の意味は設計の表のとおり）
 *
 * 例:
 * - 入力: `{ pending, query: { code: "c", state: pending.state, iss: "https://bsky.social" }, now }`
 * - 出力: `{ ok: true, session: { kind: "oauth", did, handle, pds, oauth } }`
 */
export const completeOAuthLogin = async (
    input: {
        pending: PendingLogin | null
        query: { code?: string; state?: string; iss?: string; error?: string }
        now: number
    },
    fetchImpl: typeof fetch = fetch,
): Promise<
    { ok: true; session: OAuthSession } | { ok: false; code: LoginFailure }
> => {
    const { pending, query } = input
    if (query.error) return { ok: false, code: "Denied" }
    if (!pending || !query.code || query.state !== pending.state) {
        return { ok: false, code: "StateInvalid" }
    }
    if (query.iss !== pending.issuer) {
        return { ok: false, code: "IssuerMismatch" }
    }

    const client = await loadClientKey(await getOAuthClientSecret())
    const dpop = await createDpopSession(pending.dpopJwk)
    const result = await requestTokens(
        {
            tokenEndpoint: pending.tokenEndpoint,
            issuer: pending.issuer,
            client,
            clientId: pending.clientId,
            grant: {
                type: "authorization_code",
                code: query.code,
                redirectUri: pending.redirectUri,
                verifier: pending.verifier,
            },
            dpop,
            now: input.now,
        },
        fetchImpl,
    )
    if (!result.ok) {
        return {
            ok: false,
            code:
                result.kind === "NotConfigured"
                    ? "NotConfigured"
                    : "TokenFailed",
        }
    }
    const { tokens } = result
    // 許可の取り直しで、別のアカウントに切り替わらないようにする
    if (pending.expectedDid && tokens.sub !== pending.expectedDid) {
        return { ok: false, code: "AccountMismatch" }
    }

    // トークンの持ち主の PDS から辿った認可サーバーが、発行元と一致することを確かめる
    const pds = await resolvePdsUrl(tokens.sub, fetchImpl)
    if (!pds) return { ok: false, code: "AccountUnverified" }
    const as = await discoverAuthorizationServer(pds, fetchImpl)
    if (!as || as.issuer !== pending.issuer) {
        console.warn(
            "oauth login: issuer is not the account's authorization server",
        )
        return { ok: false, code: "AccountUnverified" }
    }

    // PDS がこのトークンで持ち主のセッションを返すことを確かめ、ハンドルを得る
    const fetchPds = createDpopFetch({
        pdsUrl: pds,
        accessToken: tokens.accessToken,
        dpop,
        now: () => input.now,
        fetchImpl,
    })
    let handle: unknown
    try {
        const res = await fetchPds("/xrpc/com.atproto.server.getSession")
        if (!res.ok) {
            console.warn(`oauth login: getSession ${res.status}`)
            return { ok: false, code: "AccountUnverified" }
        }
        const body = (await res.json()) as { did?: unknown; handle?: unknown }
        if (body.did !== tokens.sub)
            return { ok: false, code: "AccountUnverified" }
        handle = body.handle
    } catch {
        console.warn("oauth login: getSession unreachable")
        return { ok: false, code: "AccountUnverified" }
    }
    if (typeof handle !== "string")
        return { ok: false, code: "AccountUnverified" }

    return {
        ok: true,
        session: {
            kind: "oauth",
            did: tokens.sub,
            handle,
            pds,
            oauth: {
                accessToken: tokens.accessToken,
                expiresAt: tokens.expiresAt,
                refreshToken: tokens.refreshToken,
                dpopJwk: pending.dpopJwk,
                issuer: pending.issuer,
                tokenEndpoint: pending.tokenEndpoint,
                ...(pending.revocationEndpoint
                    ? { revocationEndpoint: pending.revocationEndpoint }
                    : {}),
                clientId: pending.clientId,
            },
        },
    }
}
