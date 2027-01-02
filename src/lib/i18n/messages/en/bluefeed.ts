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
    "bluefeed.picker.scheduled": "Scheduled posts cannot be added to a feed",
    "bluefeed.scheduleUnavailable":
        "A post that is added to a feed cannot be scheduled",
    "bluefeed.retry": "Retry",
    "bluefeed.add.added": "Added to \u201c{name}\u201d.",
    "bluefeed.add.failed":
        "Posted, but the post could not be added to \u201c{name}\u201d.",
    "bluefeed.add.reason.permissionRequired":
        "You do not have permission to use bluefeed. {link} to use it.",
    "bluefeed.add.reason.feedNotFound":
        "The feed was not found for this account.",
    "bluefeed.add.reason.postNotFound":
        "bluefeed cannot find the post yet. Wait a little and try again.",
    "bluefeed.add.reason.unavailable":
        "bluefeed could not be reached or did not accept the request.",
    "bluefeed.reauthorize.link": "Log in again",
} satisfies MessageEntries
