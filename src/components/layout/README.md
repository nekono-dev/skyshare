# layout

サイドバー・フッターナビ・ページmetaなど、ページ全体のレイアウトを構成する部品。他カテゴリへの依存はない。

```mermaid
graph TD
  FooterNav --> nav["nav/ (補助)"]
  Sidebar --> nav
```

- `nav/` は `FooterNav`・`Sidebar` 共通のナビゲーション項目定義(`navItems`)・アイコン(`NavIcon`)・アクティブ状態同期ロジック(`syncActiveState`・`syncAccountAvatar`)をまとめた補助ディレクトリ(単体のコンポーネントではない)。
- `Metadatas` は `FooterNav`・`Sidebar` のどちらにも依存関係を持たず、`src/components/layout/Baselayout/index.astro` から単独で利用される、`<head>` 用メタタグ出力コンポーネント(図には含めていない)。
- `StatusBarTint` は `Baselayout` が全ページに置く、画面上端の見えない帯。iOS 26 以降の Safari がステータスバーの色に使い、ダイアログを閉じたあとに背景の灰色が残るのを防ぐ。
