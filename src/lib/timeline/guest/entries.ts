/** ゲスト表示用の Entry 一覧と削除確認データを、スレッドの一覧から導く。 */
import type { EntryDeleteScope } from "@/lib/timeline/resolveEntryDeleteScope"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"

/**
 * スレッドの一覧から、作成済みの Entry を取り出す。
 *
 * Input:
 * - `threads`: `buildGuestThreads` の結果
 *
 * Output:
 * - Entry の一覧（スレッドの並び順）
 */
export const buildGuestEntries = (
    threads: readonly ThreadGroup[],
): TimelineSkyshareEntry[] =>
    threads.flatMap(({ rootPost }) =>
        rootPost.skyshareEntry ? [rootPost.skyshareEntry] : [],
    )

/**
 * Entry 削除確認ダイアログが参照する、`sourceUri` ごとの削除範囲を組み立てる。
 *
 * Input:
 * - `threads`: `buildGuestThreads` の結果
 *
 * Output:
 * - `sourceUri` → 削除範囲（実際の `getPostThread` は呼ばず、スレッド全体を削除可能とする）
 */
export const buildGuestDeleteScopes = (
    threads: readonly ThreadGroup[],
): Record<string, EntryDeleteScope> =>
    Object.fromEntries(
        threads
            .filter(({ rootPost }) => rootPost.skyshareEntry)
            .map(({ rootPost, replies }) => [
                rootPost.uri,
                { kind: "deletable", posts: [rootPost, ...replies] },
            ]),
    )
