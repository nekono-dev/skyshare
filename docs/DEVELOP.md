# 開発者ガイド

この文書は、開発者と運用者が行う**手順**だけを書く。

Skyshare v2 は Cloudflare Workers 上で動く。v1 の機能を使う場合だけ、v1 のバックエンドと設定値が要る。

## 1. 準備

前提: Node.js 22.16.0（CI と同じ版）、`git`、`gh`（GitHub の操作に使う）。

1. Git の準備（atproto は submodule。`lexicons/com/atproto/repo/strongRef.json` がその中へのシンボリックリンク）

   ```sh
   git submodule update --init --depth 1 atproto
   ```

2. 依存の導入（`npm ci` は CI と同じ。`prepare` が `scripts/git/setup-git-hooks.mjs` を実行し、`core.hooksPath` を `.githooks` にする）

   ```sh
   npm ci
   npm run codegen # src/client/（生成物。Git 管理外）
   ```

3. ローカルの設定（`config/develop.json` と `.dev.vars` を用意し、`wrangler.jsonc` を生成する）

   ```sh
   npm run setup:local
   ```

   運営者の値を変えたら `config/develop.json` を編集して、もう一度 `npm run setup:local` を実行する。完了の確かめ方: `wrangler.jsonc` が生成され、`.dev.vars` に `SCHEDULE_ENC_KEY`・`OAUTH_CLIENT_KEY`・`SURVEY_HASH_KEY` の行がある（値は表示しない）。

   `config/develop.json` の形（`vars` は Worker と画面に入る公開の値。`siteHost` は配備のときだけ使う）:

   ```json
   {
     "vars": {
       "PUBLIC_NODE_ENV": "develop",
       "PUBLIC_LEGACY_BACKEND_ENDPOINT": "旧版の投稿ページ（/posts/）を表示する場合、_legacy版backendのエンドポイント",
       "PUBLIC_OGP_EXTRACTOR_API": "OGP ExtractorのURL（APIのパスに/v1/extractを含めない）",
       "PUBLIC_DEFAULT_ATP_SERVICE": "https://api.bsky.app",
       "PUBLIC_PLC_DIRECTORY_BASE_URL": "https://plc.directory",
       "PUBLIC_OPERATOR_NAME": "運営者の名前",
       "PUBLIC_OPERATOR_EMAIL": "運営者のメールアドレス",
       "PUBLIC_PRIVACY_REVISED_AT": "2000-01-01"
     }
   }
   ```

4. エージェントの導入（Claude Code・Codex）
   - Codex は、プロジェクトの信頼とフックの承認（対話画面で許可）が要る。

### 1.1 作業ブランチの worktree と新しい clone

作業ブランチは branch-manage-workflow（`node .branch-manage-workflow/bmw.mjs start <名前>`）で作り、`.worktree/dev-<名前>` の作業場所で進める。使い方・ブランチの種類・取り込みの流れは [branch-rule_ja.md](./branch-rule_ja.md)（English: [branch-rule.md](./branch-rule.md)）にある。

Git 管理外のファイル（`node_modules`・`src/client/`・`wrangler.jsonc`・`.dev.vars`）は含まれない。上の 1〜3 を行う。`wrangler.jsonc` は作業元からコピーせず、`npm run setup:local` で作る。

配備の設定は CI が `scripts/config/render-deploy-config.mjs` で生成する（5.2）。手元の開発・テストでは使わない。

## 2. 日常の開発

### 2.1 起動・ビルド

| コマンド            | 内容                                                                                 |
| ------------------- | ------------------------------------------------------------------------------------ |
| `npm run dev`       | 生成と設定を整えてから Astro の開発サーバーを起動する（`https://localhost:4321`）    |
| `npm run dev:build` | 本番と同じビルドを行い、`wrangler dev` で Worker として動かす（Cron は動かない）     |
| `npm run build`     | 本番向けのビルド（`dist/`）。運営者情報が未設定ならここで失敗する                    |
| `npm run prev`      | ビルドしてから `wrangler preview` で作業ブランチ用の Preview を出す                  |
| `npm run deploy`    | 手元から配備する。通常の配備は CI が行うため、運用者の明示的な依頼があるときだけ使う |

`npm run dev` と `npm run build` は、先頭で `build:prepare`（`codegen`・`survey:render`）を実行する。整形（`npm run format`。`prettier --write .`）は、ここでは行わず、コミットの前に行う（2.3）。

### 2.2 テストと型検査

| コマンド                 | 内容                                                               |
| ------------------------ | ------------------------------------------------------------------ |
| `npm run test:type`      | 型検査（`tsc --noEmit`）                                           |
| `npm run test:unit`      | 単体テスト（`tests/unit/`。`scripts/` のスクリプトのテストを含む） |
| `npm run test:component` | 部品のテスト（`tests/component/`）                                 |
| `npm run test:route`     | API のルートのテスト（`tests/route/`）                             |
| `npm run test:render`    | 画面の描画のテスト（`tests/render/`）                              |
| `npm run test:lexicon`   | 独自 lexicon の検査（`goat` が必要。`lexicons/README.md` を参照）  |
| `npm run test:e2e`       | E2E（後述の「E2E」）                                               |
| `npm run test:all`       | 上のすべて（`npm test` と同じ。push 前の hook と CI が使う）       |
| `npm run test:mutation`  | 変異テスト（Stryker）                                              |
| `npm run test:watch`     | Vitest の監視モード                                                |

完了の確かめ方: `npm run test:all` が終了コード 0 で終わること。

### 2.3 コミット前の整形と push 前の検査

