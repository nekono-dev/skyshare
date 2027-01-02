/** スマホの幅（`Overlay` が下から開く幅と同じ）かを返す React フック。 */
import { useSyncExternalStore } from "react"

const QUERY = "(max-width: 639px)"

const subscribe = (listener: () => void): (() => void) => {
    const query = window.matchMedia(QUERY)
    query.addEventListener("change", listener)
    return () => query.removeEventListener("change", listener)
}

export const useMobileLayout = (): boolean =>
    useSyncExternalStore(
        subscribe,
        () => window.matchMedia(QUERY).matches,
        () => false,
    )
