/**
 * 引いた距離と速さから、閉じるかどうかを決める規則を確かめる。
 */
import { describe, expect, it } from "vitest"
import { shouldClose } from "@/components/common/dialog/Overlay/rules/sheetDrag"

describe("shouldClose", () => {
    it.each([
        [120, 600, true, "十分に引いた"],
        [40, 60, true, "短いが速く払った"],
        [40, 400, false, "短くゆっくり引いた"],
        [20, 10, false, "速くても、わずかしか動いていない"],
        [0, 0, false, "動いていない"],
    ])("%d px を %d ms → %s（%s）", (distance, elapsed, expected) => {
        expect(shouldClose(distance, elapsed)).toBe(expected)
    })
})
