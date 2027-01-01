/** Entry関連の文言（英語）。キー集合は日本語辞書と一致させる。 */
import type { MessageEntries } from "../../messageEntries"

export const entry = {
    "entry.noText": "(No text)",
    "entry.card.noCaption": "No caption.",
    "entry.card.sourceDeleted": "Original post deleted",
    "entry.card.deleteConfirmAria": "Confirm Entry deletion",
    "entry.edit.aria": "Edit Entry",
    "entry.edit.heading": "Heading",
    "entry.edit.caption": "Caption",
    "entry.edit.remaining": "Left",
    "entry.edit.updateFailed": "Failed to update the Entry.",
    "entry.card.open": "Open",
    "entry.deleteConfirm.title": "Choose what to delete",
    "entry.deleteConfirm.orphanTitle": "Delete this Entry?",
    "entry.deleteConfirm.legacy":
        "This Entry was created with an older format and can't be deleted together with its Bluesky post. Delete only the Skyshare link, or delete the post directly on Bluesky.",
    "entry.deleteConfirm.unknown":
        "The state of the Bluesky post can't be checked, so deleting together with the post isn't possible right now. Please try again later.",
    "entry.deleteConfirm.deleteLink": "Delete Skyshare link only",
    "entry.deleteConfirm.deleteLinkAndPost": "Delete link and Bluesky post",
    "entry.deletePosts.aria": "Final confirmation to delete Bluesky posts",
    "entry.deletePosts.title": "Really delete the Bluesky posts?",
    "entry.deletePosts.summarySingle": "This will delete 1 Bluesky post.",
    "entry.deletePosts.summaryThread_one":
        "This will delete a Bluesky thread ({count} post).",
    "entry.deletePosts.summaryThread_other":
        "This will delete a Bluesky thread ({count} posts).",
    "entry.deletePosts.warning":
        "This can't be undone. Replies from other people will not be deleted.",
    "entry.deletePosts.listAria": "Bluesky posts to be deleted",
    "entry.deletePosts.deleteAll": "Delete all",
    "entry.draft.thread_one": "Thread ({count} post)",
    "entry.draft.thread_other": "Thread ({count} posts)",
    "entry.draft.empty": "No drafts.",
    "entry.draft.saveConfirm": "Save this post as a draft?",
    "entry.draft.saving": "Saving draft...",
    "entry.draft.save": "Save draft",
    "entry.draft.discard": "Discard",
    "entry.draft.keepEditing": "Keep editing",
    "entry.list.loadFailed": "Failed to load Entries.",
    "entry.list.empty": "No Entries to show.",
    "entry.list.end": "You've reached the first Entry",
    "entry.list.paginationAria": "Entry list pagination",
    "entry.list.infiniteAria": "Entry list auto-load",
    "entry.legacy.confirm": "Delete this post?",
    "entry.legacy.deleteFailed": "Failed to delete the post.",
    "entry.legacy.oauthUnsupported":
        "Posts in the old format can't be deleted while logged in with Bluesky. Log in again with an app password to delete them.",
    "entry.detail.viewSource": "View original post on Bluesky",
    "entry.detail.guestExpired":
        "Demo posts are only available while the tab they were posted from stays open. Closing or reloading that tab removes them.",
    "entry.detail.guestNotice":
        "This is a demo. People who open your share link see a page like this.",
    "entry.detail.threadRest": "More in this thread",
    "entry.detail.cardLabel": "Link card preview",
    "entry.detail.postedAt": "Posted: {date}",
    "entry.detail.noDate": "no data",
    "entry.detail.sourceDeleted":
        "The original post has been deleted, so only the saved content is shown.",
    "entry.detail.error404Title": "Entry Not Found",
    "entry.detail.error404Body": "Entry is not found",
    "entry.detail.errorInvalid": "Invalid skyshare entry",
    "entry.detail.error503Title": "Service Temporarily Unavailable",
    "entry.detail.error503Body":
        "Data fetching is busy. Please try again in a moment.",
    "entry.detail.error500Title": "Internal Server Error",
    "entry.detail.error500Body": "An error occurred while generating the page.",
} satisfies MessageEntries
