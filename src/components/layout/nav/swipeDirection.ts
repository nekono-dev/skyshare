/**
 * 指の動きから、隣のどちらのタブへ移るかを決める。
 */

/** 画面の幅に対して、この割合まで払うと移る */
const DISTANCE_RATIO = 0.3
/** 短くても、この速さ（px/ms）で払うと移る */
const FLICK_SPEED = 0.4
const FLICK_MIN_PX = 40

type Swipe = { dx: number; dy: number; elapsedMs: number; width: number }

/**
 * Output: 右隣のタブなら 1（左へ払った）、左隣なら -1（右へ払った）、移らないなら 0
 *
 * 例:
 * - `{ dx: -150, dy: 10, elapsedMs: 400, width: 390 }` → 1
 * - `{ dx: 60, dy: 5, elapsedMs: 100, width: 390 }` → -1（短いが、速く払った）
 * - `{ dx: -60, dy: 5, elapsedMs: 600, width: 390 }` → 0
 */
export const swipeDirection = ({
    dx,
    dy,
    elapsedMs,
    width,
}: Swipe): 1 | -1 | 0 => {
    const distance = Math.abs(dx)
    if (distance < Math.abs(dy) * 1.5) return 0
    const far = distance >= width * DISTANCE_RATIO
    const flicked =
        distance >= FLICK_MIN_PX &&
        distance / Math.max(elapsedMs, 1) >= FLICK_SPEED
    if (!far && !flicked) return 0
    return dx < 0 ? 1 : -1
}
