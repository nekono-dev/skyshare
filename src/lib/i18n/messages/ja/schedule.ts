/** 予約投稿の文言（日本語）。 */
export const schedule = {
    "schedule.submit": "予約",
    "schedule.submitAll": "すべて予約",
    "schedule.unavailableVideo": "動画を含む投稿は予約できません。",
    "schedule.unavailableDisabled":
        "予約投稿を使うには、Chronosky への接続が必要です。",
    "schedule.sending": "予約しています…",
    "schedule.cancelling": "予約を取り消しています…",
    "schedule.created": "予約しました。",
    "schedule.updated": "予約を更新しました。",
    "schedule.cancelled": "予約を取り消しました。",
    "schedule.loadingEdit": "予約を読み込んでいます…",
    "schedule.applied": "予約をフォームに読み込みました。",
    "schedule.picker.button": "予約日時を指定",
    "schedule.picker.title": "予約日時",
    "schedule.picker.runAt": "投稿する日時",
    "schedule.picker.set": "設定",
    "schedule.picker.clear": "解除",
    "schedule.picker.close": "閉じる",
    "schedule.picker.slots.pending": "待機中の予約",
    "schedule.picker.slots.monthly": "30日間の予約",
    "schedule.picker.slotsCount": "{used} / {max}件",
    "schedule.picker.slotsUnlimited": "{used}件（上限なし）",
    "schedule.picker.slotsFull.pending":
        "待機中の予約が上限に達しています。不要な予約を取り消すと予約できます。",
    "schedule.picker.slotsFull.monthly":
        "30日間に予約できる件数の上限に達しています。",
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
        "日時を指定して投稿できます。予約は、Bluesky の予約投稿サービス{link}に登録されます。{image}の予約投稿のみ対応しています。",
    "schedule.setting.help": "{link} に登録します。動画は不可。",
    "schedule.setting.mediaImageAlt": "画像",
    "schedule.setting.chronoskyName": "Chronosky",
    "schedule.setting.chronoskyAria":
        "Chronosky（Bluesky の予約投稿サービス、新しいタブで開く）",
    "schedule.setting.disabled":
        "予約投稿を無効にしました。登録済みの予約は Chronosky に残り、予定どおり投稿されます。",
    "schedule.connection.title": "Chronosky との接続",
    "schedule.connection.loading": "Chronosky との接続を確認しています…",
    "schedule.connection.ready":
        "予約の前に、{link}の設定で「スケジューラー認可」が「認可済み」になっていることを確認してください。",
    "schedule.connection.connected": "Chronosky に接続しています。",
    "schedule.scheduler.validUntil": "予約の認可の期限: {date}",
    "schedule.scheduler.unauthorized":
        "Chronosky の「スケジューラー認可」がないため、このままでは予約日時に投稿されません。予約日時までに、{link}と投稿されます。",
    "schedule.scheduler.expiresEarly":
        "Chronosky の「スケジューラー認可」が {date} に切れるため、この日時には投稿されません。{link}と期限が延びます。",
    "schedule.scheduler.link": "Chronosky で認可する",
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
    "schedule.credential.startFailed":
        "Bluesky の許可の画面を開けませんでした。時間をおいて、もう一度お試しください。",
    "schedule.authResult.title": "Chronosky を使う権限の許可",
    "schedule.authResult.close": "閉じる",
    "schedule.authResult.Denied":
        "Bluesky で許可されなかったため、Chronosky で予約できません。",
    "schedule.authResult.AccountMismatch":
        "ログイン中とは別のアカウントで許可されました。同じアカウントで許可してください。",
    "schedule.authResult.failed":
        "許可を完了できませんでした。時間をおいて、もう一度お試しください。",
    "schedule.list.empty": "予約はありません。",
    "schedule.list.pendingTitle": "待機中",
    "schedule.list.runningTitle": "投稿中",
    "schedule.list.failedTitle": "投稿できなかった予約が{count}件あります",
    "schedule.list.failedLink": "Chronoskyで確認する",
    "schedule.list.postCount": "{count}件の投稿",
    "schedule.list.edit": "この予約を編集する",
    "schedule.list.deleteHistory": "履歴を削除",
    "schedule.list.restore": "書き戻す",
    "schedule.list.restoreAria": "フォームに書き戻す",
    "schedule.list.openSettings": "設定を開く",
    "schedule.list.reload": "再読み込み",
    "schedule.list.loadFailed": "予約の一覧を取得できませんでした。",
    "schedule.list.deleteTitle": "履歴の削除",
    "schedule.list.deleteMessage":
        "この予約の履歴を削除します。よろしいですか。",
    "schedule.list.deleteConfirm": "削除する",
    "schedule.error.invalid": "予約の内容が正しくありません。",
    "schedule.error.notFound":
        "予約が見つかりませんでした。すでに投稿されたか、取り消された可能性があります。",
    "schedule.error.running": "実行中のため操作できません。",
    "schedule.error.tooMany":
        "予約の件数が上限に達しています。先に不要な予約を取り消してください。",
    "schedule.error.server": "予約の処理に失敗しました。",
    "schedule.failure.CredentialMissing":
        "予約用の許可がなくなっていたため、投稿できませんでした。フォームに書き戻して、もう一度予約してください。",
    "schedule.failure.CredentialInvalid":
        "予約用の許可の情報を読み出せませんでした。フォームに書き戻して、もう一度予約してください。",
    "schedule.failure.CredentialExpired":
        "予約用の許可が無効になっていました。フォームに書き戻して、もう一度予約してください。",
    "schedule.failure.InvalidRecord": "投稿の内容が受け付けられませんでした。",
    "schedule.failure.ImageMissing": "添付した画像が見つかりませんでした。",
    "schedule.failure.RetryExceeded":
        "一時的な失敗が続き、投稿できませんでした。",
    "schedule.failure.unknown": "投稿できませんでした。",
    "schedule.threadTooLong": "予約できるスレッドは{max}件までです。",
    "schedule.sharedGate":
        "予約では、先頭の投稿の設定がスレッド全体に使われます。",
    "schedule.list.legacy": "旧方式",
    "schedule.list.legacyNote":
        "Skyshare が予定どおり投稿します。編集はできません。",
    "schedule.list.cancel": "予約を取り消す",
    "schedule.list.cancelTitle": "予約の取り消し",
    "schedule.list.cancelMessage":
        "この予約を取り消し、内容を削除します。よろしいですか。",
    "schedule.error.permissionRequired":
        "Chronosky を使う権限がありません。設定画面で許可してください。",
    "schedule.error.signupRequired":
        "Chronosky に登録していません。設定画面の案内から登録してください。",
    "schedule.error.unavailable":
        "Chronosky に接続できませんでした。時間をおいて、もう一度お試しください。",
    "schedule.error.slotTaken":
        "ほかの予約との間隔が短すぎます。日時を変えてください（無料プランは10分以上あける必要があります）。",
    "schedule.error.tooSoon":
        "予約の日時が近すぎます。5分より先の日時を指定してください。",
    "schedule.error.tooLate":
        "予約の日時が、Chronosky のプランで指定できる範囲を超えています。",
    "schedule.error.monthlyLimit":
        "Chronosky で30日間に予約できる件数の上限に達しています。",
    "schedule.error.threadTooLong":
        "スレッドの件数が、Chronosky のプランで予約できる上限を超えています。",
    "schedule.error.imagesTooLarge":
        "画像の枚数か容量が、予約できる上限（1件の予約で35枚・合計10MB）を超えています。",
    "schedule.error.unsupported":
        "Skyshare で編集できない内容（動画・引用など）を含む予約です。Chronosky の画面で編集してください。",
    "schedule.error.notRecreated":
        "元の予約は取り消されましたが、新しい内容で予約できませんでした。入力は残っています。もう一度「予約」を押してください。",
    "schedule.error.imageMissing": "予約の画像を取得できませんでした。",
} as const
