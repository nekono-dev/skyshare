/**
 * 画像と動画を一緒に選んだときに、どちらを付けるかを確かめる。
 */
import { describe, expect, it } from "vitest"
import { pickMedia } from "@/components/composer/ThreadComposer/ThreadSegmentForm/MediaButton/pickMedia"

const image = (n: number) => ({ type: "image/png", name: `${n}.png` })
const video = (n: number) => ({ type: "video/mp4", name: `${n}.mp4` })

describe("pickMedia", () => {
    it("多いほうを付ける", () => {
        expect(pickMedia([video(1), image(1), image(2)])).toEqual({
            kind: "image",
            files: [image(1), image(2)],
            notice: "post.media.imagesOnly",
        })
        expect(pickMedia([image(1), video(1), video(2)])).toEqual({
            kind: "video",
            files: [video(1)],
            notice: "post.media.videoOnly",
        })
    })

    it("同じ数なら、最初に選ばれたほうを付ける", () => {
        expect(pickMedia([video(1), image(1)])?.kind).toBe("video")
        expect(pickMedia([image(1), video(1)])?.kind).toBe("image")
    })

    it("片方だけなら、そのまま付けて何も知らせない", () => {
        expect(pickMedia([image(1), image(2)])?.notice).toBeNull()
        expect(pickMedia([video(1)])).toEqual({
            kind: "video",
            files: [video(1)],
            notice: null,
        })
    })

    it("種類の情報が無い動画も、拡張子で見分ける", () => {
        expect(pickMedia([{ type: "", name: "a.MOV" }])?.kind).toBe("video")
        expect(pickMedia([{ type: "text/plain", name: "a.txt" }])).toBeNull()
    })

    it("動画を付けられないときは画像だけを残し、理由を知らせる", () => {
        const reason = "video.picker.exclusiveWithImage"
        expect(pickMedia([video(1), video(2), image(1)], reason)).toEqual({
            kind: "image",
            files: [image(1)],
            notice: reason,
        })
        expect(pickMedia([video(1)], reason)).toEqual({
            kind: "image",
            files: [],
            notice: reason,
        })
    })
})
