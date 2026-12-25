/**
 * 共通UI文言（日本語）。キーは `common.` 接頭辞で始める。
 * 値は `{name}` 形式のプレースホルダを持てる。複数形が必要な文言は `base_other` で定義する。
 */
export const common = {
    "common.beta": "beta",
    "common.cancel": "キャンセル",
    "common.close": "閉じる",
    "common.apply": "適用",
    "common.ok": "OK",
    "common.delete": "削除",
    "common.deleting": "削除中...",
    "common.edit": "編集",
    "common.save": "保存",
    "common.saving": "保存中...",
    "common.processing": "処理中...",
    "common.loading": "読み込み中...",
    "common.listLoadFailed": "一覧の取得に失敗しました。",
    "common.listRetry": "再読み込み",
    "common.listEmpty": "表示できる項目がありません。",
    "common.listEnd": "最初の投稿に到達しました",
    "common.listPaginationAria": "一覧のページ送り",
    "common.allItemsLoadedAria": "すべて読み込み済み",
    "common.loadingMoreAria": "続きを読み込み中",
    "common.pageStatus": "ページ {page}",
    "common.dropdown.searchPlaceholder": "入力して検索",
    "common.dropdown.searchPrompt": "入力して検索してください",
    "common.dropdown.empty": "該当する項目がありません",
    "common.postLanguage": "投稿言語",
    "common.pageSize": "表示件数",
    "common.paginationMode": "ページネーション方式",
    "common.paginationMode.infinite": "自動読み込み",
    "common.paginationMode.paged": "ページ送り",
    "common.error.boundary.title": "画面の表示中にエラーが起きました",
    "common.error.boundary.description":
        "次の内容を開発者に伝えてください。再読み込みすると元に戻ります。",
    "common.error.boundary.reload": "再読み込み",
    "common.itemCount_other": "{count}件",
} as const
