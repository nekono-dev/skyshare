/**
 * ログイン中のアカウントで Chronosky の予約を使えるかを判断する。
 *
 * - 使えるかどうかは保存せず、そのつどプランの照会の応答から決める（権限と登録は Skyshare の外で変わるため）。
 * - スケジューラの認可の有無は Chronosky の API から分からないため、判断に含めない。
 */
import { callChronosky, type ChronoskyAgent } from "@/lib/chronosky/client"

/**
 * - `ready`: 予約の操作ができる
 * - `permissionRequired`: Bluesky で Chronosky の権限を許可していない
 * - `signupRequired`: Chronosky に登録していない
 * - `unavailable`: 上のどれとも判断できない失敗
 */
export type ChronoskyConnectionState =
    "ready" | "permissionRequired" | "signupRequired" | "unavailable"

/** 上限。null は無制限 */
export type ChronoskyPlanLimits = {
    maxPending: number | null
    maxMonthly: number | null
    maxScheduleDays: number
    intervalMinutes: number
    maxImagesPerPost: number
    /** スレッド全体の件数（先頭の投稿を含む） */
    maxThreadPosts: number | null
}

export type ChronoskyConnection =
    | {
          state: "ready"
          limits: ChronoskyPlanLimits
          usage: { pending: number; monthly: number }
      }
    | {
          state: Exclude<ChronoskyConnectionState, "ready">
          /** 失敗の識別子（問い合わせの手がかり） */
          code: string
      }

/** `plan.getUsage` の応答のうち、使う項目 */
type PlanUsage = {
    limits: {
        pendingPostsLimit: number
        monthlyPostsLimit: number
        maxScheduleDays: number
        scheduleIntervalMinutes: number
        maxImagesPerPost: number
        threadPostsLimit: number
    }
    usage: {
        pendingPostsCount: number
        pendingRepostsCount?: number
        monthlyPostsCount: number
    }
}

/**
 * エラーの識別子から接続の状態を決める。
 *
 * 例: `"USER_NOT_REGISTERED"` → `"signupRequired"`、未知の識別子 → `"unavailable"`
 */
export const connectionStateOf = (
    error: string,
): Exclude<ChronoskyConnectionState, "ready"> => {
    switch (error) {
        case "ScopeMissingError":
        case "INSUFFICIENT_SCOPE":
            return "permissionRequired"
        case "USER_NOT_REGISTERED":
            return "signupRequired"
        default:
            return "unavailable"
    }
}

/** Chronosky は、上限の -1 で無制限を表す */
const limitOf = (value: number): number | null => (value === -1 ? null : value)

/**
 * 接続の状態を調べる。
 *
 * Input: `agent`（ログイン中のアカウントのエージェント）
 * Output: 使えるときは制限値と使用数、使えないときは理由の分類
 */
export const getChronoskyConnection = async (
    agent: ChronoskyAgent,
): Promise<ChronoskyConnection> => {
    const result = await callChronosky<PlanUsage>(agent, "plan.getUsage")
    if (!result.ok) {
        return { state: connectionStateOf(result.error), code: result.error }
    }
    const { limits, usage } = result.value
    return {
        state: "ready",
        limits: {
            maxPending: limitOf(limits.pendingPostsLimit),
            maxMonthly: limitOf(limits.monthlyPostsLimit),
            maxScheduleDays: limits.maxScheduleDays,
            intervalMinutes: limits.scheduleIntervalMinutes,
            maxImagesPerPost: limits.maxImagesPerPost,
            // API の値は、先頭の投稿を含まない後続の件数
            maxThreadPosts:
                limits.threadPostsLimit === -1
                    ? null
                    : limits.threadPostsLimit + 1,
        },
        usage: {
            // 待機の枠は投稿とリポストの予約で共用する
            pending: usage.pendingPostsCount + (usage.pendingRepostsCount ?? 0),
            monthly: usage.monthlyPostsCount,
        },
    }
}
