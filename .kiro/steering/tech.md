# Technology Stack

## Architecture

Astro（SSR）を Cloudflare Workers で動かす。画面は Astro のページと React の島（`client:load`）で作り、利用者向けの API は `src/pages/v2/` の Astro エンドポイント（`APIRoute`）として実装する。Workers の定期実行（`scheduled`）は `src/worker.ts` で受け、予約投稿とアンケートの日次集計を行う。日次処理は結果と目録の記録を確認した後に回答を削除する。

- 永続化: D1（`migrations/`）と R2（用途ごとにバケットを分ける。下の「R2 バケットの使い方」）。外部: Bluesky、OGP 抽出サービス、旧バックエンド（pageDB）、GitHub API（Issue 作成）。フィードバックの送信間隔は Workers の Rate Limiter（アカウントの DID がキー）で制限する。
- 設定と秘密: 非秘密の値は `config/<名前>.json`（`develop`・`production`・`e2e`。雛形は `*.example.json`）に置き、`scripts/config/render-wrangler.mjs` が `config/wrangler.template.jsonc` から `wrangler.jsonc` を生成する（生成物と `config/*.json` は gitignore 対象。手で編集しない）。秘密は `.dev.vars` と Worker のシークレットに置く（`scripts/secrets/`）。wrangler を呼ぶ道具（`sync:github`・`ensure-worker-secrets`・`test:live`、`deploy`・`prev`・`dev:build`）は、`scripts/lib/dev-vars.mjs` が `.dev.vars` の Cloudflare 認証情報を、環境変数が未設定の名前だけ補う（シェルの環境変数が先。npm スクリプトからは `scripts/dev/with-dev-vars.mjs` 経由）。`npm run survey` は独自の決まりがあるため対象外。
- 配備: GitHub Actions（`.github/workflows/`）がビルドと `wrangler deploy` を行い、必須の値が欠けると止める。CI 用の設定は `scripts/config/render-deploy-config.mjs` が環境変数から作る。develop の Worker・D1・R2 は名前の末尾に `-develop` を付ける（手順は `docs/DEVELOP.md`）。
- アンケート: 日次処理が集計を R2 に書き、ビルド時に `src/pages/surveys/[...slug].astro` が結果を静的ページにする（ログインページのリンクとの照合は `scripts/build/check-survey-results-links.mjs`）。`SURVEY_CONFIG` はビルドの前に `npm run survey:render`（`build:prepare` と `build:v2` が呼ぶ）で配信用の静的な設定ファイルにする（未設定ならアンケート機能が無いビルドになる）。運用者は（手順は `docs/survey-operation.md`）`npm run survey`（`hack/survey-cli/`）で、環境ごとの設定（GitHub Environments の変数 `SURVEY_CONFIG`）を操作する。環境は `--env` で必ず指定する。Claude からは `survey-run` の skill 経由で使い、`npm run survey:*` は許可済み。
- 生成物: `scripts/build/build-openapi-document.ts` が OpenAPI を作り、`orval` が `src/client/openapi/` を作る（手で編集しない）。
- 旧フロントエンド: `_legacy/frontend` は独立してビルドし（`build:legacy`）、成果物を `dist/client/legacy` に同梱する。v2 のコードからは import しない。
- アクセス解析（任意）: `PUBLIC_GA_MEASUREMENT_ID` を設定したときだけタグを出す。

## Core Technologies

- TypeScript（`astro/tsconfigs/strict`、`@/*` → `src/*`）。`noImplicitAny` は無効。
- Astro 7、React 19、Cloudflare Workers（`nodejs_compat`）。
- API の入出力は `src/lib/api/schema/` の zod で検証し、型はスキーマから得る。
- `@atproto/api` は予約の実行（Cron）からは読み込まない（下の「Workers 固有の制約」）。

## Development Standards

- Prettier（`.prettierrc`: `.ts` と `.astro` は tabWidth 4、ほかは 2。セミコロンなし、`arrowParens: avoid`）。
- コメントは `quality/comments.md` に従う。
- Node.js と npm。`prepare` で `.githooks` を `core.hooksPath` に設定する。ローカル確認は Wrangler（D1・R2・Cron・Rate Limiter）。
- 主なコマンド: `npm run codegen`（OpenAPI → クライアント）、`npm run dev`（HTTPS の開発サーバー）、`npm run build`（運用者の値が欠けていれば止まる）。テストは [quality/testing.md](quality/testing.md)。

### Workers 固有の制約

- Cron の経路と、全リクエストで読み込むミドルウェアには `@atproto/*` を静的に import しない。WebCrypto と fetch だけで実装する（`src/lib/schedule/executor.ts`、`src/lib/session/bskySessionRefresh.ts`）。
- `src/lib/api/schema/**` は生成ツールから相対 import されるため、`@/` エイリアスに依存する大きなモジュールを読ませない。共有する定数は依存のない小さなファイルに置く（`src/lib/atproto/threadLimit.ts`）。
- トークン・鍵・認可コード・応答の本文はログに出さない。セッション関連の応答は `cache-control: no-store`。

