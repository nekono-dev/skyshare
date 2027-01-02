/** 予約投稿の文言（英語）。キー集合は日本語辞書と一致させる。 */
import type { MessageEntries } from "../../messageEntries"

export const schedule = {
    "schedule.submit": "Schedule",
    "schedule.submitAll": "Schedule all",
    "schedule.unavailableVideo": "Posts with a video cannot be scheduled.",
    "schedule.unavailableDisabled":
        "To schedule posts, connect to Chronosky first.",
    "schedule.sending": "Scheduling…",
    "schedule.cancelling": "Cancelling the scheduled post…",
    "schedule.created": "Scheduled.",
    "schedule.updated": "The scheduled post was updated.",
    "schedule.cancelled": "The scheduled post was cancelled.",
    "schedule.loadingEdit": "Loading the scheduled post…",
    "schedule.applied": "Loaded the scheduled post.",
    "schedule.picker.button": "Set a schedule",
    "schedule.picker.title": "Schedule",
    "schedule.picker.runAt": "Post at",
    "schedule.picker.set": "Set",
    "schedule.picker.clear": "Clear",
    "schedule.picker.close": "Close",
    "schedule.picker.slots.pending": "Pending scheduled posts",
    "schedule.picker.slots.monthly": "Scheduled in 30 days",
    "schedule.picker.slotsCount": "{used} / {max}",
    "schedule.picker.slotsUnlimited": "{used} (no limit)",
    "schedule.picker.slotsFull.pending":
        "You have reached the limit of pending scheduled posts. Cancel one to schedule another.",
    "schedule.picker.slotsFull.monthly":
        "You have reached the number of posts you can schedule in 30 days.",
    "schedule.range.tooSoon":
        "Choose a time at least {minutes} minutes from now.",
    "schedule.range.tooLate": "Choose a time within {days} days from now.",
    "schedule.editCancel.title": "Stop editing the scheduled post",
    "schedule.editCancel.cancelSchedule": "Cancel the scheduled post",
    "schedule.editCancel.keep": "Keep it scheduled and close",
    "schedule.editCancel.continue": "Keep editing",
    "schedule.setting.label": "Scheduled posts",
    "schedule.setting.description":
        "Post at a time you choose. Posts are scheduled on {link}, a scheduled posting service for Bluesky. Only {image} posts can be scheduled.",
    "schedule.setting.help": "Scheduled on {link}. No videos.",
    "schedule.setting.mediaImageAlt": "Image",
    "schedule.setting.chronoskyName": "Chronosky",
    "schedule.setting.chronoskyAria":
        "Chronosky (a scheduled posting service for Bluesky, opens in a new tab)",
    "schedule.setting.disabled":
        "Scheduled posts are turned off. Posts already scheduled stay on Chronosky and will be published as planned.",
    "schedule.connection.title": "Connection to Chronosky",
    "schedule.connection.loading": "Checking the connection to Chronosky…",
    "schedule.connection.ready":
        "Before scheduling, check in the {link} settings that the scheduler is authorized.",
    "schedule.connection.connected": "Connected to Chronosky. ",
    "schedule.scheduler.validUntil": "Scheduler authorized until {date}",
    "schedule.scheduler.unauthorized":
        "The Chronosky scheduler is not authorized, so scheduled posts will not be published. {link} before the scheduled time.",
    "schedule.scheduler.expiresEarly":
        "The Chronosky scheduler authorization ends on {date}, before this time, so the post will not be published. {link} to extend it.",
    "schedule.scheduler.link": "Authorize the scheduler on Chronosky",
    "schedule.connection.permissionRequired":
        "To schedule posts, allow the use of {link} on Bluesky.",
    "schedule.connection.signupRequired":
        "To schedule posts, sign up for {link}, then check again.",
    "schedule.connection.unavailable":
        "Could not connect to {link}. Please try again later.",
    "schedule.connection.code": "Error: {code}",
    "schedule.connection.authorize": "Allow on Bluesky",
    "schedule.connection.recheck": "Check again",
    "schedule.connection.authorized": "You allowed the use of Chronosky.",
    "schedule.credential.startFailed":
        "Could not open the Bluesky permission page. Please try again later.",
    "schedule.authResult.title": "Permission to use Chronosky",
    "schedule.authResult.close": "Close",
    "schedule.authResult.Denied":
        "Permission was not given on Bluesky, so posts cannot be scheduled on Chronosky.",
    "schedule.authResult.AccountMismatch":
        "Permission was given by a different account. Please allow it with the account you are logged in with.",
    "schedule.authResult.failed":
        "Could not complete the permission. Please try again later.",
    "schedule.list.empty": "No scheduled posts.",
    "schedule.list.pendingTitle": "Pending",
    "schedule.list.runningTitle": "Publishing",
    "schedule.list.failedTitle": "Scheduled posts not published: {count}",
    "schedule.list.failedLink": "Check on Chronosky",
    "schedule.list.postCount": "{count} posts",
    "schedule.list.edit": "Edit this scheduled post",
    "schedule.list.deleteHistory": "Delete history",
    "schedule.list.restore": "Restore",
    "schedule.list.restoreAria": "Restore to form",
    "schedule.list.openSettings": "Open Settings",
    "schedule.list.reload": "Reload",
    "schedule.list.loadFailed": "Could not load the scheduled posts.",
    "schedule.list.deleteTitle": "Delete history",
    "schedule.list.deleteMessage":
        "This scheduled post will be removed from the history. Continue?",
    "schedule.list.deleteConfirm": "Delete",
    "schedule.error.invalid": "The scheduled post is not valid.",
    "schedule.error.notFound":
        "Not found. It may have been posted or cancelled.",
    "schedule.error.running": "It is running and cannot be changed now.",
    "schedule.error.tooMany":
        "You have too many scheduled posts. Cancel some first.",
    "schedule.error.server": "Failed to process the scheduled post.",
    "schedule.failure.CredentialMissing":
        "The permission for scheduling was missing. Restore the post to the form and schedule it again.",
    "schedule.failure.CredentialInvalid":
        "The permission for scheduling could not be read. Restore the post to the form and schedule it again.",
    "schedule.failure.CredentialExpired":
        "The permission for scheduling was no longer valid. Restore the post to the form and schedule it again.",
    "schedule.failure.InvalidRecord": "The post content was not accepted.",
    "schedule.failure.ImageMissing": "An attached image was not found.",
    "schedule.failure.RetryExceeded":
        "Temporary failures continued and the post was not made.",
    "schedule.failure.unknown": "The post was not made.",
    "schedule.threadTooLong": "You can schedule a thread of up to {max} posts.",
    "schedule.sharedGate":
        "When scheduling, the settings of the first post apply to the whole thread.",
    "schedule.list.legacy": "Old method",
    "schedule.list.legacyNote":
        "Skyshare will publish this as planned. It cannot be edited.",
    "schedule.list.cancel": "Cancel the scheduled post",
    "schedule.list.cancelTitle": "Cancel the scheduled post",
    "schedule.list.cancelMessage":
        "This cancels the scheduled post and deletes its content. Continue?",
    "schedule.error.permissionRequired": "Allow Chronosky in Settings first.",
    "schedule.error.signupRequired":
        "Sign up for Chronosky from Settings first.",
    "schedule.error.unavailable": "Could not reach Chronosky. Try again later.",
    "schedule.error.slotTaken":
        "Too close to another scheduled post (10+ minutes on the free plan).",
    "schedule.error.tooSoon": "Choose a time more than 5 minutes from now.",
    "schedule.error.tooLate": "Your plan does not allow a time that far ahead.",
    "schedule.error.monthlyLimit": "You reached your plan's 30-day limit.",
    "schedule.error.threadTooLong":
        "The thread is longer than your plan allows.",
    "schedule.error.imagesTooLarge":
        "Images exceed the limit (35 images, 10 MB).",
    "schedule.error.unsupported": "This can only be edited on Chronosky.",
    "schedule.error.notRecreated":
        "The original was cancelled. Press Schedule again.",
    "schedule.error.imageMissing":
        "Could not load the images of the scheduled post.",
} satisfies MessageEntries
