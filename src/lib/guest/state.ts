/**
 * お試しで行った操作をメモリに記録し、固定の投稿と合わせて一覧用のデータを返す。
 *
 * - 書き込みはブラウザでの操作からだけ行う。サーバーでは常に空のため、利用者の間で混ざらない。
 * - 画面を移動しても残り、再読み込みすると消える。端末にも保存しない。
 */
import type { Translator } from "@/lib/i18n/translate"
import type { ThreadGroup, TimelineSkyshareEntry } from "@/lib/timeline/posts"
import type { EntryDeleteScope } from "@/lib/timeline/resolveEntryDeleteScope"
import { getGuestFixedSamples, type GuestSample } from "./samples"

/** お試しで投稿した 1 件。`media` は表示用の URL と、その元のデータの対応 */
export type GuestPostedSample = GuestSample & { media: Map<string, Blob> }

/** 投稿した内容（新しい順） */
let postedSamples: GuestPostedSample[] = []
/** 起点の投稿の URI → リンクの有無。操作していない投稿は入れない */
const linkedByUri = new Map<string, boolean>()
/** 削除した固定の投稿の URI */
const deletedUris = new Set<string>()

const samplesOf = (translator: Translator): GuestSample[] => [
    ...postedSamples,
    ...getGuestFixedSamples(translator).filter(
        ({ thread }) => !deletedUris.has(thread.rootPost.uri),
    ),
]

const findBySource = (sourceUri: string, translator: Translator) =>
    samplesOf(translator).find(
        ({ thread }) => thread.rootPost.uri === sourceUri,
    )

const currentEntryOf = ({
    thread,
    entry,
    linked,
}: GuestSample): TimelineSkyshareEntry | undefined =>
    (linkedByUri.get(thread.rootPost.uri) ?? linked) ? entry : undefined

/** 投稿した内容を一覧の先頭に加える。 */
export const addGuestPostedSample = (sample: GuestPostedSample): void => {
    postedSamples = [sample, ...postedSamples]
}

/** 投稿した内容を、共有リンクの URI で探す（別のタブへ渡すため）。 */
export const findGuestPostedSample = (
    entryUri: string,
): GuestPostedSample | undefined =>
    postedSamples.find(({ entry }) => entry?.uri === entryUri)

/** 投稿一覧に出すスレッドを返す（新しい順）。 */
export const getGuestThreads = (translator: Translator): ThreadGroup[] =>
    samplesOf(translator).map(sample => ({
        rootPost: {
            ...sample.thread.rootPost,
            skyshareEntry: currentEntryOf(sample),
        },
        replies: sample.thread.replies,
    }))

/** 作成済みの共有リンクを返す（投稿一覧と同じ順）。 */
export const getGuestEntries = (
    translator: Translator,
): TimelineSkyshareEntry[] =>
    samplesOf(translator).flatMap(sample => currentEntryOf(sample) ?? [])

/** 削除の確認に出す範囲を返す。スレッド全体を削除できるものとして扱う。 */
export const resolveGuestDeleteScope = (
    sourceUri: string,
    translator: Translator,
): EntryDeleteScope => {
    const thread = findBySource(sourceUri, translator)?.thread
    return thread
        ? { kind: "deletable", posts: [thread.rootPost, ...thread.replies] }
        : { kind: "unknown" }
}

/** 共有リンクを作成したことにする。作れない投稿なら `undefined`。 */
export const createGuestEntry = (
    sourceUri: string,
    translator: Translator,
): TimelineSkyshareEntry | undefined => {
    const entry = findBySource(sourceUri, translator)?.entry
    if (entry) linkedByUri.set(sourceUri, true)
    return entry
}

/** 共有リンクを削除したことにする。`deletePost` が真なら投稿も一覧から除く。 */
export const deleteGuestEntry = (
    sourceUri: string,
    deletePost: boolean,
): void => {
    linkedByUri.set(sourceUri, false)
    if (!deletePost) return
    const posted = postedSamples.find(
        ({ thread }) => thread.rootPost.uri === sourceUri,
    )
    if (!posted) {
        deletedUris.add(sourceUri)
        return
    }
    postedSamples = postedSamples.filter(sample => sample !== posted)
    // 大きな画像や動画を抱え続けないよう、表示用の URL を手放す
    for (const url of posted.media.keys()) URL.revokeObjectURL(url)
}
