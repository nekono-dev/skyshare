/** 新規投稿の画面の見出しにある、「下書き」の置き場所を探す。見出しは PostLauncher が描くため、描いた後に探して移す。 */
import { useEffect, useState, type RefObject } from "react"

/**
 * Input:
 * - `formRef`: 投稿フォーム
 * - `enabled`: 見出しに置くか（新規投稿の画面だけ）
 *
 * Output: 置き場所の要素。見つかる前と、置かないときは null
 */
export const useHeaderSlot = (
    formRef: RefObject<HTMLElement | null>,
    enabled: boolean,
): Element | null => {
    const [slot, setSlot] = useState<Element | null>(null)
    useEffect(() => {
        const sheet = formRef.current?.closest("[data-overlay-content]")
        setSlot(
            enabled
                ? (sheet?.querySelector("[data-composer-header-slot]") ?? null)
                : null,
        )
    }, [enabled, formRef])
    return slot
}
