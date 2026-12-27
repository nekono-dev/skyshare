/**
 * ナビゲーションの項目が、今いるページを指すかの判定を確かめる。
 */
import { describe, expect, it } from "vitest"
import { isActiveHref } from "@/components/layout/nav/navItems"

describe("isActiveHref", () => {
    it.each([
        ["/", "/", true],
        ["/", "/settings", false],
        ["/settings/", "/settings", true],
        ["/entries/", "/entries/abc", true],
        ["/?guest=1", "/", true],
        ["/settings/?guest=1", "/settings", true],
        ["/?guest=1", "/settings", false],
    ])("%s は %s のとき %s", (href, current, expected) => {
        expect(isActiveHref(href, current)).toBe(expected)
    })
})
