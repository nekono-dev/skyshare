/** Messages for the bluefeed integration. */
import type { MessageEntries } from "../../messageEntries"

export const bluefeed = {
    "bluefeed.setting.label": "Connect to bluefeed",
    "bluefeed.setting.help": "Adds posts to the top of your own feed.",
    "bluefeed.setting.description":
        "After you post, the post is added to the top of a feed you made on {link}. In a thread, only the first post is added. This cannot be combined with scheduled posts. Only a short-lived proof of your identity and the location of the post are sent to bluefeed.",
    "bluefeed.picker.title": "Add to a feed",
    "bluefeed.picker.none": "Don't add",
    "bluefeed.picker.selected": "Add to \u201c{name}\u201d",
    "bluefeed.picker.clear": "Don't add to a feed",
    "bluefeed.picker.loading": "Loading feeds…",
    "bluefeed.picker.loadFailed": "Could not load your feeds.",
    "bluefeed.picker.empty":
        "You have no feeds yet. Make one on {link}, then load again.",
    "bluefeed.picker.reload": "Load again",
    "bluefeed.retry": "Retry",
    "bluefeed.permissionRequired":
        "You do not have permission to use bluefeed. {link} to use it.",
    "bluefeed.reauthorize.link": "Log in again",
    "bluefeed.added": "Added to “{name}”.",
    "bluefeed.addFailed": "Could not add to “{name}”.",
    "bluefeed.addFailed.permission": "Could not add to the feed.",
} satisfies MessageEntries
