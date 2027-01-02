/**
 * 返信できる人の選び方の決まり。
 *
 * - 「誰でも」「返信不可」と、しぼる条件（メンションされた人・フォロワー・フォロー中の人・リスト）は、
 *   同時に選べない。片方を選ぶと、もう片方は外れる。
 * - しぼる条件をすべて外すと「誰でも返信可能」に戻す。何も選んでいない状態を作らないため。
 */
import type { PostGateValue } from "@/lib/atproto/gate"

export type GateRule = "allowMentioned" | "allowFollower" | "allowFollowing"

/** しぼる条件を選んでいる数（リストは 1 つずつ数える）。 */
export const countGateRules = (value: PostGateValue): number =>
    [value.allowMentioned, value.allowFollower, value.allowFollowing].filter(
        Boolean,
    ).length + value.listUris.length

/** 「誰でも」か「返信不可」を選ぶ。 */
export const selectAudience = (
    value: PostGateValue,
    replyAudience: "everyone" | "nobody",
): PostGateValue => ({
    ...value,
    replyAudience,
    allowMentioned: false,
    allowFollower: false,
    allowFollowing: false,
    listUris: [],
})

/** しぼる条件が残っているかに合わせて、返信できる人の種類を決める。 */
const withAudience = (value: PostGateValue): PostGateValue => ({
    ...value,
    replyAudience: countGateRules(value) > 0 ? "custom" : "everyone",
})

/** メンションされた人・フォロワー・フォロー中の人の選択を切り替える。 */
export const toggleGateRule = (
    value: PostGateValue,
    rule: GateRule,
): PostGateValue => withAudience({ ...value, [rule]: !value[rule] })

/** リストの選択を切り替える。 */
export const toggleGateList = (
    value: PostGateValue,
    uri: string,
): PostGateValue =>
    withAudience({
        ...value,
        listUris: value.listUris.includes(uri)
            ? value.listUris.filter(u => u !== uri)
            : [...value.listUris, uri],
    })
