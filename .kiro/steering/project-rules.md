# プロジェクトの決まり

旧 `CLAUDE.md` にあった、このプロジェクト固有の決まり。`CLAUDE.md` は cc-sdd-bootstrap が標準文書で上書きして git の管理から外すため、ここ（`.kiro/steering/`）に置く。

## 作業の合意（判断の基準）

- Spec-Driven Development は一貫性と明確さのための仕組みで、spec の外の作業を禁じない。spec の規則として強制するのは「spec に書いたものが存在する」こと（spec → 実装）だけで、「すべてのコードが spec に現れる」こと（実装 → spec）は強制しない。
- v2 は未公開のため、差分を小さくすることや後方互換の包みより、名前と設計の一貫性を優先する。ただし外部へ公開している API の関数・型の署名は、他者が使うため壊さない（呼び出し側に影響する変更は確認する）。
- 作業ブランチへのコミットと push は、許可を求めずに行う。
- 複数の spec にまたがる作業は、discovery の成果物（`.kiro/steering/roadmap.md` と新規 spec ごとの `brief.md`）を先に書く。分割を会話や記録だけに残さない。既存 spec の旧様式（旧 ID・関数名を書いたタスクなど）を真似ず、cc-sdd の規則で作る。
- D1 マイグレーション: `release/**` 以外のブランチでは、`migrations/` に置くのは `0001_initial.sql` だけにする。`develop` と `main` は、運用中の更新経路を考えず、常に初期状態からビルドできるようにする。スキーマを変えるときは `0001_initial.sql` を直接直し、`develop` の D1 を作り直す（作り直しは利用者が行い、配備が空のデータベースへ `0001` を適用する）。`0002` 以降は `release/**` ブランチにだけ追加し、`develop`・`main` へ持ち込まない。検査は `scripts/git/check-migrations.mjs`（`npm run test:migrations`。pre-commit・`test:all`・`e2e` の CI で実行）と、`0002` 以降の作成・書き込みを拒否する PreToolUse フック `scripts/agent/migration-gate.mjs`。フックを迂回しない（パスをシェル変数で組み立てるなど）。git フックと CI がやはり拒否する。
- 決定は `.kiro/`（機能の brief・steering・roadmap）に記録する。`docs/` は人間向けの文章（DEVELOP.md など）だけに使い、AI 向けの決定や規則は置かない。AI の作業記録（自動メモリ）は使わず、すべてリポジトリに置く。
