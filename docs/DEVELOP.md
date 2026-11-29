# 開発者ガイド

この文書は、開発者と運用者が行う**手順**だけを書く。設計の理由と規約は次の正本を参照する。

- 技術・構成・テストの方針: `.kiro/steering/`（`product.md`・`tech.md`・`structure.md`・`testing.md`）
- 機能の段階と仕様: `.kiro/steering/roadmap.md` と `.kiro/specs/<機能>/`
- エージェント（Claude Code）の規約: `CLAUDE.md`（Codex は Claude Code の子エージェントとして使う。規約は同じ `CLAUDE.md` の「Codex as a Child Agent (MCP)」）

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
       "PUBLIC_LEGACY_BACKEND_ENDPOINT": "_legacy版UIを使う場合、_legacy版backendのエンドポイント",
       "PUBLIC_OGP_EXTRACTOR_API": "OGP ExtractorのURL（APIのパスに/v1/extractを含めない）",
       "PUBLIC_DEFAULT_ATP_SERVICE": "https://api.bsky.app",
       "PUBLIC_PLC_DIRECTORY_BASE_URL": "https://plc.directory",
       "PUBLIC_OPERATOR_NAME": "運営者の名前",
       "PUBLIC_OPERATOR_EMAIL": "運営者のメールアドレス",
       "PUBLIC_PRIVACY_REVISED_AT": "2000-01-01"
     }
   }
   ```

4. エージェントの導入（Claude Code のクラウドセッションでは開始時に自動で行われる）
   - cc-sdd: SessionStart の `scripts/agent/install-cc-sdd.sh --claude` が、固定版（3.1.0）のスキルと設定の雛形を導入する（受け付ける引数は `--claude` だけ）。これらは MIT のため `.gitignore` の対象で、コミットしない。`CLAUDE.md` は導入で書き換えない（プロジェクトの文書として直接編集する）。
   - BRW（branch-release-workflow）: `.claude/settings.json` が、取得元（GitHub の `nekono-dev/claude-plugins`）とプラグインの有効化を宣言する。SessionStart の `node scripts/agent/ensure-brw-plugin.mjs` が、無いものだけを導入する。導入した直後のセッションではスキルが使えないため、セッションを開き直す。
   - BRW の CLI（`brw`）は `npm run brw -- <サブコマンド>`（例: `npm run brw -- check`、`npm run brw -- create 名前`、`npm run brw -- url`）で使える。導入済みのプラグインの CLI を探して呼ぶ入口（`scripts/agent/brw.mjs`）で、見つからなければ導入の手順を示す。BRW の clone を使うときは環境変数 `BRW_DIR` にそのパスを指定する。
   - 導入に失敗すると、次の入力が止まり、理由に再試行の方法が出る。新しいセッションを開くか、Claude の外（通常のターミナル）で理由に出たコマンドを実行する。
   - Codex（任意。ローカルだけ）: `codex` を入れてあると、Claude Code が Codex を子エージェントとして呼ぶ（`.mcp.json` の MCP サーバー `codex`。設定は `.codex/config.toml`）。使うには、Codex の対話画面でこのリポジトリを一度信頼し、Claude Code で MCP サーバー `codex` を承認する（承認は追跡しない `.claude/settings.local.json` に入る）。`codex` を入れていて未信頼のあいだは、入力が止まり、理由に手順が出る。`codex` が無い環境（クラウドセッションなど）では、Claude Code だけで作業する。

### 1.1 作業ブランチの worktree と新しい clone

Git 管理外のファイル（`node_modules`・`src/client/`・`wrangler.jsonc`・`.dev.vars`）は含まれない。上の 1〜3 を行う。`wrangler.jsonc` は作業元からコピーせず、`npm run setup:local` で作る。

配備の設定は CI が BRW（branch-release-workflow）で生成する（5.2）。手元の開発・テストでは BRW の取得は不要。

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
- 自動化に使う資材は `scripts/` に置く（npm スクリプト・CI・hooks・設定ファイルから呼ばれるもの）。`scripts/` の領域は `agent`・`config`・`secrets`・`survey`（アンケートの設定の生成）・`e2e`・`dev`・`build`・`git`・`lib`。
- `hack/` は手作業のための便利ツール置き場。無くても自動化は動く。現在は `hack/survey-cli/`（`npm run survey`。アンケートの登録・状態確認・除去の CLI）だけ。状態確認は指定環境の設定と目録を合わせた表全体を返し、それ以外は固定の 1 行を返す。

### 3.2 アンケート（ログイン時）

アンケートの質問・選択肢・文言・期間は、コードに持たず、GitHub Environments の `production`・`develop` ごとの変数 `SURVEY_CONFIG`（JSON 文字列）で渡す。設定の構造と規則は `.kiro/specs/surveys/` を参照する。運用 CLI の `add`・`status`・`publish`・`unpublish`・`prune`・`remove` はすべて `--env production` または `--env develop` の指定が必要で、登録・除去は指定環境の目録だけで判断する。

- `npm run survey:render` が `SURVEY_CONFIG` を検証して `public/surveys/index.json` を作る。未設定なら作らず、以前の生成物を消す。不正な値なら、不正な項目の位置だけを示して失敗する（値は表示しない）。
- ビルドは、設定があるとき `PUBLIC_SURVEY_CONFIG_PRESENT` を `"true"` にして埋め込む（`astro.config.mjs`）。偽のときは設定を取得しない。
- 手元で試す:

  ```sh
  SURVEY_CONFIG="$(cat my-survey.json)" npm run dev
  # 設定なしで確認する: 変数を渡さず public/surveys/ を消して起動する
  rm -rf public/surveys && npm run dev
  ```

- `release/**`・`develop`・`dev/**` のビルドには、それぞれ対象の GitHub Environment の `SURVEY_CONFIG` を渡す（検証と E2E のジョブには渡さない）。
- アンケートの登録・状態確認・公開切り替え・除去は専用 CLI だけで行う。例: `npm run survey -- add --file <一時ファイル> --env develop [--dry-run]`、`npm run survey -- status --env production`、`npm run survey -- publish <ID> --env production [--no-deploy] [--dry-run]`、`npm run survey -- unpublish <ID> --env develop [--no-deploy] [--dry-run]`、`npm run survey -- prune --env production [--dry-run]`、`npm run survey -- remove <ID> --env develop [--dry-run]`。状態確認は指定環境の設定と目録を合わせた表全体で、設定だけ・目録だけにある記録も表示する。それ以外は固定の 1 行を返す。
- 公開切り替え後の再配備には専用変数 `SURVEY_DEPLOY_TOKEN` を使える。対象リポジトリだけに制限した fine-grained PAT を使い、権限は `Actions: Read and write` と `Contents: Read` に限る。非公開リポジトリでも使える。環境変数が未設定で `.dev.vars` にも非空のトークンがないときだけ `gh` で起動し、トークンを選んだ状態で認証に失敗しても `gh` へ切り替えない。設定の読み書き・削除には別途 `gh` の認証が必要である。`GITHUB_TOKEN`・`GH_TOKEN` は代用せず、作業ブランチの作成・切り替え・push も不要。配備の完了は運用者が GitHub Actions で確認する。

  `Contents: Read` は本番の配備先を選ぶためのブランチ参照とコミット日時の取得に必要である。`Actions: Read and write` は特定の workflow だけに権限を制限することを保証しない。非公開リポジトリでも使える。値は出力・エラー・会話・下書き・結果に含めず、`.dev.vars` を見せるよう求めない。例には `TOKEN_PLACEHOLDER` だけを使う。

  認証元は環境変数 `SURVEY_DEPLOY_TOKEN`、この作業ツリー直下の `.dev.vars` の同名行、未設定（`gh`）の順。空の環境変数は設定済みとして扱い、トークン認証が必要な場合は認証失敗となり、ファイルや `gh` に切り替えない。環境変数の有無にかかわらずファイル行を検証する。ファイルの空行・行なし・ファイルなしはトークン未設定だが、空行は存在する行なので自動保存で上書きしない。重複行や不正な引用符・値は、値を含まない固定の `error: invalid` で変更前に失敗する。

  環境変数由来のトークンを保存するのは、対象行がなく、実際の token route で起動要求が HTTP 204 で受理された場合だけ。`--dry-run`・`--no-deploy`・`gh` route・拒否や失敗では保存しない。ブランチ一覧の取得成功、保存可否の事前確認、配備完了は保存条件ではない。既存行は同じ値・異なる値・空値のいずれでも自動変更しない。保存先は実行した作業ツリーの gitignore 対象 `.dev.vars` のみで、作業ツリー間では共有しない。PAT の平文保存リスクを受け入れる方式である。新規ファイルは `0600`、既存ファイルの権限は広げず、ほかの行は変更しない。保存を止めるには行を削除し、差し替えるには行を編集する（環境変数が設定されていればそちらが優先）。行を消しても PAT は失効しない。ローテーションは GitHub で旧 PAT を失効して再発行し、行または環境変数を更新する。

  保存成功時は stderr に `再配備トークンを .dev.vars に記録しました。` とだけ表示する。操作と起動要求の成功後に保存だけ失敗した場合、操作は完了済みなので再実行せず、権限と対象行を確認して手動設定する。失敗通知は値を含まない固定の `error: unavailable: 操作と再配備の起動要求は完了しましたが、再配備トークンを .dev.vars に記録できません。書き込み権限と対象行を確認し、必要なら SURVEY_DEPLOY_TOKEN を手動で設定してください。保存のための再配備は不要です。`。

  `npm run sync:github` はこのトークンを GitHub Variables・Secrets や Worker secrets に登録せず、未管理として警告もしない。これは同期対象になる Cloudflare アカウント ID とは異なる。設定操作には引き続き `gh` 認証が必要。

  ```sh
  SURVEY_DEPLOY_TOKEN=TOKEN_PLACEHOLDER npm run survey -- publish ID_PLACEHOLDER --env production
  ```

- Cloudflare アカウントは、環境変数 `CLOUDFLARE_ACCOUNT_ID`、実行した作業ツリー直下の `.dev.vars`、`wrangler` の単一候補、対話での選択の順に決まる。複数候補があるのに非対話で選べない場合は `error: unavailable` となるため、環境変数または `.dev.vars` の `CLOUDFLARE_ACCOUNT_ID` で指定する。対話で選んだ ID だけを、操作成功後に実行した作業ツリーの `.dev.vars` へ記録する。`--dry-run` は質問と検証を行うが記録しない。新規ファイルは `0600` で作成し、既存ファイルの権限を広げず、対象行以外は変更しない。`npm run sync:github` は記録した ID を CI 用 GitHub Secrets へ同期する。CLI 自身は GitHub へ登録しない。

  Cloudflare アカウント ID 自体は秘密ではないが、同じファイルや出力に含まれる認証情報は表示・共有しない。

- CLI は外部コマンドのエラー本文を出さない。`wrangler` のログイン先に Cloudflare アカウントが複数あり、非対話で選べない場合は `error: unavailable` になる。シェルの環境変数 `CLOUDFLARE_ACCOUNT_ID`（Cloudflare ダッシュボードのアカウント ID）または実行した作業ツリーの `.dev.vars` で指定する。例: `CLOUDFLARE_ACCOUNT_ID=<アカウントID> npm run survey -- status --env develop`。
- 新規登録の識別子は UUID として CLI が自動発行するため、下書きに手入力しない。アンケート全体の題・説明はなく、質問の題・選択肢と締切日だけを登録する。締切日は実在する `YYYY-MM-DD` で指定し、日本時間 0 時を表す。
- 次の新規登録は、指定環境の設定にあるすべての ID が同じ環境の目録に記録されるまで拒否する。開始前のアンケートも対象で、設定に残る集計済みの過去分は対象外。拒否時は `error: refused: この環境に未集計のアンケートがあります。集計を待つか、開始前なら remove、開催中なら締切を前倒しして配備し、集計を待ってください。` の 1 行だけを返す。未集計の環境へ設定を配備し、日次集計を待ってから同じ環境の `status` で確認する。目録の取得失敗は認証・接続・形式の問題を直して再実行する。
- 既存アンケートは `status --env <環境>` に表示された ID を下書きに入れて更新する。開催中は締切を前倒しし、指定環境へ設定を配備して日次集計を待つ。前倒しできない場合は `error: refused: 前倒しできません。自然な終了と集計を待ってください。` を返す。手順は `.claude/skills/survey-run/SKILL.md`（Codex は `.agents/skills/survey-run/`）。
- 日次集計が繰り返し失敗した場合、develop 用 R2 バケット `skyshare-survey-results-develop` が先に作成済みであることを確認する。運用者は R2 の結果本体と目録を退避してから直接調査・修正する。本体の形式不正、目録との内容不一致、目録が `result` を示すのに本体が無い状態を確認する。修正後は共有スキーマ（`src/lib/survey/results/schema.ts`）で検証し、本体と目録が一致することを確かめてから集計を再実行する。最後に `status --env production` と `status --env develop` で復旧を確認する。強制して処理を進める CLI 指定はない。

## 4. 品質

### 4.1 E2E（Playwright）

```sh
npm run test:e2e                      # scripts/e2e/run-e2e.mjs: 開発サーバーの起動 → Playwright → 後始末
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

### 4.2 実アカウントのテスト（live・任意）

実 Bluesky（PDS）との契約（セッションの作成、ハンドルの解決、プロフィールの取得）を、検証用アカウントで確かめる。**開発者がローカルで任意に実行する。CI・pre-push・`npm run test:all` には含めない。** 読み取り専用で、投稿などは作らない。

1. 検証専用のアカウントを用意する（本番のアカウントは使わない）。
2. 非秘密の値を `config/live.json` に書く（雛形は `config/live.example.json`。`identifier` がハンドル、`service` は省略可）。
3. アプリパスワードを `.dev.vars` の `SKYSHARE_E2E_APP_PASSWORD` に書く（雛形は `config/.dev.vars.template`）。`.env` 系のファイルは使わない。
4. 実行する。

```sh
npm run test:live
```

設定が無いとき、テストは全てスキップされ（理由を表示）、終了コードは 0 になる。

### 4.3 多言語対応（i18n）

表示言語は日本語（`ja`）と英語（`en`）。設定画面の「表示言語」で選ぶ。選択は localStorage の `uiLocale` に保存され、未選択時はブラウザの言語（`navigator.languages`）を使い、一致しなければ日本語になる。仕様は `.kiro/specs/i18n/`。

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

配備（`release/**`・`develop` への push、手動実行の deploy）の前に、運用者が GitHub の Variables・Secrets を手元の値に合わせる。push では自動で登録されないため、この手順を省くと古い値で配備される。

```sh
npm run sync:github -- --dry-run   # 登録する名前だけを表示する（値は表示しない）
npm run sync:github                # GitHub の Variables・Secrets に登録する（値が変わったものだけ）
gh variable list -R <owner>/<repo> # 登録できたか確認する
```

- `config/production.json` と `.dev.vars` の値を登録する。値の無い Secret は登録しない（既存の値は消えない）。
- 書き込み権限が無いときは、登録はスキップされる（エラーにはならない）。

- プライバシーポリシーの最終改定日（`PUBLIC_PRIVACY_REVISED_AT`）は、main へのリリース時に登録する。制定日は持たない。公開前の本文の変更は改定として扱わない。公開後に本文を変えたら、最終改定日を更新する。

### 5.1 ブランチと配備

| ブランチ     | 配備先の Worker                         | ドメイン                   | 用途                                   |
| ------------ | --------------------------------------- | -------------------------- | -------------------------------------- |
| `release/**` | `skyshare`（本番）                      | `<SITE_HOST>`              | 本番。ブランチ別のプレビューは作らない |
| `develop`    | `skyshare-develop`                      | `develop.<SITE_HOST>`      | Cron を含む確認用の環境                |
| `dev/**`     | `skyshare-develop` の Preview（`XXXX`） | `XXXX.develop.<SITE_HOST>` | ブランチごとの確認（Cron は動かない）  |
| `main`       | 配備しない                              | —                          | 公開の基準。直接の作業をしない         |

- `release/**` と `develop` への push で `.github/workflows/deploy.yaml` が起動し、テスト・型検査・E2E を通った場合だけ配備する。手動実行（Actions → deploy → Run workflow）は既定で `dry_run`（ビルドと `wrangler deploy --dry-run` のみ）になる。
- `release/**` の配備は `production`、`develop` ブランチの配備は `develop` の環境の設定を使う。
- `publish`・`unpublish` は可視フラグを切り替えた後に画面へ反映するため、再配備を起動する。手動起動は `gh workflow run deploy.yaml --ref <ブランチ> -f dry_run=false`。本番は最新の `release/**` ブランチ、develop は `develop` を指定する。CLI は配備の完了を確認しないため、運用者が完了を確認する。
- CLI では環境変数 `SURVEY_DEPLOY_TOKEN` に専用トークンを設定して再配備を起動できる。対象リポジトリに限定した fine-grained PAT に `Actions: Read and write` と `Contents: Read` だけを許可する。非公開リポジトリでも利用できる。設定例は次のとおり。

  ```sh
  SURVEY_DEPLOY_TOKEN=TOKEN_PLACEHOLDER
  ```

  環境変数が未設定で `.dev.vars` にも非空のトークンがないときだけ `gh` を使い、トークンを選んだ状態での認証失敗では切り替えない。設定操作には別途 `gh` の認証が必要である。`GITHUB_TOKEN`・`GH_TOKEN` は代用しない。作業ブランチの作成・切り替え・push は不要で、配備の完了は運用者が GitHub Actions で確認する。

  `Contents: Read` は本番の配備先を選ぶ参照とコミット日時の取得に必要である。Actions 権限は特定の workflow だけに権限を制限することを保証しない。トークンの保存・優先順位・rotation と出力の扱いは 3.2 の規則に従う。アカウント ID 自体は秘密ではないが、併せて扱う認証情報を表示しない。

- `dev/**` への push で `.github/workflows/preview.yaml` が develop 用の Worker の Preview を作る（`wrangler preview`。ブランチ名は 54 文字以内で、XXXX は 50 文字以内。develop が一度配備済みであること）。同じブランチへ再 push しても URL は変わらない。
- `dev/**` のプレビューは `develop` の環境の設定を使う。
- ブランチと配備先の Worker・ドメインの対応の正本は `.branch-release-workflow.json` の `deploy.targets` と `preview`（5.3）。この表はその写しで、変えるときは宣言を先に直す。
- `release/**` はすべて同じ本番の Worker・D1・R2 に配備するため、配備は直列化している。古いリリースへの再 push で本番を巻き戻さないよう、新しい名前でリリースを切る。本番へのリリースは明示的な依頼に基づいて行う。
- `wrangler preview` では Cron が動かない。予約の自動投稿は develop 環境（`https://develop.<SITE_HOST>`）で確認する。D1・R2 は本番と別なので、本番の予約には触れない。

### 5.2 CI の流れ（deploy.yaml）

1. 先に配備先を決める `resolve`、テストと型検査の `verify`、E2E の `e2e`、共有設定を調べる `survey-config-guard` が動く。`resolve` は `release/**` を `production`、`develop` を `develop` とし、それ以外は配備先なしにする。門番は環境の設定を使わず、リポジトリまたは組織の変数に `SURVEY_CONFIG` が残っていれば失敗する。これらがすべて成功し、配備先がある場合だけ、同じ名前の GitHub Environment を使う `deploy` に進む。
2. 宣言の `deploy.brwSource`（`nekono-dev/branch-release-workflow` の `main`）から BRW を取得する。
3. `brw render-wrangler --target <配備先> --write` が、`config/wrangler.template.jsonc` から `wrangler.jsonc` を作る。BRW は宣言どおりに Worker 名（`skyshare` / `skyshare-develop`）・独自ドメイン（`<SITE_HOST>` / `develop.<SITE_HOST>`。develop はプレビュー用に `previews_enabled`）・`workers_dev` / `preview_urls` を書く。続けて renderHook の `scripts/config/render-deploy-config.mjs` が、GitHub の Variables から `config/production.json` と vars・develop 用の D1・R2（名前と ID）・`_legacy/frontend/.env.production` を加える。必須の値が無ければ異常終了する（誤配備の防止）。
4. ビルドする。対象の GitHub Environment の `SURVEY_CONFIG` だけをビルドに渡す（`release/**` は `production`、`develop` は `develop`）。ビルドには設定生成と、結果ページ用に R2 から公開済みの統計を読む処理も含む。
5. `npx wrangler deploy --dry-run` で Cloudflare への配備を検証する。手動実行で `dry_run` が `true` の場合は、ここまでで終了し、D1 マイグレーション・Worker の配備・シークレット登録は行わない。
6. D1 のマイグレーション（`migrations/`）を、その D1 に適用する。プレビューは develop の D1 を使うため、スキーマを変えるブランチは develop へ取り込んでから確認する。手動実行では `dry_run` が `false` のときだけ適用する。
7. Worker を配備する。push では実行し、手動実行では `dry_run` が `false` のときだけ実行する。
8. `scripts/secrets/ensure-worker-secrets.mjs` が、未登録の Worker のシークレットだけを生成して登録する（6.4）。push と `dry_run` が `false` の手動実行で動き、登録済みの値は上書きしない。

ローカルでマイグレーションを試すには `npx wrangler d1 migrations apply DB --local` を実行する（`.dev.vars` の鍵は `npm run setup:local` が作る）。マイグレーションは、`release/**` 以外のブランチ（develop・main・dev/*）では `migrations/0001_initial.sql` だけにする。develop と main は運用の追加を考慮せず、始めの状態から構築できるようにしておく。構造を変えるときは `0001` を直接編集し、develop の D1（とプレビューが使う同じ D1）を作り直す。`0002` 以降を積んでよいのは `release/**` だけで、develop・main へは持ち込まない（`scripts/git/check-migrations.mjs`、`npm run test:migrations` が、コミット前・`test:all`・CI の `e2e` で検査する）。本番の D1 は未作成で、初回の `release/*` は空の DB へ `0001` を適用する。過去の分割マイグレーションや編集前の `0001` を適用した DB は、新規 DB に作り直してから適用する。

### 5.3 ブランチ宣言と BRW（branch-release-workflow）

- 導入は Claude Code だけが対象で、セッションの開始時に自動で行う（1 の 4）。`.claude/settings.json` の宣言（`extraKnownMarketplaces` の `nekono-dev`、`enabledPlugins` の `branch-release-workflow@nekono-dev`）に従い、無いものだけをプロジェクトのスコープで導入する。端末に BRW の clone は置かない。既存の登録やプラグインを外す操作はしない。
- 宣言の正本は `.branch-release-workflow.json`（リポジトリのルート）。`.claude/branch-release-workflow.json` は正本へのシンボリックリンク（旧パスを読む利用者向け）。内容を二重に持たない。
- 宣言の `deploy` が、配備先ごとのブランチ・Worker 名・独自ドメインを決める。ドメインは `${SITE_HOST}`（GitHub の Variables）で参照し、宣言に運用者のドメインを書かない。`preview.target` が develop なので、Preview は develop の Worker に作られ、URL は `preview.urlTemplate`（`https://{alias}.develop.${SITE_HOST}`）になる。手元の `brw url` は GitHub の Variables から `SITE_HOST` を読む（`gh` のログインが要る）。
- CI 用の BRW の取得元は宣言の `deploy.brwSource`（リポジトリと `ref`）。CI は実行のたびに、その `ref` の最新コミットを取得する。
- `deploy.yaml`・`preview.yaml` は、BRW の雛形（`brw gen-workflow deploy` / `preview`）を土台に、skyshare 固有の手順を加えたもの。宣言を変えたら `brw check` で workflow との食い違いを確かめる。
- 共有 skill を更新したら、取得元（`nekono-dev/claude-plugins`）へ反映する。次のセッションの開始時に、プラグインの更新が試される。
- 作業ブランチの作成・続き・片付けは skill `branch-release-workflow` に従う（作業ブランチへの push は許可を求めない。worktree はマージか PR の後に片付ける）。

- worktree は push では片付けず、`develop` へのマージ後（または `main` への PR 作成後）に `brw finish` で片付ける。

### 5.4 main への取り込み前のアンケート除去

main へのマージまたは取り込み（PR の作成を含む）を依頼されたら、本番の取り込み前に `npm run survey -- prune --env production --dry-run` で対象を確認し、`npm run survey -- prune --env production` で除去して結果の 1 行を報告する（手順は `.claude/skills/survey-run/SKILL.md`。Codex は `.agents/skills/survey-run/`）。`prune` は指定環境の目録に記録がある終了済みアンケートだけを、その環境の設定から除く。指定環境の目録に記録がない項目は残り、開始前・開催中のアンケートも除去しない。`remove <ID> --env <環境>` は個別の除去で、開始前は除去でき、開催中は拒否され、終了済みは指定環境の目録に記録があるときだけ除去できる。develop の設定の除去は本番の取り込みと独立している。

除去は、終了の翌日以降（日次の枠が 1 回以上動いた後）に行う。除去の前に、Worker の日次の記録（Cloudflare のログ）に、アンケートの回答の削除の失敗が出ていないことを確かめる。これは削除の失敗に早く気づくための補助で、除去の安全性の前提ではない（設定から外れた終了済みの識別子の残存回答は、翌日以降の日次の枠が片付ける）。除去後に設定が空なら、指定した環境の `SURVEY_CONFIG` 変数を削除する。

未集計で `kept` または拒否になった場合は、未集計と表示された環境へその環境の設定を配備し、翌日の日次集計を待ってから同じ環境の `status --env <環境>` で確認する。目録の取得失敗は認証・接続・形式を直して再実行する。除去には運用者のローカル認証済み CLI を使い、CI に変数の書き込み権限は与えない。除去に失敗したとき、または対象を確認できず保持したときは、その結果を利用者に伝える。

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

再配備用の `SURVEY_DEPLOY_TOKEN` は GitHub Variables・Secrets や Worker secrets に登録しない。`npm run sync:github` はこの値を同期せず、未管理変数として警告もしない。`.dev.vars` に保存する場合の優先順位・条件・平文保存リスクは 3.2 のとおり。アカウント ID は同期対象であり、トークンとは異なる。

Worker・D1・R2 の名前は固定（6.5）。D1 は `database_id` をリポジトリに書かず名前で解決する（develop の配備は、生成する設定に名前から引いた ID を入れる。D1 を作り直しても、古い ID を引き継がない）。プライバシーポリシーの本文（`src/lib/i18n/messages/*/privacy.ts`）は実装に合わせて書いてあるため、実装を変えたら本文も見直す。lexicon の NSID（`dev.nekono.skyshare.*`）は、運用者が違っても Entry を相互に読めるよう変えない。

#### 6.2.1 アンケートの設定（環境ごとの変数）

アンケートの設定 `SURVEY_CONFIG` は GitHub Environments の変数として環境ごとに管理する。`production` は `release/**`、`develop` は `develop` と `dev/**` の配備ブランチに制限する。`release/**` のビルドは `production`、`develop` と `dev/**` のプレビューは `develop` の設定を使う。環境作成と変数の登録は、運用者が手元で認証済みの `gh` を使って行う。

登録・状態確認・公開状態の変更・除去には専用 CLI（`npm run survey -- ... --env <環境>`）を使う。設定や公開状態を CLI 以外で直接変更しない。例外は、この移行時の production への設定登録、develop の旧データ削除、共有設定の削除である。環境の設定値は秘密ではなく、通常のビルドログの `Run build` ステップの `env:` 見出しに表示される。門番は値を出力せず、共有設定がある場合は次の固定文だけを出してビルドと配備を止める。

```text
error: shared-config: リポジトリ（または組織）の変数 SURVEY_CONFIG が残っています。削除してください（DEVELOP.md 6.2.1）
```

共有設定は環境が無いジョブからも見え、対象環境の変数が無いときビルドへ渡る可能性がある。そのため新しい配備の仕組みはビルド前に門番で検出して停止する。共有設定を残さず、リポジトリ変数と参照できる組織の同名変数を削除する。

共有設定からの移行は次の順に行う（2026-11-19 にすべて実施済み）。production への登録と一致確認、develop 環境の作成・ブランチ制限が共有設定削除の前提である。環境の設定がまだ無い状態では共有設定がどのジョブにも見えるため、削除より先に設定を production に置かなければ本番の設定を失うおそれがある。develop 環境も先に作成して制限し、取り込み後の最初のプレビューが誤った環境を自動作成しないようにする。

1. **(a) 設定の退避（実施済み）**: 現在の設定を権限を絞ったリポジトリ外の一時ファイルへ退避する。本文を端末やコマンド出力に表示せず、退避後の確認にも本文を出さない。
2. **(b) production 環境の作成（実施済み）**: 環境を作り、配備ブランチを `release/**` に制限する。
3. **(c) production 登録と develop 環境の作成（実施済み）**: 退避した設定を production の `SURVEY_CONFIG` に登録し、削除前に旧リポジトリ変数との一致をハッシュで確認する。本文やハッシュの実値は記録しない。続けて develop 環境を作成し、配備ブランチを `develop`・`dev/**` に制限する。production の設定は最初のリリースから使う。本番にはアンケート機能をまだ配備していない。
4. **(d) 共有設定の削除、develop の再配備と旧データ確認、新しい実装の develop への取り込み（実施済み。取り込みは 2026-11-19 の #137）**: リポジトリの共有変数を削除し、このリポジトリから参照できる組織の同名変数も無いことを確かめる。続けて旧ワークフローで develop を手動再配備し、設定なしで成功することを確認する。再配備後、develop の環境設定が残っていれば削除し、`skyshare-survey-results-develop` の旧データを確認する。本番の設定と `skyshare-survey-results` には触れない。
   - wrangler にオブジェクト一覧機能はない。R2 の目録と退避した設定の識別子の和集合から対象を導く。キーは目録が `index.json`、結果が `surveys/<id>.json`、可視フラグが `visibility/<id>.json`。目録が無い場合も退避設定の識別子を確認し、識別子と対象を照合してから目録を削除する。対象オブジェクトは `wrangler r2 object delete <bucket>/<key> --remote` で削除し、取りこぼしがないか Cloudflare ダッシュボードの画面でも確認する。今回の確認では目録がなく、設定の識別子に対応する結果・可視フラグもなかったため、削除対象はなかった。
   - 上の再配備・旧データ確認までを、新しい門番付きワークフローと CLI の develop への取り込み前に行った（実施済み）。続けて、これらの実装を develop に取り込んだ（2026-11-19、#137）。共有設定の削除後から取り込みまでは develop にアンケート機能が載らないが、共有設定によってビルドが停止するのを避けられる。
5. **(e) 取り込み後の状態確認と退避削除（実施済み。2026-11-19 に #137 の取り込み後、`status --env production` で移行したアンケート 1 件、`status --env develop` で `no surveys` を確認し、退避ファイルを削除した）**: 新しい実装の取り込み後、`npm run survey -- status --env production` で移行したアンケートが表示され、`npm run survey -- status --env develop` で `no surveys` となることを確認する。その後に退避ファイルを削除する。結果が食い違う場合は環境の設定と develop の削除対象を調べる。本番の復旧が必要なら退避から production へ戻し、共有設定は復活させない。退避削除後、develop に `npm run survey -- add --file <下書きファイル> --env develop` でサンプルを登録し、`survey-operations` 4.2 の実機確認を行う。

環境未作成時の書き込みは、何も変更せず次の固定文で失敗する。

```text
error: no-environment: GitHub の環境が未作成か、権限が足りません。DEVELOP.md 6.2.1 の手順で環境を作り、gh auth status で権限を確かめてください
```

環境が未作成なら GitHub で環境を作成し、上記の配備ブランチ制限を設定する。環境と制限を確認したうえで `gh auth status` を実行し、認証と権限を確かめて再実行する。リリース時に権限不足時の応答と実際の `release/**` との一致を確認する。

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

### 6.5 D1・R2（予約投稿）

予約投稿は D1・R2・Cron Trigger を使う（無料枠の範囲）。初回の配備の前に、本番用と develop 用を作る。プレビューは develop 用を共用する。

```sh
npx wrangler d1 create skyshare # database_id の登録は不要（名前で解決する）
npx wrangler d1 create skyshare-develop
for b in skyshare-schedule-images skyshare-schedule-images-develop; do
  npx wrangler r2 bucket create "$b"
  npx wrangler r2 bucket lifecycle add "$b" expire-15d --expire-days 15 -y # 削除漏れの画像を自動で消す（予約は14日後まで）
done
```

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

### 6.6 OAuth（予約と Bluesky ログイン）

- ログインと予約の許可は、同じ Bluesky の OAuth クライアントで得る。クライアントのメタデータは `/oauth/client-metadata.json`（client_id）と `/oauth/jwks.json`（公開鍵）で公開し、戻り先は `/oauth/callback/`。Bluesky の認可サーバーがこれらを取りに来るため、本番とプレビューには公開された https の配信元が要る。
- シークレットの名前は `OAUTH_CLIENT_KEY`。鍵を替えると `kid` が変わり、古い鍵で得た認可は更新できなくなるため、利用者は設定で許可し直す。
- OAuth でログインできるのは、Bluesky がホスティングするアカウント（bsky.social など）だけ。それ以外のアカウントと、旧形式の投稿の削除は、アプリパスワードでログインする。
- ローカル（`npm run dev`）では、配信元がループバック（`localhost`）のため、開発用の公開クライアント（`http://localhost?...`）として振る舞い、秘密鍵を使わない。戻り先は `http://127.0.0.1:4322/oauth/callback/` に限られるため、`scripts/dev/oauth-loopback-forwarder.ts` が `127.0.0.1:4322` で受けて `https://localhost:4321` へ転送する。ブラウザでは `https://localhost:4321` を開く（cookie がホストごとのため）。

### 6.7 不具合の報告・機能の提案（GitHub Issue）

設定のページの「不具合の報告・新機能の提案」（`/feedback/`）は、送られた内容を公開の Issue として登録する。登録先は、ビルド時の `GITHUB_REPOSITORY`（手元では `git remote get-url origin`）で決まる。

1. GitHub の Settings → Developer settings → Fine-grained personal access tokens で、トークンを作る。Repository access は登録先のリポジトリだけ、Permissions は **Issues: Read and write** だけにする。
2. 登録先のリポジトリに、ラベル `bug` と `enhancement` があることを確かめる（GitHub の既定のラベル）。
3. トークンを `.dev.vars` の `FEEDBACK_GITHUB_TOKEN` に書き、`npm run sync:github -- --worker` で本番・develop・プレビューの Worker に登録する（`--worker` を付けたときだけ登録する）。

未登録の間は、送信すると「受け付けを停止しています」と表示される。送信の回数は Rate Limiting（`config/wrangler.template.jsonc` の `ratelimits`）で、アカウントごとに 60 秒に 1 件。トークンには期限があり、切れると送信が失敗するため、新しいトークンで上の 3 つをやり直す。ローカルで試すと実際に Issue が作られるため、試験用のリポジトリで試す。

### 6.8 初回の配備

1. `release/XXX` を作って push し本番へ、`develop` に push して develop 環境へ配備する（Actions → deploy → Run workflow で `dry_run` を外して実行してもよい）。
2. develop を 1 回配備した後に 6.7 の登録を行う。以降、`dev/XXXX` への push でプレビューが作られる。

### 6.9 push では登録しない（決定 2026-10-31）

`.githooks/pre-push` はテストだけを実行する。GitHub の Variables・Secrets への登録は、運用者が `npm run sync:github` を手動で実行する（「5.0 デプロイ前の準備」）。