`.githooks/pre-commit` は、コミットの前にリポジトリ全体を prettier で整形し、ステージ済みのファイルを整形後の内容でステージし直す。ステージしていないファイルの整形結果は作業ツリーに残る。一部だけをステージしたファイル（`git add -p`）は、全体がステージされる。

あわせて、ステージ済みの Markdown に書かれた mermaid の図を構文として解析し（`scripts/git/check-mermaid.mjs`）、直せないものがあればコミットを止める。ラベルに `()`・`/`・`**` などの記号があって失敗するものは、記号を含むラベルを二重引用符で囲んで自動で直し、直した結果が通るときだけ書き戻す。手元で全体を調べるのは `npm run test:mermaid`、直すのは `npm run fix:mermaid`（CI の `e2e` と `test:all` も同じ検査をする）。

`.githooks/pre-push` は `npm run test:all`（全層のテスト。E2E を含む）だけを実行する。GitHub の Variables・Secrets への登録は push では行わない（登録は手動。「5.0 デプロイ前の準備」）。

## 3. 設定と生成物

### 3.1 どこに何があるか

| 場所                        | 内容                                                                           | 管理                                               |
| --------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------- |
| `config/<名前>.json`        | 公開してよい設定（運営者の名前・接続先・日付）。`develop`・`e2e`・`production` | Git 管理外（例 `config/*.example.json` を追跡）    |
| `.dev.vars`                 | 秘密情報だけ。ローカルの鍵と、GitHub へ登録する値                              | Git 管理外（`config/.dev.vars.template` から作る） |
| `wrangler.jsonc`            | Worker の設定                                                                  | 生成物。`npm run setup:local` 等が上書きする       |
| `public/surveys/index.json` | アンケートの配信用の設定                                                       | 生成物（`npm run survey:render`）                  |
| `src/client/`               | API クライアント（OpenAPI 文書から生成）                                       | 生成物（`npm run codegen`）                        |

- 設定の生成（`config/<名前>.json` → `wrangler.jsonc`）は `scripts/config/render-wrangler.mjs` が行う。生成の入口は `renderWranglerFile`（同じプロセスで呼べる）。
- 秘密の準備（`.dev.vars` の空の値を埋める）は `scripts/secrets/prepare-local-env.mjs`、GitHub と Worker への登録は `scripts/secrets/sync-github-variables.mjs` と `scripts/secrets/ensure-worker-secrets.mjs` が行う。
- 認証情報（`CLOUDFLARE_API_TOKEN`・`CLOUDFLARE_ACCOUNT_ID`・`SKYSHARE_E2E_APP_PASSWORD`）は、起動時に `.dev.vars` から環境変数へ補う（`scripts/lib/dev-vars.mjs`）。シェルの環境変数が先で、未設定または空の名前だけを補い、値は出力せず書き戻さない。対象は `npm run sync:github`、`scripts/secrets/ensure-worker-secrets.mjs`、`npm run test:live`、`npm run live:login`、wrangler を呼ぶ `deploy`・`prev`・`dev:build`（`scripts/dev/with-dev-vars.mjs` 経由）。`npm run survey` は空の環境変数や空行に独自の決まりがあるため別で、[survey-operation.md](./survey-operation.md) に従う。
- 自動化に使う資材は `scripts/` に置く（npm スクリプト・CI・hooks・設定ファイルから呼ばれるもの）。`scripts/` の領域は `agent`・`config`・`secrets`・`survey`（アンケートの設定の生成）・`e2e`・`dev`・`build`・`git`・`lib`。
- `hack/` は手作業のための便利ツール置き場。無くても自動化は動く。現在は `hack/survey-cli/`（`npm run survey`。アンケートの登録・状態確認・除去の CLI）だけ。状態確認は指定環境の設定と目録を合わせた表全体を返し、それ以外は固定の 1 行を返す。

### 3.2 アンケート（ログイン時）

アンケートの登録・公開・除去などの運用手順は [survey-operation.md](./survey-operation.md) にまとめた（再配備トークン・Cloudflare アカウントの決まり方・環境の作り方を含む）。ここには、開発者が知っておく点だけを残す。

- アンケートの質問・選択肢・文言・期間は、コードに持たず、GitHub Environments の `production`・`develop` ごとの変数 `SURVEY_CONFIG`（JSON 文字列）で渡す。構造と検証の規則は `src/lib/survey/definition.ts`。
- `npm run survey:render` が `SURVEY_CONFIG` を検証して `public/surveys/index.json` を作る。未設定なら作らず、以前の生成物を消す。
- ビルドは、設定があるとき `PUBLIC_SURVEY_CONFIG_PRESENT` を `"true"` にして埋め込む（`astro.config.mjs`）。偽のときは設定を取得しない。
- `release/**`・`develop`・`dev/**`・`fix/**` のビルドには、それぞれ対象の GitHub Environment の `SURVEY_CONFIG` を渡す（検証と E2E のジョブには渡さない）。
- 手元で試す: `SURVEY_CONFIG="$(cat my-survey.json)" npm run dev`。設定なしで確認するときは `rm -rf public/surveys && npm run dev`。

## 4. 品質

### 4.1 E2E（Playwright）

```sh
npm run test:e2e                      # scripts/e2e/run-e2e.mjs: 開発サーバーの起動 → 主なページの準備 → Playwright → 後始末
npm run test:e2e -- --project=firefox # 引数は Playwright に渡す
```

- 実行の流れは `scripts/e2e/run-e2e.mjs` が担う。検証用の偽の Bluesky（`scripts/e2e/survey-e2e-harness.mjs`）とアンケートの設定を用意し、`astro dev --background` を起動して、終了後に自分が起動したサーバーだけを止める。既に起動している開発サーバーは使い、止めない。
- プロジェクト: `chromium`・`firefox`・`webkit`・`webkit-iphone`（`config/test/playwright.config.ts`）。ブラウザは初回に入れる。

  ```sh
  npx playwright install chromium firefox webkit
  sudo npx playwright install-deps firefox webkit # OS の依存パッケージ（任意）
  ```

