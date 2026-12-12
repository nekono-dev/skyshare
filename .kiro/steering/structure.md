# Project Structure

## Organization Philosophy

責務ごとに三層で分ける。`src/pages/` は入口（画面と API）だけを持ち、業務の判断は `src/lib/` に置く。`src/components/` は React と Astro の部品で、画面に依存しない。純粋な判断（状態遷移・検証・組み立て）は React に依存しない `.ts` に切り出す。

## Directory Roles

| 場所                                     | 役割                                                                                 |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `src/pages/`                             | 入口。`*.astro` は画面、`*.ts` は API（`APIRoute`）。判定と組み立ては `lib` に委ねる |
| `src/lib/<領域>/`                        | 業務の判断。画面と API の両方から使う（[structure/lib.md](structure/lib.md)）        |
| `src/components/<領域>/<Name>/`          | 部品。1 部品 1 フォルダ（[structure/components.md](structure/components.md)）        |
| `src/util/`・`src/styles/`・`src/types/` | 共通の関数・スタイル・型                                                             |
| `src/client/openapi/`                    | 生成物（`orval`）。手で編集しない                                                    |
| `tests/`                                 | テスト（配置は [quality/testing.md](quality/testing.md)）                            |
| `scripts/<目的>/`・`config/`・`hack/`    | 運用の道具、設定ファイル、運用者向け CLI                                             |
| `public/`                                | 静的ファイル                                                                         |

`src/pages/v2/` は利用者向け API で、ディレクトリは領域（Bluesky・予約・アンケートなど）で分ける。`[param]` は動的パス。

## Naming Conventions

- **Files**: コンポーネントは PascalCase のフォルダ。`lib`・`util` は camelCase（`oauthLogin.ts`）。`scripts/` は kebab-case（`render-wrangler.mjs`）で、単体テストは `tests/unit/scripts/` に camelCase で置く（`renderWrangler.test.ts`）。
- **Routes**: ディレクトリは小文字。複数語は `credential/authorization` のように区切る。
- **Functions**: 純粋関数は動詞で始める（`build...`・`resolve...`・`parse...`・`validate...`）。接頭辞の使い分けは決めていない。
- **Types**: PascalCase。API の型は `RequestBodyType` のように接尾辞で区別する（生成側の命名）。
- **Constants**: 上限値は `SCREAMING_SNAKE`（`MAX_THREAD_POST_COUNT`）。

## Import Organization

```typescript
import { errorResponseFromStatus } from "@/lib/api/response" // 領域をまたぐ（`@/` は `src/`）
import styles from "./index.module.css" // 同じ部品フォルダの内部
```

- 領域をまたぐ import はすべて `@/`。同じ部品フォルダ（同じ領域）の内部だけ相対 import を使い、`../` は 3 段未満にする。
- 拡張子は付けない（`.js` を付けない）。
- これらは `npm run test:imports` が検査する（[structure/checks.md](structure/checks.md)）。

## Code Organization Principles

- **依存の向き**: `pages` → `lib` → `util`（A → B は「A が B を import してよい」）。`lib` は `components` を import しない。`util` は `lib`・`components`・`pages` を import しない。`src/types/` は葉で、他の層と外部パッケージを import しない。
- **循環 import は作らない**: 型だけの import を含む。
- **`lib` は UI に依存しない**: `react` と `react-*` を import しない。判断は React に依存しない `.ts` に置く。
- **Workers の制約を守る**: Cron の経路と全リクエストのミドルウェアは重い依存を読み込まない（`tech.md`）。
- **状態の持ち場**: 永続化（D1・R2・Cookie・localStorage）は、領域の `store.ts` や設定モジュールだけが触る（例: `lib/schedule/store.ts`、`lib/settings/*`）。
- **ログ**: 識別子とエラーの分類だけを出す。トークン・鍵・本文は出さない。

## 共通（`src/util/`・`src/styles/`）

- `util/` は、`util/` の外の二つ以上の領域から使われる、領域に依存せず DOM も使わない汎用の関数だけを置く。利用元が一つになった関数は利用元の領域へ移し、`util/` へ戻さない。下位フォルダは置かない。
- 置き場の判断:
  1. 型は `src/types/`。
  2. 業務の判断は `lib/<領域>/`。例外: 利用元が一つの部品だけの純粋な判定は、その部品の内側に置く。
  3. ブラウザや DOM を操作する処理（`window`・`document`・`navigator`・`Image`・`Node`）は、それを使う部品の内側に置く（純粋な部分は `lib/` へ分ける。利用元が複数の部品領域にまたがるときは、それらが共通に import できる部品フォルダの内側）。
  4. 領域に依存せず DOM も使わない汎用の関数は `util/`。
- 例外: `util/waitForImageLoad.ts` は DOM の `Image` を使うが、利用元が二つの部品領域のため `util/` に残す。
- `styles/` は CSS Modules。`tokens.css` が値、`ui.module.css` と `*.ui.module.css` が共通のクラス。

## 型（`src/types/`）

- 複数の領域が参照する型の置き場。`lib` が `util` または `components` で定義された型を使うときは、その型を `src/types/` へ移し、双方がそこから import する。`lib` で定義され `components` だけが使う型は `lib` に残す。
- `src/types/` は葉である。`src/types/` の外（`lib`・`components`・`util`・`pages`）と外部パッケージ（DOM の型を含む）を import しない。外部の型が要る場合は、型の持ち主の層に残す。
- 文は型だけにする（`export type`・`export interface`・`import type` のみ）。値の宣言・`export default`・`export *`・値の import は置かない。
- Cloudflare の型と宣言は `lib/platform/` に置く（対象外）。
- 葉と型だけの規則（`typesLeaf`・`typesOnly`）は `npm run test:imports` が検査する。

## steering の読み分け

全文を毎回読まず、作業の種類で読む文書を選ぶ。直下の文書は一括で読み込まれ、サブフォルダの文書は必要なときだけ開く。`CLAUDE.md` は git の管理外なので、読み分けはここを正とする。

| 区分              | 文書                                                                                 | 読む場面                                   |
| ----------------- | ------------------------------------------------------------------------------------ | ------------------------------------------ |
| 常に読む（直下）  | `product.md`・`tech.md`・`structure.md`                                              | すべての作業                               |
| `src/` を触るとき | [structure/lib.md](structure/lib.md)（`src/lib/` の規約・領域の層）                  | `src/lib/` の追加・移動・依存の変更        |
|                   | [structure/components.md](structure/components.md)（`src/components/` の規約・領域） | `src/components/` の追加・移動             |
| 検査を触るとき    | [structure/checks.md](structure/checks.md)（依存規則の検査）                         | `scripts/architecture/` や許容リストの変更 |
| 書くとき          | [quality/testing.md](quality/testing.md)                                             | テストの追加・変更                         |
|                   | [quality/comments.md](quality/comments.md)                                           | コメント・ファイル先頭ヘッダの追加・変更   |

---

_Document patterns, not file trees._
_updated_at: 2026-12-07（要点だけに圧縮）_
