/** 予約の操作を、Chronosky の予約と旧方式の予約へ振り分ける。 */
import type { ResponseBody200Type as ScheduleDetail } from "@/lib/api/schema/v2/schedules/[id]/get"
import type { ResponseBody200Type as ScheduleList } from "@/lib/api/schema/v2/schedules/get"
import type { ChronoskyAgent } from "@/lib/chronosky/client"
import {
    cancelChronoskySchedule,
    createChronoskySchedule,
    getChronoskySchedule,
    listChronoskySchedules,
    replaceChronoskySchedule,
} from "./chronoskySchedules"
import {
    cancelLegacySchedule,
    getLegacySchedule,
    listLegacySchedules,
} from "./legacy/schedules"
import { parseScheduleBody } from "./parseSchedule"
import type { ScheduleOutcome } from "./scheduleResponse"

type Account = { agent: ChronoskyAgent; did: string }

/** 旧方式の予約の識別子（UUID）か。Chronosky の識別子は `post_` で始まる */
export const isLegacyScheduleId = (id: string): boolean =>
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id)

/** 予約を実行時刻の昇順で一覧する。`legacyOnly` なら Chronosky には問い合わせない */
export const listAllSchedules = async (
    { agent, did }: Account,
    legacyOnly: boolean,
): Promise<ScheduleList> => {
    const [legacy, chronosky] = await Promise.all([
        listLegacySchedules(did),
        legacyOnly
            ? { items: [], connection: null }
            : listChronoskySchedules(agent, Date.now()),
    ])
    return {
        items: [...legacy, ...chronosky.items].sort((a, b) =>
            a.runAt.localeCompare(b.runAt),
        ),
        connection: chronosky.connection,
    }
}

export const getScheduleDetail = (
    { agent, did }: Account,
    id: string,
): Promise<ScheduleOutcome<ScheduleDetail>> =>
    isLegacyScheduleId(id)
        ? getLegacySchedule(did, id)
        : getChronoskySchedule(agent, did, id)

export const cancelSchedule = (
    { agent, did }: Account,
    id: string,
): Promise<ScheduleOutcome<void>> =>
    isLegacyScheduleId(id)
        ? cancelLegacySchedule(did, id)
        : cancelChronoskySchedule(agent, id)

/** multipart の要求から予約を作成する。旧方式の予約は作らない */
export const createSchedule = async (
    { agent, did }: Account,
    request: Request,
): Promise<ScheduleOutcome<{ id: string; runAt: string }>> => {
    const body = await parseScheduleBody(request, did)
    if (!body) return { ok: false, status: 400 }
    return createChronoskySchedule(agent, body, Date.now())
}

/** multipart の要求で予約を置き換える。旧方式の予約は編集できない */
export const replaceSchedule = async (
    { agent, did }: Account,
    id: string,
    request: Request,
): Promise<ScheduleOutcome<{ id: string; runAt: string }>> => {
    if (isLegacyScheduleId(id)) return { ok: false, status: 404 }
    const body = await parseScheduleBody(request, did)
    if (!body) return { ok: false, status: 400 }
    return replaceChronoskySchedule(agent, id, body, Date.now())
}
