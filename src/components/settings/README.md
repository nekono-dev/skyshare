# settings

設定項目一覧の部品。`src/pages/settings.astro` から `Settings` が使われる。

```mermaid
graph TD
  Settings --> SettingList
  SettingList --> commonExt
  Settings --> commonExt

  commonExt["common (外部)"]

  classDef external stroke-dasharray: 4 3,fill:transparent;
  class commonExt external;
```

- `Settings` は設定の 4 グループを組み立てる。クリエイターモードのグループの中の予約投稿のスイッチは `schedule/ScheduleSetting` を使う。
- `CompactSetting` は投稿フォームの欄に置く 1 行の設定。説明は ⓘ を押したときだけ出す。クリエイターモードの欄と `schedule/ScheduleSetting`（`compact`）が使う。
- `SettingList` は設定の一覧を描く。`common` の `ComponentList`・`CountedTextInput`・`ToggleSwitch` を使う。
