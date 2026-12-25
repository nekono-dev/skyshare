/** ゲスト表示のサンプル投稿の文言（英語）。キー集合は日本語辞書と一致させる。 */
import type { MessageEntries } from "../../messageEntries"

export const guest = {
    "guest.userName": "Guest user",
    "guest.photoAlt": "Illustration of a yacht on the sea",
    "guest.linked.text":
        "I drew mountains at sunset! Posting from Skyshare creates a share link with a card image like this one. Use the buttons in the post list to share it on X and more.",
    "guest.linked.imageAlt": "Illustration of mountains at sunset",
    "guest.linked.heading": "I drew mountains at sunset!",
    "guest.unlinked.text":
        "A day at the sea. You can also create a link later for past posts that don't have one.",
    "guest.unlinked.heading": "A day at the sea.",
    "guest.video.text":
        "I filmed the starry sky. Share links can be created from video posts too.",
    "guest.video.heading": "I filmed the starry sky.",
    "guest.video.alt": "Video of the starry sky",
    "guest.thread.rootText":
        "My weekend travel diary. A whole thread can be put into a single share link.",
    "guest.thread.heading": "Weekend travel diary",
    "guest.thread.replyText":
        "On day two I walked around a port town. The rest of the thread is readable on the same page.",
} satisfies MessageEntries
