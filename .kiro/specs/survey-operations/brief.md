# Brief: survey-operations

## Problem

アンケートの運用（登録・状態確認・期限切れの除去）は、現行の CLI（`hack/survey-cli`、`npm run survey`）と `survey-run` skill に分かれている。結果の公表が加わると、公開の切り替えが要り、さらに「回答の削除は Worker が行う」ため、現行の除去の判定（D1 の行の有無）が意味を失う。運用者が状態を一目で把握し、安全に操作できる体系に見直す必要がある。

## Current State

- CLI: `hack/survey-cli/{cli,config,lifecycle,remote}.ts`。コマンドは `add --file <パス> [--dry-run]`・`status`・`prune [--dry-run]`。`--repo owner/repo` を取る。出力は固定の 1 行。
- 設定の置き場: GitHub のリポジトリ変数 `SURVEY_CONFIG`（`gh variable`）。CI が配備の前に静的ファイル `public/surveys/index.json` を生成する（`npm run survey:render`）。CI に変数の書き込み権限は与えない。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は `SURVEY_CONFIG` を GitHub Environments の `production`・`develop` の環境ごとの変数に置き、六つのコマンドすべてで `--env` を必須とする。リポジトリ変数の共有設定は門番が拒否する。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`・`design.md` に従う。
- 段階: `upcoming`・`active`・`retained`・`expired`（`lifecycle.ts`）。除去は `expired` かつ D1 の本番・develop の 2 表に行が無いものだけ（`remote.ts` が wrangler で SELECT）。
- 手順: `.claude/skills/survey-run/SKILL.md`（聞き取り・翻訳・確認・登録・状態・除去）。`docs/DEVELOP.md` の 3.2 と main への取り込み前の `prune` の手順（243 行付近）。

## Desired Outcome

- コマンドは平坦にそろえる（ユーザーの決定 2026-11-12）: `add`・`status`・`publish <id>`・`unpublish <id>`・`prune`・`remove <id>`。
- `status` は設定の状態と R2 の状態を 1 つの表にし、アンケートごとに 1 つの段階を示す: `upcoming`（開始前）→ `active`（開催中）→ `closed`（終了・集計待ち）→ `empty`（回答 0 件）・`hidden`（集計済み・非公開）→ `published`（公開中）。回答 0 件で削除済みのものの段階名は設計で決める。
- 新規登録は UUID v4 を自動発行し、同時に開催できるアンケートを 1 つに制限する。開始前も次の新規登録を止め、設定に残る集計済みの過去分は妨げない。
- 締切は実在する日付だけを受け付け、日本時間 0 時に変換する。
- `publish`・`unpublish` は R2 の統計ファイルの可視フラグを書き換え、続けて対象環境の配備を起動する（`gh workflow run`。結果ページが静的生成のため、反映に再配備が要る。ユーザーの決定 2026-11-12）。集計前（`closed` 以前）のものは拒否する。
- 配備の起動: `--env develop` は `deploy.yaml` を `develop` ブランチで、`--env production` は最新の `release/*` ブランチで起動し、`dry_run` を偽にして渡す。起動は運用者のローカル認証の `gh` で行い、CI に追加の権限を与えない。対象の `release/*` の決め方（最新の判定）と、配備を起動しない指定（`--no-deploy`）の要否は設計で決める。
- `status` は、可視フラグの状態に加えて、公開の反映が配備待ちかを示せるか設計で決める。
- `prune` は、終了済みで本番・develop 両方の目録に識別子があるアンケートだけを `SURVEY_CONFIG` から除去する。D1 の行は確認しない。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は `prune --env <環境>` が指定環境の設定と目録だけで除去を判断し、指定環境の設定だけを更新する。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`・`design.md` に従う。
- `remove <id>` は開始前の取り下げに使う。開催中は拒否し、強制指定は持たない。終了済みは両環境の目録に識別子があるときだけ除去する。開催中の取り下げは締切の前倒し、両環境への配備、日次集計、両環境での状態確認の後に行う。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は `remove <id> --env <環境>` が指定環境の設定と目録だけで除去を判断し、指定環境の設定だけを更新する。開催中は指定環境で締切を前倒しして配備し、日次集計後に同じ環境の状態を確認してから除去する。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`・`design.md` に従う。
- `status`・`publish`・`unpublish` は `--env production|develop` を必須にする（プレビューは develop と共用）。`prune`・`remove` は `--env` を取らず両環境の目録を読む。`add` は環境を分けない。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は六つのコマンドすべてで `--env production` または `--env develop` が必須で、設定・登録可否・除去判断は指定環境だけで完結する。共有設定は門番が拒否する。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`・`design.md` に従う。
- `survey-run` skill と `docs/DEVELOP.md` の手順を新しい体系に合わせる。

## Approach

現行の CLI の構造（引数の検証 → 設定の取得 → 変換 → 比較 → 反映、`status` は表全体・その他は固定の 1 行、秘密や設定本文を出さない）を保ち、R2 の読み書き（`wrangler r2 object` など）の部品を `remote.ts` に足す。段階の判定は純粋関数（時刻と R2 の状態を引数に取る）にする。`prune` の判定を D1 の行から R2 の集計の有無に置き換える。

## Scope

- **In**: コマンド体系（add・status・publish・unpublish・prune・remove）、`status` の段階の定義と表示、R2 の読み書きの部品、`--env` の扱い、`survey-run` skill の更新、`docs/DEVELOP.md` の手順の更新、CLI の置き場の判断（現在の `hack/survey-cli` のままか）、出力の固定と秘密の非表示の規則の維持。
- **Out**: 集計・統計ファイルの形式・Worker の削除（`survey-results-aggregation`）、API・画面（`survey-results-public`）、アンケートの定義の形式（`surveys`）、`survey:render`（設定の静的ファイルの生成）。

## Boundary Candidates

- コマンドの解析と出力（`cli.ts`）
- 設定の操作（`config.ts`: add・remove・prune の変換）
- 段階の判定（`lifecycle.ts`: 設定の期間と R2 の状態から決める純粋関数）
- 外部の操作（`remote.ts`: gh による変数、wrangler による R2）
- 運用の手順書（skill・DEVELOP.md）

## Out of Boundary

- 統計ファイルの形式・集計・削除
- 結果の閲覧の画面

## Upstream / Downstream

- **Upstream**: `survey-results-aggregation`（統計ファイルの形式・R2 のオブジェクトの構成・可視フラグ）、`surveys`（設定の形式 `SurveyConfigSchema`）。
- **Downstream**: なし（運用者と `survey-run` skill が使う）。

## Existing Spec Touchpoints

- **Extends**: `ops-tooling-layout`（`hack/` と `scripts/` の置き方）、`develop-docs`（DEVELOP.md の手順）。
- **Adjacent**: `ops-config-secrets`（設定と秘密の扱い）。

## Constraints

- `status` は複数行の表全体を返し、それ以外は固定の 1 行だけを返す。設定本文・回答・認証情報・外部コマンドの標準エラーを出さない。
- CI に変数の書き込み権限を与えない。変更はすべて運用者のローカルの認証済みの CLI で行う。
- 公開の切り替えは本番を意図せず操作しないよう、`--env` を省略させない。
- `prune`・`remove` は `--env` を取らず、常に本番と develop の両方の目録を読む。`status`・`publish`・`unpublish` は `--env` 必須のままとする。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は六つのコマンドすべてで `--env production` または `--env develop` が必須で、`prune`・`remove` も指定環境の設定と目録だけで除去を判断する（両方の目録を読まない）。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`（2.x・5.x）に従う。
- 新規登録の識別子は CLI が `node:crypto` の `randomUUID()` で UUID v4 を発行する。月ごとの連番、運用者が指定する新規識別子、内容が同じ下書きから既存識別子を探す方法は使わない。下書きに識別子があれば、設定にあるアンケートの更新だけに使い、無ければ `error: not-found` で何も変更しない。
- 同時に開催できるアンケートは 1 つだけ。新規登録は、設定にあるすべての識別子が本番・develop 両方の目録に記録されるまで拒否する。開始前のものも対象だが、設定に残る集計済みの過去分は妨げない。D1 には問い合わせない。目録の無いキーは空として扱い、取得失敗・形式不正は dry-run を含め登録を失敗させる。
- 拒否時は `error: refused: 未集計のアンケートがあります。集計を待つか、開始前なら remove、開催中なら締切を前倒しして両環境へ配備し、集計を待ってください。` の 1 行だけを返す。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は登録可否を指定環境の目録だけで判断し、拒否文は `.kiro/specs/archives/survey-env-config/requirements.md` の要件 4.4 に従う。
- 締切は実在する `YYYY-MM-DD` の日付だけを受け付け、日本時間の 0 時を示す ISO 8601 に変換して保存する。新規は登録時刻より後、更新は元の開始日時より後でなければならない。集計は日次のままとする。
- 開催中の `remove` は拒否し、強制指定は設けない。開催中は同じ識別子の `add` 更新で締切だけを前倒しする。前倒し先は元の開始日時より後で最も早い日本時間 0 時とし、その日時が現在の締切以後で前倒しにならない場合（1 日だけのアンケートや当日開始など）は `error: refused: 前倒しできません。自然な終了と集計を待ってください。` と固定の 1 行で拒否する。更新設定を両環境へ配備し、日次集計を待ち、両環境の `status --env` で `empty`・`hidden`・`published` のいずれかを確認してから `remove` または `prune` する。除去時にも両方の目録を読み直す。設定更新だけでは配備済みの受付は止まらない。終了済みの再開と、いずれかの環境で集計済みのアンケートの締切変更は拒否する。集計済みは識別子の有無だけで判定し、期間の一致を条件にしない。
  > 2026-11-18 追補: survey-env-config が置き換え。締切の日付の受理条件と前倒し不能時の固定文は維持する。締切前倒し後の配備・集計・状態確認・除去は指定環境だけで行い、集計済みの判定も指定環境の目録だけを使う。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`・`design.md` に従う。
- 既存の `survey-run` の運用の規則（日本語のみの入力・確認前に登録しない・一時ファイルの削除）を保つ。ただし、アンケート全体の題・説明は設定の形式から廃止される（`surveys` の更新）ため、聞き取りと確認表から「タイトル・説明」を外し、質問ごとの題だけにする。
- `status` の表示は、題が無くなるため ID を主にする（必要なら最初の質問の題を補う。設計で決める）。
- アンケート機能は本番へ未公開のため、破壊的変更を許す（利用者の決定 2026-11-12）。運用中の `SURVEY_CONFIG` と D1 は初期状態として扱い、移行の手順は作らない。下書きの形式（`tests/fixtures/survey-operation/drafts/`）を新しい形式に直し、運用中の設定は作り直す（現在の設定の題「Skyshare v1 と v2 どちらの UI が好みか」は、質問の題「UIデザインはどちらが好みですか？」に置き換える。設定の更新は、設定の形式の変更の実装後に CLI で行う）。
- 既存のテスト（`tests/` の CLI のテスト）を、新しい体系に合わせて更新する。

## 設計での調整（2026-11-13）

- `prune`・`remove` は `--env` を取らず、常に両方の環境の目録を確認する（`design.md` の Decision 6）。`status`・`publish`・`unpublish` は `--env` 必須のまま。新規識別子は UUID v4、同時開催は 1 件、締切は日付だけの日本時間 0 時指定とし、開催中は締切を前倒しして集計を待つ。
  > 2026-11-18 追補: survey-env-config が置き換え。現在は六つのコマンドすべてで `--env` を必須とし、指定環境の設定と目録だけで登録・除去を判断する。締切の規則は維持する。現在の規則は `.kiro/specs/archives/survey-env-config/requirements.md`・`design.md` に従う。

## 追補: CLI からの再デプロイと Cloudflare アカウントの選択（2026-11-28 discovery）

Path A（`survey-operations` の拡張。新しい spec は作らない）。要件・設計・タスクは `/kiro-spec-requirements survey-operations` から更新する。

- **きっかけ**: develop で `npm run survey -- status` が `error: unavailable` になった。原因は `wrangler` のログイン先に Cloudflare アカウントが複数あり、アカウントを選べないこと（手順書への追記は #146）。あわせて、`publish` の再配備を運用者が自分で起動できるようにしたい。
- **決定（利用者、2026-11-28）**:
  1. 再配備の起動は **GitHub API の POST**（`POST /repos/{repo}/actions/workflows/deploy.yaml/dispatches`）にする。ビルドは従来どおり GitHub Actions で行う（結果ページは Actions のビルド時に R2 から静的生成するため、Cloudflare 側の API だけでは再生成されない。Workers Builds への移行は大きな変更になるので採らない）。認証は `gh` のログインではなく、Actions の実行だけを許す権限の細かいトークンを環境変数で受ける形を設計で決める。
  2. 起動先のブランチは現状のまま（develop は `develop`、本番は最新の `release/**`。release ブランチが無ければ起動しない）。
  3. Cloudflare のアカウントは **対話で選ぶ**。環境変数 `CLOUDFLARE_ACCOUNT_ID` があればそれを使い、無いときだけ端末（TTY）の対話でアカウント一覧から選ばせる。非対話（CI・パイプ）では従来どおり固定の 1 行で失敗する。
- **設計で決めること**: トークンの環境変数名と最小権限、トークン未設定時の扱い（`gh` へのフォールバックの要否）、アカウント一覧の取得方法（一覧は秘密ではないが、外部コマンドの標準エラーや本文を出さない原則を保つ）、選んだ ID を保存しないこと（ファイル・履歴に残さない）、「固定の 1 行だけ返す」規則と対話の質問の両立。
- **範囲外**: Cloudflare の Workers Builds への移行、本番の起動先ブランチの変更、`deploy.yaml` の入力の変更。

## 追補: 再配備トークンの保存と読み込み（2026-11-29 discovery）

Path A（`survey-operations` の拡張。新しい spec は作らない）。要件・設計・タスクと運用手順を更新する。

- **決定（利用者、2026-11-29）**:
  1. 毎回の入力を省くため、再配備用の `SURVEY_DEPLOY_TOKEN` を、実行した作業ツリー直下の Git 管理対象外の `.dev.vars` に保存できるようにする。PAT が平文で残るリスクを受け入れる。この決定は、要件 11.6 と従来の手順書反映方針にある「トークンを `.dev.vars` に残さない」を、以下の限定された保存を認める規則へ置き換える。
  2. 保存するのは、環境変数から得たトークンで再配備の dispatch が成功した場合（トークン経路の HTTP 204）だけとする。ブランチ一覧の取得成功、可視フラグの保存成功、配備処理の完了とは区別する。
  3. `.dev.vars` に `SURVEY_DEPLOY_TOKEN` の代入行が無い場合だけ、`SURVEY_DEPLOY_TOKEN='<token>'` の 1 行を追記する。既存行は、値が同じ・異なる・空のいずれでも上書きしない。ほかのバイト列は保持し、既存末尾に改行が無い場合は追記行を分離する改行だけを追加する。
  4. 保存にはアカウント ID の記録と同じ安全規則を適用する。新規ファイルは 0600、既存ファイルの権限は広げず、シンボリックリンクをたどらず、変更前の書き込み可否確認、記録直前の再確認と競合検出、制限した一時ファイルによる更新と後始末を行う。
  5. トークンの拒否（401・403・404）、通信失敗、成功と確認できない応答、業務上の拒否、`--dry-run`、`--no-deploy`、`gh` 経路ではトークンを保存しない。
  6. 次回以降は、空でない環境変数 `SURVEY_DEPLOY_TOKEN` → `.dev.vars` の対象行 → 未設定の順に使う。環境変数が空文字として設定されている場合は、従来どおりトークン経路で認証失敗とし、保存済みの値や `gh` へ切り替えない。両方が未設定の場合だけ従来の `gh` 経路を使う。
  7. `.dev.vars` の空の代入は未設定として扱う。ただし行は存在するため自動保存で置き換えない。値の外側の対応する引用符を除いた後に引用符・改行・制御文字を含む値、引用符の不整合、複数行にまたがる値、重複した代入行は不正として、何も変更する前に固定の invalid 系の 1 行で失敗する。`gh` へ切り替えない。
  8. 記録成功は、トークン値を含まない固定の通知を stderr に出す。操作成功後の記録失敗は、アカウント ID の記録失敗と同様に、操作と再配備の起動要求は完了済みで、ローカル保存だけが失敗したことを固定の 1 行と失敗の終了コードで示す。完了済みの操作を取り消したとは扱わず、保存のためだけに再配備を自動再実行しない。固定文の文面は design.md に定める。
  9. トークン値を出力・エラー・会話・下書き・結果に出さず、子プロセスの環境にも渡さない。永続保存は上記の `.dev.vars` の 1 行だけに限定する。安全な更新に必要な一時ファイルは設計で扱い、別の保存先や履歴には残さない。
  10. `survey-run` skill と `docs/DEVELOP.md` に、保存・読み込み条件、優先順位、空値・不正値の扱い、平文保存のリスク、新規ファイルの 0600 と既存権限を広げないこと、Git 管理対象外とすること、対象行を編集・削除して差し替え・保存解除する方法、GitHub 側での失効・再発行によるローテーションを示す。
  11. `npm run sync:github` は `SURVEY_DEPLOY_TOKEN` を GitHub Variables・Secrets や Worker のシークレットへ登録せず、未管理変数としても報告しない。`scripts/secrets/sync-github-variables.mjs` の `MANAGED_ELSEWHERE` に含め、登録対象の名前一覧には加えない。

- **範囲内**: 再配備トークンの取得元の選択、限定された保存と再利用、既存行とほかの設定の保護、固定の通知と失敗、秘密の非表示、同期対象外の維持、関連する運用手順。
- **範囲外**: トークンの発行・失効の自動化、暗号化保管庫の導入、既存トークン行の自動更新・削除、作業ツリーをまたぐ共有、GitHub へのトークン登録や登録済み項目の自動削除、Cloudflare の認証方式、配備先ブランチ・workflow 入力・配備完了確認の変更。
