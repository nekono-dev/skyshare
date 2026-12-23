/** 予約投稿の文言（日本語）。 */
export const schedule = {
    "schedule.submit": "予約",
    "schedule.submitAll": "すべて予約",
    "schedule.unavailableVideo": "動画を含む投稿は予約できません。",
    "schedule.unavailableDisabled": "予約投稿は、設定で有効にすると使えます。",
    "schedule.unavailableLimits": "予約の制限値を取得できませんでした。",
    "schedule.sending": "予約しています…",
    "schedule.created": "予約しました。",
    "schedule.updated": "予約を更新しました。",
    "schedule.cancelled": "予約を取り消しました。",
    "schedule.loadingEdit": "予約を読み込んでいます…",
    "schedule.applied": "予約をフォームに読み込みました。",
    "schedule.runAtLabel": "{date}に予約",
    "schedule.setupGuide.title": "予約投稿を有効にしていません",
    "schedule.setupGuide.message":
        "設定画面で機能を有効にすると、予約投稿を使うことができます。",
    "schedule.setupGuide.open": "設定を開く",
    "schedule.setupGuide.close": "閉じる",
    "schedule.picker.button": "予約日時を指定",
    "schedule.picker.title": "予約日時",
    "schedule.picker.runAt": "投稿する日時",
    "schedule.picker.set": "設定",
    "schedule.picker.clear": "解除",
    "schedule.picker.close": "閉じる",
    "schedule.picker.slotsLabel": "待機中の予約の枠",
    "schedule.picker.slotsRemaining": "残り{remaining}件（{max}件まで）",
    "schedule.picker.slotsFull":
        "待機中の予約が上限に達しています。不要な予約を取り消すと予約できます。",
    "schedule.picker.expiresAt": "認証情報の有効期限: {date}",
    "schedule.range.tooSoon":
        "現在から{minutes}分後以降の日時を指定してください。",
    "schedule.range.tooLate":
        "現在から{days}日後までの日時を指定してください。",
    "schedule.editCancel.title": "予約の編集をやめます",
    "schedule.editCancel.cancelSchedule": "予約を取り消す",
    "schedule.editCancel.keep": "予約を残して閉じる",
    "schedule.editCancel.continue": "編集を続ける",
    "schedule.setting.label": "予約投稿",
    "schedule.setting.description":
        "日時を指定して投稿できます。有効にすると、Bluesky で予約投稿の権限を許可します。{image}の予約投稿のみ対応しています。",
    "schedule.setting.mediaImageAlt": "画像",
    "schedule.setting.mediaVideoAlt": "動画",
    "schedule.setting.chronoskyLead":
        "{video}の予約投稿や、高度な機能については{link}をご利用ください。",
    "schedule.setting.chronoskyName": "Chronosky",
    "schedule.setting.chronoskyAria":
        "Chronosky（Bluesky の予約投稿サービス、新しいタブで開く）",
    "schedule.setting.disableTitle": "予約投稿を無効にする",
    "schedule.setting.disableMessage":
        "待機中の予約{pending}件と、失敗した予約の履歴{failed}件も削除されます。よろしいですか。",
    "schedule.setting.disableMessagePending":
        "待機中の予約{count}件も取り消されます。よろしいですか。",
    "schedule.setting.disableMessageFailed":
        "失敗した予約の履歴{count}件も削除されます。よろしいですか。",
    "schedule.setting.disableMessageNone":
        "Bluesky での予約投稿の許可を取り消し、保管した認可の情報を削除します。よろしいですか。",
    "schedule.setting.disableConfirm": "無効にする",
    "schedule.setting.disabled": "予約投稿を無効にしました。",
    "schedule.setting.disabledWithDelete":
        "予約投稿を無効にし、{count}件の予約を削除しました。",
    "schedule.connection.title": "Chronosky との接続",
    "schedule.connection.loading": "Chronosky との接続を確認しています…",
    "schedule.connection.ready": "{link}で予約できます。",
    "schedule.connection.usage":
        "待機中 {pending}/{maxPending}件・30日間の予約 {monthly}/{maxMonthly}件",
    "schedule.connection.scheduler":
        "{link}の設定で「スケジューラを承認」していないと、予約しても投稿されません。承認は180日ごとに更新が必要です。",
    "schedule.connection.permissionRequired":
        "予約には、Bluesky で{link}を使う権限の許可が必要です。",
    "schedule.connection.signupRequired":
        "予約には{link}への登録が必要です。登録した後に、もう一度確認してください。",
    "schedule.connection.unavailable":
        "{link}に接続できませんでした。時間をおいて、もう一度お試しください。",
    "schedule.connection.code": "エラー: {code}",
    "schedule.connection.authorize": "Bluesky で許可する",
    "schedule.connection.recheck": "もう一度確認する",
    "schedule.connection.authorized": "Chronosky を使う権限を許可しました。",
    "schedule.credential.title": "予約投稿を有効にする",
    "schedule.credential.privacy":
        "認証情報はSkyshareに保存されます。情報の扱いは{link}をご覧ください。",
    "schedule.credential.intro":
        "Skyshareが予約した日時にBlueskyへ投稿することを許可します。",
    "schedule.credential.account":
        "{handle} アカウントの予約機能を有効化します。",
    "schedule.credential.startFailed":
        "Bluesky の許可の画面を開けませんでした。時間をおいて、もう一度お試しください。",
    "schedule.authResult.ok": "予約投稿を有効にしました。",
    "schedule.authResult.title": "Bluesky での予約投稿の許可",
    "schedule.authResult.close": "閉じる",
    "schedule.authResult.Denied":
        "Bluesky で許可されなかったため、予約投稿は無効のままです。",
    "schedule.authResult.AccountMismatch":
        "ログイン中とは別のアカウントで許可されたため、有効にしませんでした。同じアカウントで許可してください。",
    "schedule.authResult.SessionRequired":
        "ログインの期限が切れていたため、有効にできませんでした。ログインし直してから、もう一度お試しください。",
    "schedule.authResult.failed":
        "予約投稿を有効にできませんでした。時間をおいて、もう一度お試しください。",
    "schedule.credential.submit": "認証する",
    "schedule.credential.cancel": "キャンセル",
    "schedule.list.empty": "予約はありません。",
    "schedule.list.pendingTitle": "待機中",
    "schedule.list.historyTitle": "履歴",
    "schedule.list.postCount": "{count}件の投稿",
    "schedule.list.edit": "この予約を編集する",
    "schedule.list.deleteHistory": "履歴を削除",
    "schedule.list.restore": "フォームに書き戻す",
    "schedule.list.more": "さらに表示",
    "schedule.list.reload": "再読み込み",
    "schedule.list.loadFailed": "予約の一覧を取得できませんでした。",
    "schedule.list.deleteTitle": "履歴の削除",
    "schedule.list.deleteMessage":
        "この予約の履歴を削除します。よろしいですか。",
    "schedule.list.deleteConfirm": "削除する",
    "schedule.status.pending": "待機中",
    "schedule.status.running": "実行中",
    "schedule.status.failed": "失敗",
    "schedule.error.invalid": "予約の内容が正しくありません。",
    "schedule.error.notFound":
        "予約が見つかりませんでした。すでに実行されたか、取り消された可能性があります。",
    "schedule.error.credentialRequired":
        "予約投稿が無効です。設定で予約投稿を有効にしてください。",
    "schedule.error.running": "実行中のため操作できません。",
    "schedule.error.tooMany":
        "予約の件数が上限に達しています。先に不要な予約を取り消してください。",
    "schedule.error.server": "予約の処理に失敗しました。",
    "schedule.failure.CredentialMissing":
        "予約投稿が無効になっていたため、投稿できませんでした。設定で予約投稿を有効にしてください。",
    "schedule.failure.CredentialInvalid":
        "予約用の認可の情報を読み出せませんでした。設定で予約投稿を有効にし直してください。",
    "schedule.failure.CredentialExpired":
        "Bluesky での予約投稿の許可が無効になっていました。設定で予約投稿を有効にし直してください。",
    "schedule.failure.InvalidRecord": "投稿の内容が受け付けられませんでした。",
    "schedule.failure.ImageMissing": "添付した画像が見つかりませんでした。",
    "schedule.failure.RetryExceeded":
        "一時的な失敗が続き、投稿できませんでした。",
    "schedule.failure.unknown": "投稿できませんでした。",
} as const
