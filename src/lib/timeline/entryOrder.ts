/**
 * 一方の一覧での Entry の変更を、もう一方の読み込み済みの一覧に反映する。
 */
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"

const rkeyOf = (uri: string): string => uri.slice(uri.lastIndexOf("/") + 1)

/**
 * 作成した Entry を、Entry 一覧の並び（レコードキーの新しい順）に合う位置へ加える。
 *
 * Input:
 * - `entries`: 読み込み済みの Entry 一覧
 * - `entry`: 作成した Entry
 * - `hasMore`: 一覧に続きがあるか。続きに入る Entry は、後で読み込まれるため加えない
 *
 * 例: `[c, a]` に b を加えると `[c, b, a]`
 */
export const insertEntry = (
    entries: TimelineSkyshareEntry[],
    entry: TimelineSkyshareEntry,
    hasMore: boolean,
): TimelineSkyshareEntry[] => {
    if (entries.some(({ uri }) => uri === entry.uri)) return entries
    const index = entries.findIndex(
        ({ uri }) => rkeyOf(uri) < rkeyOf(entry.uri),
    )
    if (index === -1) return hasMore ? entries : [...entries, entry]
    return entries.toSpliced(index, 0, entry)
}

/**
 * 投稿一覧の中の Entry を置き換える。
 *
 * Input:
 * - `threads`: 読み込み済みの投稿一覧
 * - `entryUri`: 変わった Entry
 * - `next`: 置き換える内容。null なら削除
 * - `postDeleted`: 元の投稿も削除したか。真なら、そのスレッドを一覧から除く
 */
export const replaceEntryInThreads = (
    threads: ThreadGroup[],
    entryUri: string,
    next: TimelineSkyshareEntry | null,
    postDeleted: boolean,
): ThreadGroup[] =>
    threads.flatMap(group => {
        const posts = [group.rootPost, ...group.replies]
        if (!posts.some(post => post.skyshareEntry?.uri === entryUri))
            return [group]
        if (postDeleted) return []
        const [rootPost, ...replies] = posts.map(post =>
            post.skyshareEntry?.uri === entryUri
                ? { ...post, skyshareEntry: next ?? undefined }
                : post,
        )
        return [{ rootPost, replies }]
    })
