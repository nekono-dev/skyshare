/**
 * お試しの下書きをメモリに記録する。通信はせず、再読み込みすると消える。
 *
 * 投稿フォームが呼び先を切り替えるだけで済むよう、下書き API と同じ形で呼べるようにする。
 */
import type { DraftListItem } from "@/lib/timeline/draftList"

type DraftPosts = { posts: DraftListItem["posts"] }

/** 保存した下書き（更新の新しい順） */
let drafts: DraftListItem[] = []
let savedCount = 0

const save = (id: string, posts: DraftListItem["posts"]) => {
    drafts = [
        { id, posts, updatedAt: new Date().toISOString() },
        ...drafts.filter(draft => draft.id !== id),
    ]
    return { status: 200 as const, data: { id } }
}

export const getGuestDrafts = async () => ({
    status: 200 as const,
    data: { drafts },
})

export const createGuestDraft = async ({ posts }: DraftPosts) => {
    savedCount += 1
    return save(`guestdraft${savedCount}`, posts)
}

export const updateGuestDraft = async ({
    id,
    posts,
}: DraftPosts & { id: string }) => save(id, posts)

export const deleteGuestDraft = async ({ id }: { id: string }) => {
    drafts = drafts.filter(draft => draft.id !== id)
    return { status: 200 as const, data: {} }
}