- ヘッドレスブラウザで日本語や絵文字を表示するには、フォントが要る（例: `sudo apt-get install fonts-noto-cjk fonts-noto-color-emoji`）。
- CI（`.github/workflows/e2e.yaml`）は、`npm run codegen` の後に `npm run test:e2e` を実行する。PR の必須ゲートで、`deploy.yaml` からも呼ばれる。

### 4.2 検証用アカウント（実際の画面の確認）

新しい機能や表示の変更を実際の画面で確かめるときは、検証用アカウントでログインして行う。ゲスト表示（ログインページの紹介・`/?guest=1`）は利用者に機能を紹介する場所であり、確認用の投稿や状態を追加しない。

確認の手段は、目的で使い分ける。

| 目的                                           | 手段                                        | 接続先         | 自動実行                   |
| ---------------------------------------------- | ------------------------------------------- | -------------- | -------------------------- |
| 操作の流れが壊れていないことを繰り返し確かめる | `npm run test:e2e`（4.1）                   | 偽の Bluesky   | する（pre-push・CI）       |
| 実際のデータで画面の見た目と動作を確かめる     | `npm run live:login` でログインしたブラウザ | 実際の Bluesky | しない（手元で任意に実行） |
| Bluesky の API の応答が想定どおりか確かめる    | `npm run test:live`（読み取りだけ）         | 実際の Bluesky | しない（手元で任意に実行） |

#### 設定

検証専用のアカウントを用意する（個人や運営のアカウントは使わない）。環境変数が先で、無い値をファイルで補う。

| 値               | 環境変数                    | ファイル                                                                |
| ---------------- | --------------------------- | ----------------------------------------------------------------------- |
| ハンドル         | `SKYSHARE_E2E_IDENTIFIER`   | `config/live.json` の `identifier`（雛形は `config/live.example.json`） |
| アプリパスワード | `SKYSHARE_E2E_APP_PASSWORD` | `.dev.vars`（雛形は `config/.dev.vars.template`）                       |
| PDS の URL       | なし                        | `config/live.json` の `service`（省略時は `https://bsky.social`）       |

アプリパスワードは、ログ・スクリーンショット・コミット・CI の設定に残さない。`.env` 系のファイルは使わない。

#### ログインして確認する

```sh
npm run dev                  # 別の端末で起動しておく
npm run live:login           # ログイン済みの状態を tests/e2e/.auth/live.json に保存する
npm run live:login -- --open # 続けて、ログイン済みのブラウザを開く（画面のある環境だけ）
npm run live:login -- --url https://<名前>.develop.<SITE_HOST> # プレビューを確認する
```

- 接続先は、手元（`localhost`）と、`config/production.json` の `siteHost` の develop 環境・プレビューに限る。それ以外へはアプリパスワードを送らずに失敗する。
- 自動操作（Playwright）では、保存した状態を読み込んで使う。

  ```js
  const context = await browser.newContext({
    storageState: "tests/e2e/.auth/live.json",
    ignoreHTTPSErrors: true, // 手元の自己署名の証明書のため
  })
  ```

- 保存した状態は、接続先ごとに作る。使ううちにトークンが更新されて古くなるため、確認を始めるたびに作り直す。ただし Bluesky のログインには回数の制限があるため、1 回の確認の中では使い回す。
- `tests/e2e/.auth/live.json` はログイン済みの認証情報を含む（Git 管理外）。共有せず、不要になったら消す。
- ログインの画面そのものは、この方法では確認できない。E2E（`tests/e2e/flows/login.spec.ts`）か、ブラウザでの手動の操作で確かめる。

#### 書き込みと後始末

投稿・Entry の作成・削除・予約を実際に試してよい。投稿は誰でも見られるため、次を守る。

1. 確認に必要な状態（スレッド、画像が複数ある投稿、元の投稿を消した Entry など）は、その都度、検証用アカウントに作る。
2. 本文の先頭に `[skyshare-test]` を付ける。他の利用者へのメンション・返信・引用はしない。
3. 確認が終わったら、途中で失敗したときも、作った投稿・Entry・下書き・予約をすべて消す。
4. タイムライン・Entry 一覧・「下書き・予約」と、Bluesky のプロフィールを開き、残っていないことを確かめる。消せなかったものは URL を報告する。

#### API の応答のテスト

`npm run test:live` は、セッションの作成・ハンドルの解決・プロフィールの取得を確かめる。読み取り専用で、投稿などは作らない。CI・pre-push・`npm run test:all` には含めない。設定が無いときは、すべてスキップされ（理由を表示）、終了コードは 0 になる。

### 4.3 多言語対応（i18n）

表示言語は日本語（`ja`）と英語（`en`）。設定画面の「表示言語」で選ぶ。選択は localStorage の `uiLocale` に保存され、未選択時はブラウザの言語（`navigator.languages`）を使い、一致しなければ日本語になる。実装は `src/lib/i18n/`。

辞書は `src/lib/i18n/messages/{ja,en}/<ドメイン>.ts`。型検査（`npm run test:type`）が、英語辞書の欠落とパラメータの過不足を検出する。

1. 辞書に同じキーで追加する（キーは `<ドメイン>.<要素><用途>`、例 `post.composer.submit`。値は `{name}` でパラメータを持てる）。
2. 使う:
   - React: `const { t } = useT()`（`@/components/i18n/useTranslation`）→ `t("post.composer.submit")`
   - `.astro`: `const { t } = createTranslator(Astro.locals.locale)`（`@/lib/i18n/translate`）。SSG のページは文言をクライアントで書き換えるため、`data-i18n="キー"`・`data-i18n-aria-label="キー"` を付ける。ページタイトルは `Baselayout` の `pageTitleKey` に渡す。
