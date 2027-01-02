/**
 * タブで行き来するページの、横に流れる動き。
 *
 * Astro の `slide()` は約 0.25 秒かかり、戻る向きには長さを指定できない。押してすぐ移ったと感じられるよう、
 * 両方の向きを短くそろえる。
 */
import { slide } from "astro:transitions"

const DURATION = "140ms"

export const pageSlide = () => {
    const { forwards, backwards } = slide({ duration: DURATION })
    const shorten = (animation: typeof backwards.old) =>
        [animation].flat().map(item => ({
            ...item,
            duration: DURATION,
            easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
            fillMode: "both" as const,
        }))
    return {
        forwards: {
            old: shorten(forwards.old),
            new: shorten(forwards.new),
        },
        backwards: {
            old: shorten(backwards.old),
            new: shorten(backwards.new),
        },
    }
}
