**日本語** | [English](branch-rule.md)

# ブランチ運用

このリポジトリでは、ブランチの種類ごとに「どこから切るか」「直接変更してよいか」「PR を作るか」を決めています。
作業は専用の作業場所（`.worktree/` 配下）で行い、終わったら `finish` で取り込みます。

## 作業の流れ

作業場所（worktree）とは、元のフォルダとは別に、ブランチごとに用意する作業用のフォルダです。

1. **始める**: `node .branch-manage-workflow/bmw.mjs start <名前>`
   - `<名前>` は `dev/<名前>` として扱います（設定の `default`）。別の種類は完全名で指定します（例: `start fix/<名前>`）。
   - リモートに同名のブランチがあれば、それを取得して作業を再開します。なければ、親ブランチ（切り出し元）の最新から新しく切ります。
   - 作業場所は `.worktree/dev-<名前>` に作られます。
2. **作業する**: 作業場所の中で、好きなだけコミットします。この間は、ツールがリモートに触れることはありません。
3. **終える**: `node .branch-manage-workflow/bmw.mjs finish`
   - 溜めたコミットをまとめて push します。
   - PR が必要な種類（下の表を参照）は、PR の宛先への PR を作ります。
   - 作業場所とローカルのブランチを削除します。push 済みなので、内容はリモートに残ります。
4. **続きをする**: もう一度 `start` を実行します。リモートのブランチから再開します。

作業を中断するときは、作業場所の中で `git push -u origin <ブランチ>` を実行します。再開するときは、同じブランチ名で `start` を実行します。

## ブランチの種類

| ブランチ                  | 直接変更 | 切り出し元（親）・PR の宛先 | `finish` での PR |
| ------------------------- | -------- | --------------------------- | ---------------- |
| `main`                    | 不可     | -                           | -                |
| `develop`                 | 不可     | `main`                      | -                |
| `dev/*`（`start` の既定） | 可       | `develop`                   | 必ず作る         |
| `fix/*`                   | 可       | `main`                      | 必ず作る         |
| `release/*`               | 可       | `main`                      | 作らない         |

各線がブランチ、丸がコミット、合流が PR によるマージです（パターンのブランチは例）。

```mermaid
%%{init: {"theme":"base","themeVariables":{"background":"#ffffff","lineColor":"#7a7a7a","primaryColor":"#ffffff","secondaryColor":"#ffffff","tertiaryColor":"#ffffff","mainBkg":"#ffffff","commitLabelColor":"#000000","commitLabelBackground":"#ffffff","tagLabelColor":"#000000","tagLabelBackground":"#ffffff","tagLabelBorder":"#000000","git0":"#7a7a7a","gitInv0":"#ffffff","gitBranchLabel0":"#ffffff","git1":"#7a7a7a","gitInv1":"#ffffff","gitBranchLabel1":"#ffffff","git2":"#7a7a7a","gitInv2":"#ffffff","gitBranchLabel2":"#ffffff","git3":"#7a7a7a","gitInv3":"#ffffff","gitBranchLabel3":"#ffffff","git4":"#7a7a7a","gitInv4":"#ffffff","gitBranchLabel4":"#ffffff","git5":"#7a7a7a","gitInv5":"#ffffff","gitBranchLabel5":"#ffffff","git6":"#7a7a7a","gitInv6":"#ffffff","gitBranchLabel6":"#ffffff","git7":"#7a7a7a","gitInv7":"#ffffff","gitBranchLabel7":"#ffffff"},"themeCSS":".arrow{stroke-width:2px !important}.commit{stroke-width:2px !important}.branchLabelBkg{fill:#fff !important;stroke:#000 !important;stroke-width:1.5px !important}.branch-label0{fill:#000 !important}.branch-label1{fill:#000 !important}.branch-label2{fill:#000 !important}.branch-label3{fill:#000 !important}.branch-label4{fill:#000 !important}.branch-label5{fill:#000 !important}.branch-label6{fill:#000 !important}.branch-label7{fill:#000 !important}","gitGraph":{"mainBranchName":"main","showCommitLabel":false}}}%%
gitGraph
  commit
  checkout "main"
  branch "develop"
  checkout "develop"
  commit
  checkout "develop"
  branch "dev/example"
  checkout "dev/example"
  commit
  commit
  checkout "develop"
  merge "dev/example" tag: "PR"
  checkout "main"
  merge "develop" tag: "PR"
  checkout "main"
  commit
  branch "fix/example"
  checkout "fix/example"
  commit
  commit
  checkout "main"
  merge "fix/example" tag: "PR"
  checkout "main"
  commit
  branch "release/example"
  checkout "release/example"
  commit
  commit
```

## ルール

- 保護されたブランチ（上の表で「不可」）には、直接コミット・マージ・push をしません。
- 名前の決まったパターン（たとえば `feature/*`）のブランチは、決まった親からだけ切れます。直接コミットする枝（PR を作らないもの）を、別の直接コミットする枝から切ることはできません。
- 作業ブランチ同士の結合は自由です。
- これらはエージェントのフックで強制されます。違反する操作は、実行前に拒否されます。

## 親の変更を取り込む

設定で `protected`（直接変更を禁止する）が付き、かつ `parent`（親）を持つブランチが対象です。上の表では、「直接変更」が不可で、「切り出し元（親）」に値がある行にあたります。このリポジトリでは `develop`（親: `main`） です。

親の変更を取り込むときは、作業ブランチを作らず、そのブランチの上で次の順に操作します。

1. `git merge <親>`
2. 競合があれば手作業で解消して `git commit`
3. `git push`

この操作だけは、フックが許可します（親の取り込みだけを含む場合に限ります）。

## リモートへの追従

保護されたブランチ上で、自身のリモートの先行分を取り込むだけなら、次のコマンドを使えます（履歴を作らず、ローカルにだけコミットがあれば失敗します）。

- `git pull --ff-only`（`origin <ブランチ>` を付けてもよい）
- `git merge --ff-only origin/<ブランチ>`

`--ff-only` の無い `git pull`、`--rebase`、`--no-ff` は、保護ブランチ上では拒否されます。

## 困ったとき

| 表示されるメッセージ                                                        | 意味と対処                                                                                                                                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local <ブランチ> has N commit(s) not in <親> and origin has no <ブランチ>` | ローカルにだけ未 push の作業が残っています。`git push -u origin <ブランチ>` で push するか、不要なら `git branch -D <ブランチ>` で消してから `start` し直します |
| `cannot reach origin`                                                       | リモートに繋がっていません。繋がる状態にしてからやり直します（繋がらないまま親から作り直すと、履歴が食い違うため止めています）                                  |
| `local <ブランチ> diverged from origin/<ブランチ>`                          | ローカルとリモートの両方に、相手にないコミットがあります。作業場所の中で `git pull --rebase`（または `git merge origin/<ブランチ>`）をして、手作業で解消します  |
| `cannot fast-forward`                                                       | 未コミットの変更が、リモートの内容に合わせる操作と衝突しています。変更をコミットするか退避してから、`start` し直します                                          |
| `uncommitted changes`                                                       | `finish` の前に、未コミットの変更をコミットするか退避します                                                                                                     |
| マージ済みのはずの古い枝が、`start` で再開された                            | PR のマージ後にリモートのブランチが残っています。新しい作業には、別のブランチ名を使います                                                                       |

## 用語

- **親**: そのブランチを切り出した元のブランチ。別に指定がなければ、PR の宛先でもあります。
- **保護**: 直接コミット・マージ・push をしないこと。
- **作業場所（worktree）**: 元のフォルダとは別に作る、ブランチ専用の作業用フォルダ。
