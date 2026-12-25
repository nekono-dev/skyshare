/**
 * ゲスト表示用のスレッド一覧を組み立てる。
 *
 * - 利用者に機能を紹介するためのデータで、紹介したい使い方 1 つにつき 1 件だけ置く。
 * - 表示の確認用の投稿は追加しない（確認には検証用アカウントを使う。`docs/DEVELOP.md` の「検証用アカウント」）。
 */
import { entryAtUri } from "@/lib/atproto/nsid"
import type { Translator } from "@/lib/i18n/translate"
import type {
    ThreadGroup,
    TimelinePost,
    TimelineSkyshareEntry,
} from "@/lib/timeline/posts"
import {
    GUEST_VIDEO_PLAYLIST_URL,
    GUEST_VIDEO_POSTER_PATH,
    SAMPLE_OG_IMAGE_PATH,
    SAMPLE_PHOTO_PATH,
    guestEntryPath,
} from "./assets"
import { siteOrigin } from "@/vars"

const GUEST_DID = "did:plc:guestdemo"
/** サンプル画像（1200×630）の縦横比 */
const SAMPLE_ASPECT_RATIO = { width: 1200, height: 630 }

/** 投稿ごとに異なる項目。残りの項目は `rkey` から組み立てる */
type GuestPostSeed = Pick<TimelinePost, "indexedAt" | "text"> &
    Partial<Pick<TimelinePost, "images" | "video">> & {
        rkey: string
    }

/** 1 件のサンプル。スレッドと、その起点の投稿に対応する共有リンクの組 */
export type GuestSample = {
    /** 一覧に出すスレッド。最初からリンクがある例だけ、起点の投稿が `skyshareEntry` を持つ */
    thread: ThreadGroup
    /** 作成済みのリンク、またはお試しで「作成」を押したときにできるリンク */
    entry: TimelineSkyshareEntry
}

const buildPost = (t: Translator["t"], seed: GuestPostSeed): TimelinePost => ({
    uri: `at://${GUEST_DID}/app.bsky.feed.post/${seed.rkey}`,
    cid: `bafyrei${seed.rkey}`,
    url: `https://bsky.app/profile/guest.demo/post/${seed.rkey}`,
    indexedAt: seed.indexedAt,
    author: {
        did: GUEST_DID,
        handle: "guest.demo",
        displayName: t("guest.userName"),
    },
    text: seed.text,
    images: seed.images ?? [],
    ...(seed.video ? { video: seed.video } : {}),
})

const buildSample = (
    t: Translator["t"],
    seed: GuestPostSeed & {
        /** 最初からリンクを作成済みとして見せるか */
        linked: boolean
        entry: { heading: string; visualUrl: string }
        replies?: GuestPostSeed[]
    },
): GuestSample => {
    const post = buildPost(t, seed)
    const entry: TimelineSkyshareEntry = {
        uri: entryAtUri(GUEST_DID, seed.rkey),
        cid: `${post.cid}entry`,
        createdAt: seed.indexedAt,
        sourceUri: post.uri,
        sourceCid: post.cid,
        heading: seed.entry.heading,
        caption: seed.text,
        visualUrl: seed.entry.visualUrl,
        webUrl: `${siteOrigin}${guestEntryPath(seed.rkey)}`,
    }
    return {
        thread: {
            rootPost: seed.linked ? { ...post, skyshareEntry: entry } : post,
            replies: (seed.replies ?? []).map(reply => buildPost(t, reply)),
        },
        entry,
    }
}

/**
 * ゲスト表示用のサンプルの一覧を、指定言語の文言で組み立てる。
 *
 * Input:
 * - `t`: 表示言語の翻訳関数
 *
 * Output:
 * - リンク作成済みの画像投稿・未作成の画像投稿・動画投稿・スレッドの 4 件（新しい順）
 */
export const buildGuestSamples = (t: Translator["t"]): GuestSample[] => [
    buildSample(t, {
        rkey: "guestlinked",
        linked: true,
        indexedAt: "2026-09-06T10:00:00.000Z",
        text: t("guest.linked.text"),
        images: [
            {
                url: SAMPLE_OG_IMAGE_PATH,
                alt: t("guest.linked.imageAlt"),
                cid: "bafkreiguestlinked",
                aspectRatio: SAMPLE_ASPECT_RATIO,
            },
        ],
        entry: {
            heading: t("guest.linked.heading"),
            visualUrl: SAMPLE_OG_IMAGE_PATH,
        },
    }),
    buildSample(t, {
        rkey: "guestunlinked",
        linked: false,
        indexedAt: "2026-09-05T09:00:00.000Z",
        text: t("guest.unlinked.text"),
        images: [
            {
                url: SAMPLE_PHOTO_PATH,
                alt: t("guest.photoAlt"),
                cid: "bafkreiguestunlinked",
                aspectRatio: SAMPLE_ASPECT_RATIO,
            },
        ],
        entry: {
            heading: t("guest.unlinked.heading"),
            visualUrl: SAMPLE_PHOTO_PATH,
        },
    }),
    buildSample(t, {
        rkey: "guestvideo",
        linked: false,
        indexedAt: "2026-09-04T08:30:00.000Z",
        text: t("guest.video.text"),
        video: {
            cid: "bafkreiguestvideo",
            playlistUrl: GUEST_VIDEO_PLAYLIST_URL,
            thumbnailUrl: GUEST_VIDEO_POSTER_PATH,
            alt: t("guest.video.alt"),
            aspectRatio: { width: 16, height: 9 },
        },
        entry: {
            heading: t("guest.video.heading"),
            visualUrl: GUEST_VIDEO_POSTER_PATH,
        },
    }),
    buildSample(t, {
        rkey: "guestthread",
        linked: true,
        indexedAt: "2026-09-03T12:00:00.000Z",
        text: t("guest.thread.rootText"),
        images: [
            {
                url: SAMPLE_PHOTO_PATH,
                alt: t("guest.photoAlt"),
                cid: "bafkreiguestthread",
                aspectRatio: SAMPLE_ASPECT_RATIO,
            },
        ],
        entry: {
            heading: t("guest.thread.heading"),
            visualUrl: SAMPLE_PHOTO_PATH,
        },
        replies: [
            {
                rkey: "guestthreadreply",
                indexedAt: "2026-09-03T12:05:00.000Z",
                text: t("guest.thread.replyText"),
            },
        ],
    }),
]
