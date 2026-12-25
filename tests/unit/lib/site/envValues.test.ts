/**
 * Verifies build metadata and production entry URLs.
 */
import { describe, expect, it } from "vitest"
import { buildInfo } from "@/lib/site/buildInfo"
import { serviceVersion } from "@/vars"
import { skyshareEntryUrlgen } from "@/lib/entry/url"
import { createTranslator } from "@/lib/i18n/translate"
import { findGuestEntryThread, getGuestDummyData } from "@/lib/timeline/guest"

describe("version values", () => {
    it("uses unknown for an unset version and null for commit and repository", () => {
        expect(buildInfo.version).toBe("unknown")
        expect(buildInfo.commit).toBeNull()
        expect(buildInfo.repository).toBeNull()
    })

    it("returns the embedded service version as a string", () => {
        expect(serviceVersion).toBe(`${import.meta.env.PUBLIC_VERSION}`)
    })
})

describe("URLs use the production domain", () => {
    it("builds entry URLs from the production domain and handle@rkey", () => {
        expect(skyshareEntryUrlgen("alice.test", "3lxyz")).toBe(
            "https://skyshare.nekono.dev/entries/alice.test@3lxyz/",
        )
    })

    it("gives each guest entry its own demo page on the production domain", () => {
        const translator = createTranslator("ja")
        const { entries } = getGuestDummyData(translator)
        expect(entries.map(entry => entry.webUrl)).toEqual([
            "https://skyshare.nekono.dev/entries/sample/guestlinked/",
            "https://skyshare.nekono.dev/entries/sample/guestthread/",
        ])
        for (const entry of entries) {
            const rkey = entry.webUrl?.split("/").at(-2) ?? ""
            expect(
                findGuestEntryThread(translator, rkey)?.rootPost.skyshareEntry,
            ).toBe(entry)
        }
        expect(findGuestEntryThread(translator, "missing")).toBeUndefined()
    })
})
