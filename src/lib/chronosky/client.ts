/**
 * 利用者の PDS を経由して Chronosky の API を呼ぶ。
 *
 * - アクセストークンは PDS にだけ送る。PDS が権限を確かめ、本人の証明を付けて Chronosky へ転送する。
 * - 失敗は例外にせず、HTTP の状態とエラーの識別子で返す。
 * - 応答の本文とトークンはログに出さない。
 */
import type { Agent } from "@atproto/api"
import { CHRONOSKY_PROXY } from "./service"

/** 呼び出しに使うエージェント（OAuth とアプリパスワードのどちらでもよい） */
export type ChronoskyAgent = Pick<Agent, "fetchHandler">

export type ChronoskyRequest = {
    method?: "GET" | "POST"
    query?: Record<string, string>
    /** JSON で送る本文。`Blob` はそのまま送る */
    body?: unknown
}

export type ChronoskyResult<T> =
    | { ok: true; value: T }
    /** `status` が 0 のときは、応答を得られなかった */
    | { ok: false; status: number; error: string }

const errorCodeOf = async (res: Response): Promise<string> => {
    try {
        const body = (await res.json()) as { error?: unknown }
        return typeof body.error === "string" ? body.error : "Unknown"
    } catch {
        return "Unknown"
    }
}

/**
 * Chronosky の API を 1 回呼ぶ。
 *
 * Input:
 * - `agent`: 認証済みのエージェント
 * - `name`: `app.chronosky.` を除いた API の名前
 * - `request`: メソッド（既定は GET）・クエリ・本文
 *
 * Output: 応答の JSON、または HTTP の状態とエラーの識別子
 *
 * 例:
 * - 入力: `(agent, "plan.getUsage")` → 出力: `{ ok: true, value: { limits, usage, ... } }`
 * - 入力: 未登録の利用者 → 出力: `{ ok: false, status: 403, error: "USER_NOT_REGISTERED" }`
 */
export const callChronosky = async <T>(
    agent: ChronoskyAgent,
    name: string,
    request: ChronoskyRequest = {},
): Promise<ChronoskyResult<T>> => {
    const { method = "GET", query, body } = request
    const search = query ? `?${new URLSearchParams(query)}` : ""
    const headers = new Headers({ "atproto-proxy": CHRONOSKY_PROXY })
    let payload: BodyInit | undefined
    if (body instanceof Blob) {
        headers.set("content-type", body.type || "application/octet-stream")
        // OAuth のやり直しで同じ本文を送れるよう、バイト列にする
        payload = await body.arrayBuffer()
    } else if (body !== undefined) {
        headers.set("content-type", "application/json")
        payload = JSON.stringify(body)
    }
    try {
        const res = await agent.fetchHandler(
            `/xrpc/app.chronosky.${name}${search}`,
            { method, headers, body: payload },
        )
        if (res.ok) return { ok: true, value: (await res.json()) as T }
        const error = await errorCodeOf(res)
        console.warn(`chronosky ${name}: ${res.status} ${error}`)
        return { ok: false, status: res.status, error }
    } catch {
        console.warn(`chronosky ${name}: no response`)
        return { ok: false, status: 0, error: "Unreachable" }
    }
}