## Key Technical Decisions

- **Workers への載せ方**: 画面と API は Astro のアダプタに任せ、`scheduled` だけ自前のエントリで受ける（`src/worker.ts`）。
- **セッションの保持**: トークンは HttpOnly の Cookie にだけ置き、JSON やクライアントのストレージに出さない（`src/lib/session/cookies/`）。複数アカウントは `atp_account_0`〜`_3` のプールで持つ。
- **D1 のマイグレーション**: `release/**` 以外のブランチ（develop・main・dev/*）では、`migrations/` は `0001_initial.sql` だけにする。構造を変えるときは `0001` を直接編集し、develop の D1 を作り直す（作り直しは利用者の作業）。`0002` 以降を積んでよいのは `release/**` だけで、develop・main へは持ち込まない。`scripts/git/check-migrations.mjs`（`npm run test:migrations`）と、Claude のフック `scripts/agent/migration-gate.mjs`（`0002` 以降の作成・書き込みを拒否）が守る。フックは迂回しない（パスをシェル変数で組み立てるなど）。
- **予約の認可**: 予約用の更新トークンと DPoP の鍵は AES-GCM で暗号化して D1 に置き、DID を追加認証データにする（`src/lib/schedule/credentialCrypto.ts`）。
- **アンケートの匿名性**: 回答者は `HMAC-SHA256(鍵, surveyId + did)` の値だけで表し、回答の行には識別子を持たせない（`src/lib/survey/respondentHash.ts`）。

## R2 バケットの使い方

R2（Cloudflare のオブジェクトストレージ）を使うときの、プロジェクト全体の規則。

- **用途ごとにバケットを分ける。** バインディングはバケット全体への権限で、接頭辞（ディレクトリ）での分離は約束事にすぎないため、機微さ・寿命・公開範囲が違うものを同じバケットに入れない。
- **名前は `skyshare-<用途>`。** `<用途>` は英小文字と数字で 2 語まで（ハイフンは 1 つまで）。例: `skyshare-schedule-images`・`skyshare-survey-results`。
- **環境の区別は末尾の `-develop`。** テンプレートには本番の名前を書き、develop は `render-wrangler.mjs` が `-develop` を付ける。プレビュー（`dev/*`）は develop のバケットを使う（D1 と同じ）。
- **接頭辞は、1 つの用途の中の整理に使う。** 同じ機微さ・寿命・公開範囲の小さなデータをまとめる例外は、spec の設計で理由を書いて認める。
- **バインディング名は、用途を表す大文字の名前にする。** 例: `SCHEDULE_IMAGES`・`SURVEY_RESULTS`。
- **実際のバケットを読む `remote: true` は、バインディングごとに、認証情報（`CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID`）があるときだけ `render-wrangler` が付ける。** 無いときは接続せず、その機能が無い前提で動く。
- アカウントにある `skyshare` は用途が不明のため触らない。

## 作業の方針

- spec は機能の開発に紐づくものだけに使う。文書・コメント・ディレクトリ構造の見直しのような機能に直結しない改修は、spec にせずその場で直す。spec の規則として強制するのは「spec に書いたものが存在する」こと（spec → 実装）だけで、「すべてのコードが spec に現れる」こと（実装 → spec）は求めない。
- v2 は未公開のため、差分の小ささや後方互換の包みより、名前と設計の一貫性を優先する。ただし外部へ公開している API の関数・型の署名は、他者が使うため壊さない（呼び出し側に影響する変更は確認する）。
- 決定は `.kiro/`（spec の brief・steering）に記録する。`docs/` は人間向けの文章（`DEVELOP.md` など）だけに使い、AI 向けの規則や `.kiro/` へのリンクは置かない。AI の作業記録（自動メモリ）は使わず、すべてリポジトリに置く。
- 作業は `dev/*`、取り込み先は `develop`、本番は `release/**`（規則は `docs/DEVELOP.md` の 5 章）。ブランチの作成と取り込みは `.branch-manage-workflow/`（`node .branch-manage-workflow/bmw.mjs start|finish`、設定は `config.json`）で行い、作業ブランチの worktree は `.worktree/` 配下に作られる。develop に取り込む圧縮コミットの題は 1 行にする（本文なし）。
- 整形は pre-commit フックがリポジトリ全体に行う（`build:prepare` は整形しない）。
- spec のレビューのゲート（独立サブエージェント・機械検査・spec 間の整合）は省略しない。詳細設計へのこだわりは、要件とアーキテクチャに齟齬がなければ求めない。

---

_Document standards and patterns, not every dependency._
_updated_at: 2026-12-12（dev-vars 補完・branch-manage-workflow・survey-operation・survey:render・旧フロントの同梱を反映）_
