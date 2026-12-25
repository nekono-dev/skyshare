/** ページ固有の文言（英語）。キー集合・スロット名は日本語辞書と一致させる。 */
import type { MessageEntries } from "../../messageEntries"

export const page = {
    "page.help.heading": "Past questions and fixes",
    "page.help.back": "Back to settings",
    "page.help.androidMedia.title": "Can't select images",
    "page.help.androidMedia.description":
        '"Permission was denied, so media can\'t be selected" is shown',
    "page.help.androidMedia.intro":
        "This message appears when your browser has not been allowed to access photos and videos.",
    "page.help.androidMedia.step1": 'Open the "Settings" app on your device',
    "page.help.androidMedia.step2":
        '"Apps" → choose the browser you use (such as Chrome)',
    "page.help.androidMedia.step3":
        '"Permissions" → change "Photos and videos" (or "Files and media") to allowed',
    "page.help.androidMedia.outro":
        "If you have installed it as an app (PWA), change the setting of the browser you used to install it.",
    "page.help.beta.title": 'What does the "beta" badge mean?',
    "page.help.beta.description":
        "It marks features we are offering on a trial basis before their official release. They may have bugs or be hard to use. If you notice anything, please let us know through {link}.",
    "page.help.beta.feedbackLink": "feedback",
    "page.accounts.heading": "Switch account",
    "page.accounts.description":
        'Click a card to switch to that account. Use the "Log out" button on a card to log out of that account.',
    "page.entries.heading": "Skyshare Entries",
    "page.jump.opening": "Opening the post screen…",
    "page.jump.hint":
        "If this doesn't switch after a while, check your popup blocker settings or close this window.",
    "page.guest.heading": "Take your Bluesky posts to other networks.",
    "page.guest.lead":
        "Skyshare is a web app that creates a share link as you post to Bluesky, so you can spread it on X and more with a card image.",
    "page.guest.post.title": "Post as usual",
    "page.guest.post.body":
        "Post images, videos, and threads to Bluesky. Drafts and scheduled posts are available too.",
    "page.guest.link.title": "Get a share link",
    "page.guest.link.body":
        "The link's card image is made from the images in your post, and you can crop the part to show. The data is stored in your own Bluesky data storage (PDS).",
    "page.guest.share.title": "Share on other networks",
    "page.guest.share.body":
        "Open the post screen of X, Taittsuu, Mastodon, or Misskey with your text and link already filled in.",
    "page.guest.try": "Try the screens",
    "page.guest.login": "Log in",
    "page.guest.oldUi": "Use the old version",
    "page.guest.tryNote":
        "Demo posts only appear on your screen and are not posted to Bluesky. If you are logged in, your own screen opens instead of the demo.",
    "page.legacyPost.title": "Post by {profile}",
    "page.legacyPost.viewOnBluesky": "View the post on Bluesky",
    "page.legacyPost.noImages": "No images.",
    "page.legacyPost.imagesAria": "Post images",
    "page.legacyPost.error404Title": "Post Not Found",
    "page.legacyPost.notFound": "Post is not found",
    "page.legacyPost.invalidId": "Invalid post identifier",
} satisfies MessageEntries