3. 日時・数値は `useFormat()`（React）か `formatDateTime`・`formatNumber`（`@/lib/i18n/format`）を使い、ロケールを固定しない。
4. 件数で変わる文言は、日本語に `<キー>_other`、英語に `<キー>_one` と `<キー>_other` を定義し、`tn("<キー>", count)` で呼ぶ。
5. 文中にアイコンやリンクを入れるときは、辞書に `{icon}` のスロットを書き、`renderSlots`（`@/components/i18n/renderSlots`）で描画する。
6. 表示後に言語を切り替えても追従させる文言は、翻訳済みの文字列ではなく文言キー（`PlainMessageKey`）か `deferMessage(key)` を state に持つ。
7. APIは利用者向けの文言を返さない（`errorResponseFromStatus` の固定文字列）。画面の文言は `errorMessageKeyFromStatus`（`@/lib/i18n/errorMessage`）で選ぶ。

言語を追加するには、`LOCALES`（`src/lib/i18n/locale.ts`）と `intlLocale`（`translate.ts`・`format.ts`）に加え、日本語と同じキー集合の辞書を `messages/<言語>/` に作り、複数形のカテゴリ（`Intl.PluralRules`）を用意し、`LocaleSelect` に選択肢を足す。

## 5. 運用（CI/CD・リリース）

### 5.0 デプロイ前の準備（手動の登録）

配備（`develop` への push、手動実行の deploy）の前に、運用者が GitHub の Variables・Secrets を手元の値に合わせる。push では自動で登録されないため、この手順を省くと古い値で配備される。

```sh
npm run sync:github -- --dry-run   # 登録する名前だけを表示する（値は表示しない）
npm run sync:github                # GitHub の Variables・Secrets に登録する（値が変わったものだけ）
gh variable list -R <owner>/<repo> # 登録できたか確認する
```

- `config/production.json` と `.dev.vars` の値を登録する。値の無い Secret は登録しない（既存の値は消えない）。
- 書き込み権限が無いときは、登録はスキップされる（エラーにはならない）。

- プライバシーポリシーの最終改定日（`PUBLIC_PRIVACY_REVISED_AT`）は、main へのリリース時に登録する。制定日は持たない。公開前の本文の変更は改定として扱わない。公開後に本文を変えたら、最終改定日を更新する。

### 5.1 ブランチと配備

| ブランチ     | 配備先の Worker                             | ドメイン                       | 用途                                       |
| ------------ | ------------------------------------------- | ------------------------------ | ------------------------------------------ |
| `release/**` | `skyshare`（本番）                          | `<SITE_HOST>`                  | 本番。ブランチ別のプレビューは作らない     |
| `develop`    | `skyshare-develop`                          | `develop.<SITE_HOST>`          | Cron を含む確認用の環境                    |
| `dev/**`     | `skyshare-develop` の Preview（`XXXX`）     | `XXXX.develop.<SITE_HOST>`     | ブランチごとの確認（Cron は動かない）      |
| `fix/**`     | `skyshare-develop` の Preview（`fix-XXXX`） | `fix-XXXX.develop.<SITE_HOST>` | `main` 向けの修正の確認（Cron は動かない） |
| `main`       | 配備しない                                  | —                              | 公開の基準。直接の作業をしない             |

- `develop` への push で `.github/workflows/deploy.yaml` が起動し、テスト・型検査・E2E を通った場合だけ配備する。`release/**` は push では配備しない。本番へは、Actions → deploy → Run workflow で「Use workflow from」に `release/**` のブランチを選び、`dry_run` を外して手動で実行する。手動実行は既定で `dry_run`（ビルドと `wrangler deploy --dry-run` のみ）になる。
- `release/**` の配備は `production`、`develop` ブランチの配備は `develop` の環境の設定を使う。
- `publish`・`unpublish` は可視フラグを切り替えた後に画面へ反映するため、再配備を起動する。手動起動は `gh workflow run deploy.yaml --ref <ブランチ> -f dry_run=false`。本番は最新の `release/**` ブランチ、develop は `develop` を指定する。CLI は配備の完了を確認しないため、運用者が完了を確認する。
- CLI から再配備を起動するための専用トークン `SURVEY_DEPLOY_TOKEN`（権限・保存・優先順位）は [survey-operation.md](./survey-operation.md) の「5. 再配備トークン」に従う。

- `dev/**`・`fix/**` への push で `.github/workflows/preview.yaml` が develop 用の Worker の Preview を作る（`wrangler preview`。Preview 名は 50 文字以内。develop が一度配備済みであること）。同じブランチへ再 push しても URL は変わらない。
- `dev/**`・`fix/**` のプレビューは `develop` の環境の設定を使う。`develop` の環境の配備ブランチに両方を許可しておく（無いとジョブが拒否される）。
- エージェント（Claude Code・Codex）が `bmw.mjs finish` か `gh pr create` で作った PR には、直後に動くフック `scripts/agent/pr-preview-url.mjs` が、本文にプレビュー URL を加える（`dev/**`・`fix/**` はそのプレビュー、`develop` は `https://develop.<SITE_HOST>`）。加えられなければエージェントに対応を求める。フックは `.claude/settings.json` と `.codex/hooks.json` に登録してあり、Codex では初回に `/hooks` で許可する。人が手で作る PR は対象外。
- `fix/XXXX` と `dev/fix-XXXX` は同じ Preview 名になるため、同時に使わない。
- ブランチと配備先の Worker・ドメインの対応は、`deploy.yaml` の `resolve` ジョブ（ブランチ名の規則）と `scripts/config/render-deploy-config.mjs`（Worker 名・ドメイン）にある（5.3）。変えるときは両方を直す。
- `release/**` はすべて同じ本番の Worker・D1・R2 に配備するため、配備は直列化している。古いリリースのブランチを選んだ手動実行で本番を巻き戻さないよう、新しい名前でリリースを切る。本番へのリリースは明示的な依頼に基づいて行う。
- `wrangler preview` では Cron が動かない。新しい予約は Chronosky が投稿するため、プレビューでも確認できる。旧方式の予約（6.5）の自動投稿は develop 環境（`https://develop.<SITE_HOST>`）で確認する。D1・R2 は本番と別なので、本番の予約には触れない。

