# Structure: components（部品）

## 部品（`src/components/<領域>/<Name>/`）

1 部品 1 フォルダ。`index.tsx`（または `index.astro`）を置き、スタイルを持つ部品だけ `index.module.css` を置く。フォルダ名とコンポーネント名は PascalCase。

- 領域は機能の単位で分ける。画面全体で共有する部品は `common`（UI 部品）と `layout`（骨格）。`src/layout/` を置かない（骨格は `components/layout/` の一箇所だけに置く）。
- `common/` には汎用の部品だけを置く（呼び出し側の文言と状態を受け取り、業務を持たない）。一つの業務に固有の部品は、`common/` に置かず、その業務の親の子にする。
- `common/` の部品は役割の分類フォルダ（`dialog/`・`select/`・`input/`・`list/`・`media/`・`section/`）に分け、分類フォルダには部品フォルダだけを置く。根には、複数の分類から使われる基盤（`Loading`・`InlineIcon`）だけを置く。
- 翻訳の入口（`useTranslation.ts`・`renderSlots.tsx`）は `i18n`。判断は `lib/i18n` に残し、React の入口だけを `components/i18n` に置く。
- 部品フォルダの外に置いてよい `.ts`・`.tsx`・`.astro` は、翻訳の入口と、`layout/nav/` の共有の処理（`navItems.ts`・`sync*.ts`。Sidebar と FooterNav が共有するため）だけ（`tests/unit/scripts/componentLayout.test.ts` が検査する）。
- 部品の判断は同じフォルダの `camelCase.ts`、フックは `useX.ts`。多いときは直下に子フォルダ `rules/`（判断）と `hooks/`（フック）を作ってよい。直下には配線（`index.tsx` と `index.module.css`）と子フォルダだけを置く。子フォルダ名は小文字にする（部品の子フォルダは PascalCase のまま）。
- `rules/` は部品を import しない。部品が使う型は `rules/` に置き、部品がそれを参照する。判断は純粋な関数に限る（例外: `common/dialog/Overlay/rules/scrollLock.ts` は `body` のスクロールロックで DOM を使う）。ブラウザの関数（`window.open`・`navigator.share`）を使う判断は、それを引数で受け取る。
- **利用元の内側に置く**: 部品 P の利用元（P を import しているファイル）がすべて部品 H の中にあるとき、P は H の子フォルダ（`H/P/`）に置く（子の子も同じ）。利用元が一つでも H の外（`pages/`・他の領域）にあるときは、領域の直下に置く。`common/`・`layout/` の部品には当てはめない。部品の内側にあるブラウザ側の `.ts` で利用元が一つの部品に限らないものは、`structure.md` の「共通」の規則 3 を優先する。

### `src/components/` の領域

部品の領域（`components/<領域>` の形で書く）:

- `components/account`・`components/common`・`components/composer`・`components/entry`・`components/feedback`・`components/help`・`components/i18n`・`components/image`・`components/layout`・`components/privacy`・`components/schedule`・`components/settings`・`components/share`・`components/survey`・`components/timeline`

領域を追加・削除したときは、この一覧を更新する（`tests/unit/scripts/steeringRegions.test.ts` が実装との差を報告する）。

## 小さい部品領域の判断

小さい部品領域（`share`・`feedback`・`privacy`・`help`）を統合するか残すかの判断。配置だけが対象で、部品の内部は変えない。

### 統合の条件

部品 P を親 H の子フォルダへ統合するのは、P のすべての利用元が H の部品フォルダの内側にあるときだけ。利用元が二つ以上の親にまたがる、または `src/pages/` のファイルを含むときは、領域の直下に残す。

### 判断の表

| 領域       | 部品                                   | 利用元                                                         | 判断       | 理由                                         |
| ---------- | -------------------------------------- | -------------------------------------------------------------- | ---------- | -------------------------------------------- |
| `share`    | `IntentShareDialog`                    | `composer/ThreadComposer`（3 件）・`timeline/Timeline`（3 件） | 残す       | 利用元が二つの親にまたがる                   |
| `feedback` | `FeedbackForm`                         | `pages/feedback.astro`                                         | 残す       | 利用元が `pages/` のみ。統合先の親がない     |
| `privacy`  | `PolicyCards`                          | `pages/privacy.astro`                                          | 残す       | 同上                                         |
| `help`     | `Help`（`HelpItem` は内側）            | `pages/help.astro`・`Help/HelpItem`                            | 残す       | 利用元に `pages/` を含む                     |
| `i18n`     | `useTranslation.ts`・`renderSlots.tsx` | 多数                                                           | 移動しない | 翻訳の入口（多数の部品が使う入口であること） |

四つは特定の業務に固有の内容を持つため `common/` へ移さない。`pages/` は薄い入口だけを持つ規約のため、`pages/` へも移さない。利用元が増減したときは条件を当てはめ直し、部品を移動するときは import とテストのパスを同じ変更で更新する。

---

_updated_at: 2026-12-07（要点だけに圧縮）_
