/**
 * 返信できる人の選び方（同時に選べないもの・すべて外したとき）を確かめる。
 */
import { describe, expect, it } from "vitest"
import {
    countGateRules,
    selectAudience,
    toggleGateList,
    toggleGateRule,
} from "@/components/composer/PostGateFields/rules/gateSelection"
import { DEFAULT_POST_GATE_VALUE } from "@/lib/atproto/gate"

const base = { ...DEFAULT_POST_GATE_VALUE, allowQuote: false }

describe("gate selection", () => {
    it("しぼる条件を選ぶと「誰でも」が外れ、すべて外すと「誰でも」に戻る", () => {
        const one = toggleGateRule(base, "allowFollower")
        expect(one).toMatchObject({
            replyAudience: "custom",
            allowFollower: true,
        })
        const two = toggleGateList(one, "at://list/1")
        expect(countGateRules(two)).toBe(2)

        const listOnly = toggleGateRule(two, "allowFollower")
        expect(listOnly.replyAudience).toBe("custom")
        expect(toggleGateList(listOnly, "at://list/1")).toEqual(base)
    })

    it("「返信不可」を選ぶと、しぼる条件とリストが外れ、引用の設定は残る", () => {
        const limited = toggleGateList(
            toggleGateRule(base, "allowMentioned"),
            "at://list/1",
        )
        expect(selectAudience(limited, "nobody")).toEqual({
            ...base,
            replyAudience: "nobody",
        })
    })

    it("「返信不可」から条件を選ぶと、その人だけ返信できるようになる", () => {
        expect(
            toggleGateRule(selectAudience(base, "nobody"), "allowFollowing"),
        ).toMatchObject({ replyAudience: "custom", allowFollowing: true })
    })
})
