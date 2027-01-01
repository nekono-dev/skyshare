# entry

skyshare entry（下書き・保存済みページ）の一覧表示・編集・削除まわりの部品。

```mermaid
graph TD
  EntryList --> EntryCard
  EntryCard --> EntryEditForm
  EntryCard --> EntryDeletePanel
  EntryDeletePanel --> DeletePostListItem
  EntryDetailView --> EntryPostedAt
  EntryDetailView --> EntryPosts
  EntryPosts --> EntryMedia
  EntryPosts --> PostBody["timeline/PostBody"]
  EntryMedia --> ImageLightbox["image/ImageLightbox"]
```

- `EntryList` の子が `EntryCard`、`EntryCard` の子が `EntryEditForm`。`EntryCard` の本文は `PostRichText`（`timeline/`）で表示する。
- `EntryDeletePanel` は `EntryCard`（この領域）と `PostCard`（`timeline/`）の両方から使われるため、子にせず領域の直下に置く。
- `DraftListPanel` と `QuitPanel` は下書きの一覧と保存の確認で、投稿フォームの部品なので `composer/ThreadComposer/` の子に置いた。
- `EntryDetailView` は Entry 詳細ページ全体を描く Astro コンポーネント。投稿の並びは `EntryPosts` が描き、お試しの投稿のページ（`guest/GuestEntryPreview`）も同じ部品を使う。
