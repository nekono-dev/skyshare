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
    "page.login.oldUi": "Looking for the old UI? {link}",
    "page.login.guest": "New here? {link}",
    "page.login.guestLink": "See what Skyshare can do",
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
    "page.guest.tryNote":
        "Demo posts only appear on your screen and are not posted to Bluesky. If you are logged in, your own screen opens instead of the demo.",
    "page.login.v2Notice":
        "★ Skyshare v2 is under development. Here are the differences.",
    "page.login.persist.title": "Persistent Skyshare-generated content",
    "page.login.persist.item1":
        "Until now, images and text data were stored on the developer's backend. Because the developer had to bear the backend costs, data had to be given an expiration date.",
    "page.login.persist.item2":
        "In v2, content generated with Skyshare is stored on your PDS. This means you can keep it forever, as long as you don't delete your account (and Bluesky keeps hosting your PDS) {bold}",
    "page.login.persist.item2Bold": "(data no longer expires)",
    "page.login.thumb.title":
        "More freedom in generating cross-post thumbnails",
    "page.login.thumb.item1":
        "In v1, the cross-post thumbnail (link card image) was generated on the server side in the cloud. In v2 it is generated on the client side.",
    "page.login.thumb.item2":
        "This makes the link card image flexibly editable. {bold}At the moment, you can crop the part you want as the thumbnail and adjust the display position when several images are placed.",
    "page.login.thumb.item2Bold":
        "(editing of generated link card images added)",
    "page.login.thumb.item3":
        "If there is demand, we are considering preparing a separate image for the link card (no automatic generation) or processing depending on labeler state... In short, something like mosaicking the thumbnails of R-18 images.",
    "page.login.other.title":
        "Many other improvements that make it easier to use",
    "page.login.other.item1":
        "Many things that weren't possible in v1 now are. The backend is mostly done, and the release is planned once the layout and feature adjustments and additions and the source code cleanup are finished.",
    "page.login.other.item2":
        "We are hard at work toward the official release, so your impressions and requests with {hashtag} or similar would be a great encouragement.",
    "page.legacyPost.title": "Post by {profile}",
    "page.legacyPost.viewOnBluesky": "View the post on Bluesky",
    "page.legacyPost.noImages": "No images.",
    "page.legacyPost.imagesAria": "Post images",
    "page.legacyPost.error404Title": "Post Not Found",
    "page.legacyPost.notFound": "Post is not found",
    "page.legacyPost.invalidId": "Invalid post identifier",
} satisfies MessageEntries
