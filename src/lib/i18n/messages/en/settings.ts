/** 設定画面の文言（英語）。キー集合・スロット名は日本語辞書と一致させる。 */
import type { MessageEntries } from "../../messageEntries"

export const settings = {
    "settings.helpLink": "Need help? Click here.",
    "settings.feedbackLink": "Report a bug or request a feature.",
    "settings.display.title": "Display",
    "settings.theme.label": "Theme",
    "settings.theme.system": "System",
    "settings.theme.light": "Light",
    "settings.theme.dark": "Dark",
    "settings.locale.label": "Language",
    "settings.locale.system": "Follow system settings",
    "settings.timelineHidden.label": "Hide the timeline",
    "settings.timelineHidden.description":
        "When on, only the post form is shown and the timeline is not loaded.",
    "settings.post.title": "Post",
    "settings.creator.title": "Creator mode",
    "settings.creator.label": "Use creator mode",
    "settings.creator.description":
        "Choose from every link card effect, including frosted glass and bokeh. In a thread, also pick the post used for the card. Special text and connected services are available too.",
    "settings.creator.help": "Unlocks every card effect and special text.",
    "settings.creator.services": "Connected services",
    "settings.creator.button.label": "Show the switch in the composer",
    "settings.creator.button.description":
        "Turn creator mode and connected services on or off from the composer.",
    "settings.crossPost.title": "Cross-post",
    "settings.pinnedFormDisabled.label": "Don't pin the post form",
    "settings.pinnedFormDisabled.description":
        "When on, the post form is no longer pinned to the top of the screen. Open it with the sidebar or the floating new post button.",
    "settings.manualImageAttach.label": "Attach images manually",
    "settings.manualImageAttach.description":
        "When on, no Skyshare URL is issued. When using a post intent ({popup}popup), set the images in the target SNS's post form.",
    "settings.linkCardPriority.label": "Prefer the Skyshare link card",
    "settings.linkCardPriority.description":
        "When a Skyshare link card is created, link cards for other sites are excluded.",
    "settings.truncateIntentText.label": "Truncate long text when sharing",
    "settings.truncateIntentText.description":
        'When on, when sharing to X or Taittsuu, the text is shortened with "..." so that it fits within the 140-character limit. Not available while Attach images manually is on.',
    "settings.hashtagSuggest.label": "Show hashtag suggestions",
    "settings.hashtagSuggest.description":
        'When on, a list of hashtag suggestions appears when you type "#" in the post text.',
    "settings.mentionSuggest.label": "Show mention suggestions",
    "settings.mentionSuggest.description":
        'When on, a list of mention suggestions appears when you type "@" in the post text.',
    "settings.gate.label": "Default reply and quote settings",
    "settings.gate.description":
        "Default settings for who can reply and whether quoting is allowed, used as the initial values for new posts.",
    "settings.gate.editButton": "Edit default reply and quote settings",
    "settings.syncGate.label": "Remember reply and quote options",
    "settings.syncGate.description":
        "When on, the reply and quote settings you choose when posting become the defaults from next time. When off, they return to the saved defaults after posting.",
    "settings.shareTarget.description":
        "Choose what opens right after you post. If you use X and other services in a browser rather than their apps, pick something other than the share menu.",
    "settings.mastodon.instance.label": "Mastodon{mastodon} instance",
    "settings.mastodon.instance.description":
        "The instance domain used when sharing to Mastodon. If not set, mastodon.social is used.",
    "settings.mastodon.domainError":
        "The domain format is invalid. Enter only the domain name, without a scheme (such as https://) or a path (anything after /).",
    "settings.misskey.instance.label": "Misskey{misskey} instance",
    "settings.misskey.instance.description":
        "The instance domain used when sharing to Misskey. If not set, misskey.io is used.",
    "settings.misskey.domainError":
        "The domain format is invalid. Enter only the domain name, without a scheme (such as https://) or a path (anything after /).",
} satisfies MessageEntries
