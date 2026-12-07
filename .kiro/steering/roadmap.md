# Roadmap

spec の一覧と進捗の記録。cc-sdd の規約どおり、spec は `.kiro/specs/` 直下に 1 機能 1 ディレクトリの平坦な構成で置き、すべて `spec.json` を持つ（要件を持たない brief のみの spec は置かない）。個々の経緯・決定は、各 spec の `brief.md`・`design.md`・`tasks.md` の記録を正とする。

## 状態の読み方

- `[x]` は `spec.json` の phase が `implementation-complete`（`/kiro-validate-impl` を通過）のものだけ。
- `[ ]` は実装が途中のもの。phase は `tasks-generated`。

## 進行中

- [ ] survey-results-public -- ビルド時に R2 から公開済みの統計を取得して検証し、`/surveys` ページ（静的生成）・結果のコンポーネント・login のリンクを作る。結果が無いときは何も出さない。
- [ ] survey-operations -- アンケート CLI（`add`・`status`・`publish`・`unpublish`・`prune`・`remove`）、R2 の読み書き、`--env`、公開の切り替え後の再配備の起動、運用の手順書。

実装順は `survey-results-aggregation`（完了）→ `survey-operations` → `survey-results-public`。残りのタスクは各 spec の `tasks.md` を見る。

### リリース時の確認事項（survey-env-config の設計より）

1. 権限不足時の読み書き応答（403 か 404 か）は未確認。権限を絞った認証手段が要る。それまでは書き込み時の固定文で環境未作成または権限不足として扱う。
2. 実際の `release/**` と GitHub Environment のブランチ制限の一致は、初回リリースで `release/**` ブランチから手動起動の `dry_run` を行って確認する。一致しなければ `release/*` を試す。

## 完了

### 運用と開発基盤

- [x] ops-agent-setup -- エージェントの導入の取り消しと整理（Codex 側の導入の撤去を含む）。2026-12-07 に cc-sdd-bootstrap へ移行し、手元の BRW も撤去した。
- [x] codex-mcp-subagent -- Codex を MCP の子エージェントとして呼ぶ仕組み（のち、cc-sdd-bootstrap への移行で撤去）。
- [x] ops-config-secrets・ops-tooling-layout・develop-docs -- 運用のスクリプト・設定・手順書の整理。
- [x] repo-root-layout -- ルートの設定・文書・生成物を役割ごとに整理。
- [x] test-foundation・live-tests -- テストの基盤（層・E2E・必須の検査）と、任意の実アカウントのテスト。

### `src/` の構成

- [x] src-folder-layout・src-import-style・src-duplicates・src-composer-layout・src-composer-split・src-component-nesting -- `src/` の配置・import の書き方・重複・部品の入れ子の整理。
- [x] src-cycles・src-import-rules・src-lib-ui-boundary・src-pages-thin -- 循環 import の解消、三層と import の規則の機械検査、`lib` の React 依存の除去、`pages` を入口だけにする。
- [x] util-placement・lib-layers・lib-large-files・components-small-areas・layout-home・structure-checks -- `util`・`lib`・`components` の配置と層の整理と、機械の検査による固定。

### コメントの整理

- [x] comment-policy・comments-lib・comments-components-pages・comments-tests・comments-scripts-config・comments-api-schema -- コメントの基準（`comments.md`）と、領域ごとの書き換え。許容リスト（`config/comments/allowlist.json`）は `kiro-gate.mjs` の例外 1 件を残す。

### アンケート

- [x] survey-env-config -- 環境ごとのアンケート設定（GitHub Environments の `production`・`develop`）と、CLI の `--env` 必須化。
- [x] survey-results-aggregation -- 統計ファイルの形式、日次の枠での集計、保存成功後の回答の削除、R2 を前提にした機能の有効・無効の判定。

## 取り下げた計画

- フェーズ 1（現行実装を 18 件の spec に起こし直す計画）と、`lib/` の接頭辞の改名（`naming-*` 6 件）は、brief のみで要件に進まなかったため 2026-12-07 に削除した。内容は git の履歴に残る。改名が必要になったら `/kiro-discovery` からやり直す。
- 削除した `surveys` の brief にあった「保持期限の規則の追補」は、集計後の削除（`survey-results-aggregation`）に置き換わっている。

## 直接実装した作業（spec なし）

- アンケートの回答ダイアログの調整（外枠・Esc で閉じる、回答期限の表示）、「回答しない」を全アンケートで選べるようにするボタン、未回答のメッセージ。
- `entryCandidate` の `lib/timeline/` への移動、旧ブランチの修正 3 件の移植。
- 開発手順書 `docs/DEVELOP.md` の導入手順の改訂。

## 方針（2026-11 以降の決定）

- 整形は pre-commit フックがリポジトリ全体に行う（`build:prepare` は整形しない）。
- 作業は `dev/*`、取り込み先は `develop`、本番は `release/**`。ブランチの規則は `docs/DEVELOP.md` の 5 章。