### 5.2 CI の流れ（deploy.yaml）

1. 先に配備先を決める `resolve`、テストと型検査の `verify`、E2E の `e2e`、共有設定を調べる `survey-config-guard` が動く。`resolve` は実行したブランチが `release/**`（手動実行のみ）なら `production`、`develop` なら `develop` とし、それ以外は配備先なしにする。門番は環境の設定を使わず、リポジトリまたは組織の変数に `SURVEY_CONFIG` が残っていれば失敗する。これらがすべて成功し、配備先がある場合だけ、同じ名前の GitHub Environment を使う `deploy` に進む。
2. `node scripts/config/render-deploy-config.mjs <配備先>` が、`config/wrangler.template.jsonc` から `wrangler.jsonc` を作る。Worker 名（`skyshare` / `skyshare-develop`）・独自ドメイン（`<SITE_HOST>` / `develop.<SITE_HOST>`。develop はプレビュー用に `previews_enabled`）に加え、GitHub の Variables から `config/production.json` と vars・develop 用の D1・R2（名前と ID）・`_legacy/frontend/.env.production` を作る。必須の値が無ければ異常終了する（誤配備の防止）。
3. ビルドする。対象の GitHub Environment の `SURVEY_CONFIG` だけをビルドに渡す（`release/**` は `production`、`develop` は `develop`）。ビルドには設定生成と、結果ページ用に R2 から公開済みの統計を読む処理も含む。
4. `npx wrangler deploy --dry-run` で Cloudflare への配備を検証する。手動実行で `dry_run` が `true` の場合は、ここまでで終了し、D1 マイグレーション・Worker の配備・シークレット登録は行わない。
5. D1 のマイグレーション（`migrations/`）を、その D1 に適用する。プレビューは develop の D1 を使うため、スキーマを変えるブランチは develop へ取り込んでから確認する。手動実行では `dry_run` が `false` のときだけ適用する。
6. Worker を配備する。push では実行し、手動実行では `dry_run` が `false` のときだけ実行する。
7. `scripts/secrets/ensure-worker-secrets.mjs` が、未登録の Worker のシークレットだけを生成して登録する（6.4）。push と `dry_run` が `false` の手動実行で動き、登録済みの値は上書きしない。

