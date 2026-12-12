# Testing Standards

テストは `tests/` に置く。旧テストは根拠にしない。

## Philosophy

- 関数ごとでなく**振る舞い（受入基準）**を検証する。実装の内部（非公開の関数の呼び出し順など）に依存させない。
- 外部の実サービスに依存させず、毎回同じ結果にする。
- 網羅は目標にしない。P0 の振る舞いを確実に押さえることを優先する。

## Layers（検証層）

| 層        | 対象                                          | 実行環境と設定ファイル                                                            | 検証すること                                                            |
| --------- | --------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| unit      | `src/lib/` の純粋な規則、zod スキーマ         | Node。`config/test/vitest.unit.config.ts`                                         | 規則の分岐、境界値、失敗の種類                                          |
| route     | `src/pages/**/*.ts` の API、D1・R2 を使う処理 | workerd。`config/test/vitest.route.config.ts`                                     | 認証、状態コード、Cookie、応答の形、D1・R2 への副作用                   |
| component | 対話のある React 部品                         | Node ＋ happy-dom（ファイル先頭で指定）。`config/test/vitest.component.config.ts` | 操作に対する表示状態、キー操作                                          |
| render    | `.astro` のサーバー描画                       | Astro の container。`config/test/vitest.astro.config.ts`                          | 描画の出力（属性、条件による出力の有無）                                |
| e2e       | 利用者の流れ・移動した部品の操作              | Playwright（`tests/e2e/flows`）。`npm run test:e2e`                               | 画面 → API → 保存の結線。Bluesky は偽のサーバーに置き換える             |
| live      | 実際の Bluesky（PDS）                         | 開発者が任意にローカルで実行（`npm run test:live`）                               | 外部との契約の実証（読み取り専用）。CI・pre-push・test:all には含めない |

- route 層は、実行環境の差を検出するため Node の代用でなく workerd で実行する。workerd の環境はカスタムの環境と併用できないため、route 層の設定は独立させる。外部通信は miniflare の `outboundService` で偽の Bluesky へ向け、実ネットワークへは出ない。
- unit 層と component 層など、層ごとに別の設定ファイルで実行する。

## 設定の源（テストでの扱い）

- 非秘密の設定の源は、`config/<名前>.json` から生成する `wrangler.jsonc` の `vars` だけ（`tech.md`）。開発・ビルド・実行時が同じ値を使い、`.env` は使わない。秘密（`SCHEDULE_ENC_KEY`・`OAUTH_CLIENT_KEY`・`SURVEY_HASH_KEY`）は `.dev.vars`（ローカル）と Worker のシークレット（本番）に置く。
- E2E は、接続先だけ偽の Bluesky の URL にした `config/e2e.json` を実行のたびに作り直して `astro dev` を起動する。終了後は開発の設定から生成し直す。偽の値は開発とテストだけで使い、`config/production.json` に入れない。

## Priority と Coverage

- **P0**（必ず契約テストを置く）: セッション（Cookie・トークン更新・書き戻し）、予約の実行（冪等性・失敗の分類・後片付け・暗号化）、アンケートの匿名性（鍵付きハッシュ・結果と目録の記録を確認した後に回答を削除）、投稿の原子的な作成、Entry 削除の範囲、フィードバック送信（本文の無害化・間隔制限）、旧投稿削除の OAuth 拒否、表示言語の判定、共有の文字数と URL の規則。
- **P1**: 投稿フォームの状態遷移、タイムラインのスレッド化、設定の保存。**P2**: 静的ページの描画。
- 優先度のない振る舞いは、テストを書く前に機能の spec で優先度を定める。対象外: `scripts/`、外部サービスの内部。`hack/` の CLI のテストは `tests/unit/hack/survey-cli/` に置き、閾値は設けない。
- 被覆率の閾値は P0 のモジュールだけに、ファイルごとの分岐 80% で置く（対象は各層の Vitest 設定に glob でなくパスで書く。下回ると層の実行が失敗する）。`src/` 全体の率と P1・P2 の下限は置かない。計測は istanbul（workerd では v8 が使えない）。
- P0 モジュールの失敗の発生点（`throw`、失敗の戻り値、エラー応答）は、すべて失敗の種類を検証するテストを持つ。発生点の一覧は文書に持たない。

## Mutation（変異テスト、報告のみ）

P0 の unit 層のファイルに `config/test/stryker.config.mjs` で行う（`npm run test:mutation`）。下限を置かず、ゲートに入れず、生き残った変異体を報告するだけにする。等価な変異体は人が注釈する。

## Requirements for tests

- 外部の接続、実時間、乱数に依存させない。時刻は fake timers で固定する（`vi.useFakeTimers({ toFake: ["Date"] })`）。乱数は固定の値を注入する。
- 秘密情報を置かない。鍵・DID・ハンドルは `tests/fixtures/` の架空の値を使う。
- テストは互いに独立させる。D1 は各テストファイルの前にマイグレーションを適用し、空の状態から始める。
- テストの題名は英語。題名に受入基準の識別子（要件番号・AC/FR/NFR のタグ）を含めない。

## Layout（`tests/`）

`unit/`・`component/`・`route/` は `src/` の対応するパスに置く（例: `tests/unit/lib/share/counterReserve.test.ts`）。ほかに `render/`（`.astro`）、`e2e/flows/`（利用者の流れ）、`support/`（偽の Bluesky と route 層の外部通信）、`fixtures/`（固定の識別子と設定）、`live/`（実際の Bluesky への契約テスト）。

## 移動・分割の規則

- `src/lib/` の純粋な規則（unit 層の対象）の所在を、移動・分割・改名で変えるときは、同じコミットで規則の単体テストを置く（同じ規則を覆うテストが既にあればそれを使う）。振る舞いを変えない移動でも、分岐と境界値を固定し、移動の前後で同じ入力に同じ結果が出ることを確かめる。
- 既存の規則のテスト不足は、必要になった変更の中で、その規則に限って足す。
- `components/` の判断は、component 層で操作の結果を確かめる。

## Gates

- **CI（PR）**: E2E（`e2e.yaml`、`npm run test:e2e`）だけを必須にする（GitHub の main のルールセットで設定）。live は実行しない。
- **push の前（ローカル）**: `npm run test:all`。`.githooks/pre-push` が失敗時に push を止める。`prepare` と `session-start.sh` が `core.hooksPath` を `.githooks` に設定し、人間とエージェントは同じ hook を使う。
- **`test:all` の順序**: codegen → 型検査 → lexicon → imports（依存規則）→ migrations → mermaid → unit → component → route → render → e2e。いずれかの失敗で全体を失敗にする。
- リポジトリ全体の整形は pre-commit が行う。`build:prepare` と E2E の起動は整形しない。
- route 層の互換日付は同梱の workerd が対応する最新で、本番（`config/wrangler.template.jsonc`）との差は、設定の読み込み時に警告として出す（`config/test/vitest.route.config.ts`）。

---

_Testing policy is project-wide. Each spec's design `Testing Strategy` chooses layers within this policy._
_updated_at: 2026-12-07（要点だけに圧縮）_
