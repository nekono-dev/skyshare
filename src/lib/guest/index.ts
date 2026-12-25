/**
 * ログイン不要のお試し表示の入口。本体の画面は、このファイルだけを import する。
 *
 * お試しの処理はこのフォルダと `src/components/guest/` に閉じ込め、本体には呼び先の切り替えだけを置く。
 * - `samples/`: 最初から見せる固定の投稿
 * - `state.ts`・`posting.ts`・`drafts.ts`: 試した操作の記録（メモリだけに置き、再読み込みで消える）、投稿の組み立て、下書き
 * - `previewChannel.ts`: 別のタブで開く共有リンクのページへ、お試しの投稿を渡す
 */
export {
    createGuestEntry,
    deleteGuestEntry,
    getGuestEntries,
    getGuestThreads,
    resolveGuestDeleteScope,
} from "./state"
export {
    createGuestDraft,
    deleteGuestDraft,
    getGuestDrafts,
    updateGuestDraft,
} from "./drafts"
export { submitGuestThread, uploadGuestVideo } from "./posting"
export { isGuestPostedRkey, requestGuestSample } from "./previewChannel"
export { findGuestFixedSample, type GuestSample } from "./samples"
export { SAMPLE_OG_IMAGE_PATH, guestEntryPath } from "./samples/assets"