ローカルでマイグレーションを試すには `npx wrangler d1 migrations apply DB --local` を実行する（`.dev.vars` の鍵は `npm run setup:local` が作る）。マイグレーションは、`release/**` 以外のブランチ（develop・main・dev/*）では `migrations/0001_initial.sql` だけにする。develop と main は運用の追加を考慮せず、始めの状態から構築できるようにしておく。構造を変えるときは `0001` を直接編集し、develop の D1（とプレビューが使う同じ D1）を作り直す。`0002` 以降を積んでよいのは `release/**` だけで、develop・main へは持ち込まない（`scripts/git/check-migrations.mjs`、`npm run test:migrations` が、コミット前・`test:all`・CI の `e2e` で検査する）。本番の D1 は未作成で、初回の `release/*` は空の DB へ `0001` を適用する。過去の分割マイグレーションや編集前の `0001` を適用した DB は、新規 DB に作り直してから適用する。

### 5.3 ブランチの規則

- 作業ブランチの作成・取り込みの手順と、ブランチの種類ごとの規則（直接変更の可否・親・PR）は [branch-rule_ja.md](./branch-rule_ja.md) にある。
- 配備先は `deploy.yaml` の `resolve` ジョブが決める（`release/**` → `production`、`develop` → `develop`）。Worker 名と独自ドメインは `scripts/config/render-deploy-config.mjs` が `<SITE_HOST>`（GitHub の Variables）から作るため、リポジトリに運用者のドメインを書かない。
- Preview は develop の Worker に作られ、URL は `https://<名前>.develop.<SITE_HOST>` になる（`preview.yaml`）。
- 作業ブランチは `dev/<小文字英数字とハイフン>`（54 文字以内）、`main` 向けの修正は `fix/<小文字英数字とハイフン>`（50 文字以内）。`dev/**`・`fix/**` への push でプレビューが作られる。ブランチ名の規則を変えるときは `preview.yaml` の判定と `scripts/agent/pr-preview-url.mjs` を直す。

### 5.4 main への取り込み前のアンケート除去

main へのマージまたは取り込み（PR の作成を含む）を依頼されたら、本番の取り込み前に、終了済みのアンケートを `npm run survey -- prune --env production` で除去する。手順（dry-run での確認、除去のタイミング、未集計で残ったときの対処）は [survey-operation.md](./survey-operation.md) の「7. main へ取り込む前の除去」と `.claude/skills/survey-run/SKILL.md`（Codex は `.agents/skills/survey-run/`）に従う。

### 5.5 本番の CPU 時間・エラーの確認

Cloudflare API で、Worker の CPU 超過とエラーを取得できる。トークンは読み取り専用のものを、ローカルの環境変数ファイルに置く（値はコミットしない）。

- GraphQL `workersInvocationsAdaptive`（`scriptName` は `skyshare`）で、日別・時間別の status と `quantiles.cpuTime*`（µs）が取れる。CPU 超過は status が `exceededResources`。
- Observability の `POST /accounts/{account_id}/workers/observability/telemetry/query` で、`$workers.outcome`（exceededCpu・ok・canceled）と `$workers.cpuTimeMs` をルート別に集計できる。
- 本番やプレビューへの連続リクエストは負荷になる。実行は利用者に依頼する。

## 6. 初回の設定（運用者）

フォークして動かす場合も、この順で行う。値は運営者ごとに違うため、コードには書かない。

### 6.1 Cloudflare と GitHub の準備

1. Cloudflare に、公開するドメインのゾーンを追加する。
2. Cloudflare の API トークンを作る（テンプレート「Edit Cloudflare Workers」に、アカウントの「D1 編集」を加える。D1 を名前で探すことと、マイグレーションに使う）。
3. `gh` を入れてログインし、確かめる。

   ```sh
   gh auth login # GitHub.com → HTTPS → ブラウザで認証
   gh auth status
   ```

### 6.2 運営者の値（GitHub の Variables）

```sh
cp config/production.example.json config/production.json
$EDITOR config/production.json
```

編集の後、「5.0 デプロイ前の準備」の手順（`--dry-run` で名前を確かめる → 登録 → `gh variable list` で確認）で GitHub の Variables に登録する。

- `siteHost` は変数 `SITE_HOST` に、`vars` の各項目は同名の変数になる。空の値は登録しない。
- GitHub のリポジトリは git の remote の origin から判定する（SSH の別名でもよい）。判定できないときは `-- --repo <owner>/<repo>` を付ける。
- 登録されているが `config/production.json` に無い変数は警告だけ出し、削除しない。`SURVEY_CONFIG` は `npm run survey` が管理するため対象外。
- 書き込み権限が無い人（コントリビュータ）は、登録をスキップする（エラーにはならない）。

| 名前                             | 必須 | 内容                                                                                    |
| -------------------------------- | ---- | --------------------------------------------------------------------------------------- |
| `SITE_HOST`                      | 必須 | 公開するドメイン（例: `skyshare.example.com`）。develop は `develop.<SITE_HOST>`        |
| `PUBLIC_LEGACY_BACKEND_ENDPOINT` | 必須 | _legacy 版 backend のエンドポイント                                                     |
| `PUBLIC_DEFAULT_ATP_SERVICE`     | 必須 | ATP サービスの URL                                                                      |
| `PUBLIC_NODE_ENV`                | 必須 | `production`（Cookie に Secure 属性を付ける）                                           |
| `PUBLIC_OGP_EXTRACTOR_API`       | 必須 | OGP Extractor の URL                                                                    |
| `PUBLIC_PLC_DIRECTORY_BASE_URL`  | 必須 | PLC ディレクトリサービスの URL                                                          |
| `PUBLIC_OPERATOR_NAME`           | 必須 | 運営者の名称（個人なら活動名でよい）。プライバシーポリシーに載る                        |
| `PUBLIC_OPERATOR_EMAIL`          | 必須 | 個人情報の問い合わせ窓口のメールアドレス                                                |
| `PUBLIC_OPERATOR_BLUESKY_HANDLE` | 任意 | 窓口の Bluesky ハンドル（`@` なし）                                                     |
| `PUBLIC_PRIVACY_REVISED_AT`      | 必須 | 最終改定日（`YYYY-MM-DD`）。本文を改定したら更新する                                    |
| `PUBLIC_GA_MEASUREMENT_ID`       | 任意 | Google アナリティクスの測定 ID（`G-XXXX`）。未登録ならタグを出さない                    |
| `SURVEY_CONFIG`                  | 任意 | GitHub Environments の `production`・`develop` に個別に置き、専用 CLI で管理する（3.2） |

再配備用の `SURVEY_DEPLOY_TOKEN` は GitHub Variables・Secrets や Worker secrets に登録しない。`npm run sync:github` はこの値を同期せず、未管理変数として警告もしない（詳細は [survey-operation.md](./survey-operation.md) の 5 章）。アカウント ID は同期対象であり、トークンとは異なる。

Worker・D1・R2 の名前は固定（6.5）。D1 は `database_id` をリポジトリに書かず名前で解決する（develop の配備は、生成する設定に名前から引いた ID を入れる。D1 を作り直しても、古い ID を引き継がない）。プライバシーポリシーの本文（`src/lib/i18n/messages/*/privacy.ts`）は実装に合わせて書いてあるため、実装を変えたら本文も見直す。lexicon の NSID（`dev.nekono.skyshare.*`）は、運用者が違っても Entry を相互に読めるよう変えない。

#### 6.2.1 アンケートの設定（環境ごとの変数）

`SURVEY_CONFIG` は GitHub Environments の `production`（配備ブランチ `release/**`）・`develop`（`develop` と `dev/**`）ごとの変数として管理する。環境の作り方、共有設定（リポジトリ・組織の変数）を残さない理由と削除手順、移行の経緯、環境が未作成のときの対処は [survey-operation.md](./survey-operation.md) の「8. 環境（GitHub Environments）の作り方」にある。

CI は、共有設定が残っているとビルド前に次の固定文を出して止める。

```text
error: shared-config: リポジトリ（または組織）の変数 SURVEY_CONFIG が残っています。削除してください（DEVELOP.md 6.2.1）
```

### 6.3 Secrets（CI が配備に使う）

1. `.dev.vars` に `CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を書く（`config/.dev.vars.template` の項目）。
2. `npm run sync:github` が、値のある名前を GitHub の Secrets へ登録する。値の無い名前は登録しない。GitHub の Secrets に既にある値は消えない。
3. この 2 つは、プレビューと配備のビルドの工程（`npm run build`）にも渡す。ビルドの間に結果の保管先（R2）から公開済みのアンケート結果を読んで、結果ページを作るためである。2 つがそろわない環境（認証情報の無い手元・E2E など）では保管先へ接続せず、結果ページとログイン画面のリンクは作られない（アンケート機能は動く）。E2E のワークフローには渡さない。

### 6.4 Worker のシークレット（自動）

予約の暗号鍵 `SCHEDULE_ENC_KEY`・OAuth の署名鍵 `OAUTH_CLIENT_KEY`・アンケートの鍵 `SURVEY_HASH_KEY` は手で登録しない。`scripts/secrets/ensure-worker-secrets.mjs` が、本番・develop の配備の後と、プレビューの配備の前に、未登録のものだけを生成して登録する。登録済みの値は上書きしない（値は読み出せないため、確かめられるのは名前の有無だけ）。

- develop とプレビューの基本設定は同じ値にそろえる（D1 を共用するため）。本番は別の値になる。
- 既にあるプレビューは、作られた時点の基本設定のシークレットを持ち続ける。必要なシークレットが欠けたプレビューは、preview.yaml が配備の前に削除し、同じ URL で作り直す。
- 片方にだけ登録済みのときの扱い:
  - `OAUTH_CLIENT_KEY`: 作り直して両方へ登録する（古い鍵で得た予約の許可は、利用者が許可し直す）。
  - `SCHEDULE_ENC_KEY`・`SURVEY_HASH_KEY`: 作り直すと保管済みの認証情報の復号や回答済みの記録の照合が壊れるため、CI は登録せずに失敗する。手で両方を同じ値にそろえる:

    ```sh
    openssl rand -base64 32 > key.txt
    npx wrangler secret put SCHEDULE_ENC_KEY --name skyshare-develop < key.txt
    npx wrangler preview base-config secret put SCHEDULE_ENC_KEY --worker-name skyshare-develop < key.txt
    rm key.txt
    ```

    `SURVEY_HASH_KEY` も同じ手順で名前を替える。
- 鍵を替えたいときは、配信先からシークレットを削除して配備し直す（`npx wrangler secret delete <名前> --name <Worker 名>`。develop ではプレビューの基本設定からも消す）。

### 6.5 D1・R2（旧方式の予約投稿・アンケート）

予約投稿は、Bluesky の予約投稿サービス Chronosky の API で行い、Skyshare には予約を保存しない（6.6）。D1（データベース）・R2（ファイル置き場）・Cron Trigger（定期実行）は、移行前に Skyshare へ登録された「旧方式の予約」の投稿と、アンケートに使う。初回の配備の前に、本番用と develop 用を作る。プレビューは develop 用を共用する。

```sh
npx wrangler d1 create skyshare # database_id の登録は不要（名前で解決する）
npx wrangler d1 create skyshare-develop
for b in skyshare-schedule-images skyshare-schedule-images-develop; do
  npx wrangler r2 bucket create "$b"
  npx wrangler r2 bucket lifecycle add "$b" expire-15d --expire-days 15 -y # 削除漏れの画像を自動で消す（予約は14日後まで）
done
```

旧方式の予約は、新しく作れず、編集もできない（一覧・取り消し・投稿だけが動く）。処理は `src/lib/schedule/legacy/` にまとめてあり、次の両方を満たしたら、フォルダごと撤去する版をマージできる。

- 移行版を本番へ配備してから 21 日以上たっている（旧方式の予約は最長 14 日先で、失敗の履歴は 7 日で消えるため）。
- 本番に旧方式の予約が残っていない。次の結果が 0 件であること:

  ```sh
  npx wrangler d1 execute skyshare --remote --command "SELECT COUNT(*) FROM scheduled_posts WHERE status IN ('pending', 'running')"
  ```

旧方式の予約がなくなったアカウントの認証情報は、1 日 1 回の後片付けが、Bluesky での許可を取り消してから削除する（1 日 10 アカウントまで）。撤去の前に `schedule_credentials` も 0 件になっていることを確かめる。

アンケートの結果の保管先（R2）も、配備の前に作る。**本番用 `skyshare-survey-results` を、結果の集計を含むリリースを配備するより先に作成する**（`wrangler.jsonc` に宣言があるため、バケットが無いと配備が失敗する）。develop 用は `skyshare-survey-results-develop` で、プレビューは develop 用を共用する。ライフサイクルは付けない（結果は残す）。

```sh
for b in skyshare-survey-results skyshare-survey-results-develop; do
  npx wrangler r2 bucket create "$b"
done
```

| Worker             | ドメイン              | D1・R2                                                                                    |
| ------------------ | --------------------- | ----------------------------------------------------------------------------------------- |
| `skyshare`         | `<SITE_HOST>`         | `skyshare`・`skyshare-schedule-images`・`skyshare-survey-results`                         |
| `skyshare-develop` | `develop.<SITE_HOST>` | `skyshare-develop`・`skyshare-schedule-images-develop`・`skyshare-survey-results-develop` |

結果ページの確認と更新（アンケートの結果の公表）:

- 結果ページは、ビルドの間に R2 から読んで静的に作る。認証情報（6.3）が無い環境では作らない。配備する運用者は、本番用のバケットを先に作っておく。
- 手元で実物を確かめるには、`CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を、シェルの環境変数として両方渡して `npm run dev` を実行する（`dev` は設定を作り直す `setup:local` を含む）。ビルドで確かめるときは、両方を渡したまま、先に `npm run setup:local` で設定を作り直してから `npm run build` を実行する（`build` だけでは設定を作り直さないため、接続が付かない）。値をファイルや履歴に残さない。手元の接続先は、常に develop 用のバケットである（本番のバケットへはつながらない）。片方だけでは接続しない。
- 手元の開発サーバーは、取得した結果を記憶している。保管先の内容（公開の切り替えなど）を更新したあとは、開発サーバーを再起動する。
- 既存のプレビューは、公開の切り替えをしても、次のプッシュ（再配備）まで更新されない。本番・develop の反映には、`publish`・`unpublish` が起動する再配備を使う（5.1）。

### 6.6 OAuth（Bluesky ログイン）と Chronosky

- ログインと Chronosky を使う許可は、同じ Bluesky の OAuth クライアントで得る。クライアントのメタデータは `/oauth/client-metadata.json`（client_id）と `/oauth/jwks.json`（公開鍵）で公開し、戻り先は `/oauth/callback/`。Bluesky の認可サーバーがこれらを取りに来るため、本番とプレビューには公開された https の配信元が要る。
- シークレットの名前は `OAUTH_CLIENT_KEY`。鍵を替えると `kid` が変わり、古い鍵で得た認可は更新できなくなるため、利用者は設定で許可し直す。
- OAuth でログインできるのは、Bluesky がホスティングするアカウント（bsky.social など）だけ。それ以外のアカウントと、旧形式の投稿の削除は、アプリパスワードでログインする。
- ローカル（`npm run dev`）では、配信元がループバック（`localhost`）のため、開発用の公開クライアント（`http://localhost?...`）として振る舞い、秘密鍵を使わない。戻り先は `http://127.0.0.1:4322/oauth/callback/` に限られるため、`scripts/dev/oauth-loopback-forwarder.ts` が `127.0.0.1:4322` で受けて `https://localhost:4321` へ転送する。ブラウザでは `https://localhost:4321` を開く（cookie がホストごとのため）。
- Chronosky の API は、Worker が利用者の PDS（投稿を保管するサーバー）へ `atproto-proxy` ヘッダー付きで送り、PDS が本人の証明を付けて Chronosky へ転送する。Skyshare 側に Chronosky の鍵や登録は要らない。宛先と権限は `src/lib/chronosky/service.ts`、API の仕様は [Chronosky の開発者資料](https://docs.chronosky.app/ja/developers/) を正とする。
- 利用者は、Chronosky への登録と、Chronosky の画面でのスケジューラの認可（180 日ごとに更新）を自分で行う。認可がなくても予約は受け付けられるが、そのままだと投稿の時刻に失敗する。認可の有無と期限は `plan.getUsage` の `schedulerAuthorization` で分かるため、足りないときだけ画面で知らせる（予約は止めない）。

### 6.7 不具合の報告・機能の提案（GitHub Issue）

設定のページの「不具合の報告・新機能の提案」（`/feedback/`）は、送られた内容を公開の Issue として登録する。登録先は、ビルド時の `GITHUB_REPOSITORY`（手元では `git remote get-url origin`）で決まる。

1. GitHub の Settings → Developer settings → Fine-grained personal access tokens で、トークンを作る。Repository access は登録先のリポジトリだけ、Permissions は **Issues: Read and write** だけにする。
2. 登録先のリポジトリに、ラベル `bug` と `enhancement` があることを確かめる（GitHub の既定のラベル）。
3. トークンを `.dev.vars` の `FEEDBACK_GITHUB_TOKEN` に書き、`npm run sync:github -- --worker` で本番・develop・プレビューの Worker に登録する（`--worker` を付けたときだけ登録する）。

未登録の間は、送信すると「受け付けを停止しています」と表示される。送信の回数は Rate Limiting（`config/wrangler.template.jsonc` の `ratelimits`）で、アカウントごとに 60 秒に 1 件。トークンには期限があり、切れると送信が失敗するため、新しいトークンで上の 3 つをやり直す。ローカルで試すと実際に Issue が作られるため、試験用のリポジトリで試す。

### 6.8 初回の配備

1. `develop` に push して develop 環境へ配備する。本番へは `release/XXX` を作って push したうえで、Actions → deploy → Run workflow でそのブランチを選び、`dry_run` を外して手動で実行する（`release/**` の push では配備されない）。
2. develop を 1 回配備した後に 6.7 の登録を行う。以降、`dev/XXXX` への push でプレビューが作られる。

### 6.9 push では登録しない（決定 2026-10-31）

`.githooks/pre-push` はテストだけを実行する。GitHub の Variables・Secrets への登録は、運用者が `npm run sync:github` を手動で実行する（「5.0 デプロイ前の準備」）。

### 6.10 bluefeed との連携

- bluefeed の API は、Worker が `https://www.bluefeed.app/xrpc/` を直接呼ぶ。Skyshare 側に鍵や登録は要らない。宛先は `src/lib/bluefeed/service.ts`、呼び出しは `src/lib/bluefeed/client.ts`。
- 本人の証明（Service Auth JWT）は、利用者の PDS の `com.atproto.server.getServiceAuth` で、呼び出しごとに発行してもらう。保存もログへの出力もしない。アプリパスワードでは発行できることを確認済み。OAuth は、ログインの権限（`transition:generic`）で足りる見込みで、追加の許可は求めない。
- 使う API は、自分のフィードの一覧（`listFeeds`）と投稿の追加（`addPosts`）の 2 つ。外部向けの API に、フィードから投稿を外すものはない（2027-01-02 時点）。確認で加えた投稿は、bluefeed の画面で外す。
- E2E では、`PUBLIC_BLUEFEED_ORIGIN` で偽の bluefeed（`tests/support/fakeBluefeed.ts`）へ向ける。本番と develop では設定しない（証明の送り先が変わるため）。
