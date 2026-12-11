// 設定からブランチ運用マニュアル（日本語・英語の Markdown、Mermaid の gitGraph 入り）を生成する
import path from "node:path"

// 色を使わない見た目（グレーの線、ブランチ名とタグは白地に黒文字）。
// 図の背景は透過で、描画側の背景（白・ダークモードの暗色）がそのまま見える。mermaid は svg 自体に背景を塗れないため、
// 線とコミットは明るい背景でも暗い背景でも読める中間のグレーにし、文字は白地の枠で囲んで読めるようにする。
// themeVariables だけでも読める（ブランチ名は灰地に白文字）。themeCSS を解釈する描画環境では細線にする。
const LINE = "#7a7a7a"
const range = Array.from({ length: 8 }, (_, i) => i)
function initConfig(mainBranchName) {
  const themeVariables = {
    background: "#ffffff",
    lineColor: LINE,
    primaryColor: "#ffffff",
    secondaryColor: "#ffffff",
    tertiaryColor: "#ffffff",
    mainBkg: "#ffffff",
    commitLabelColor: "#000000",
    commitLabelBackground: "#ffffff",
    tagLabelColor: "#000000",
    tagLabelBackground: "#ffffff",
    tagLabelBorder: "#000000",
    ...Object.fromEntries(
      range.flatMap(i => [
        [`git${i}`, LINE],
        [`gitInv${i}`, "#ffffff"],
        [`gitBranchLabel${i}`, "#ffffff"],
      ]),
    ),
  }
  const themeCSS =
    ".arrow{stroke-width:2px !important}.commit{stroke-width:2px !important}" +
    ".branchLabelBkg{fill:#fff !important;stroke:#000 !important;stroke-width:1.5px !important}" +
    range.map(i => `.branch-label${i}{fill:#000 !important}`).join("")
  return {
    theme: "base",
    themeVariables,
    themeCSS,
    gitGraph: { mainBranchName, showCommitLabel: false },
  }
}

const q = name => `"${name}"` // gitGraph のブランチ名は / を含むため引用符で囲む

// ブランチの親子関係を、各ブランチに作業ブランチの例を載せた gitGraph にする。
// 親を持たない固定名（main など）が軸。最初の軸を主線とし、他の軸は主線から分岐させる。
// 固定名は親から分岐し、finish で PR を作るもの（pr が none 以外）は親へ PR で合流する。
// パターン（dev/* など）は例の枝を1本描き、pr が none のもの（release/* など）は合流させず伸ばしたままにする。
export function gitGraph(cfg) {
  const entries = Object.values(cfg.branches)
  const roots = entries.filter(e => !e.pattern && !e.parent).map(e => e.key)
  const children = (b, pattern) =>
    entries.filter(e => e.parent === b && e.pattern === pattern)
  const lines = [
    `%%{init: ${JSON.stringify(initConfig(roots[0]))}}%%`,
    "gitGraph",
    "  commit",
  ]
  const example = e => {
    // パターンの例: 親から分岐し、コミットを重ねる。PR を作るものは親へ戻す
    const w = `${e.prefix}example`
    lines.push(
      `  checkout ${q(e.parent)}`,
      `  branch ${q(w)}`,
      `  checkout ${q(w)}`,
      "  commit",
      "  commit",
    )
    if (e.pr !== "none")
      lines.push(`  checkout ${q(e.parent)}`, `  merge ${q(w)} tag: "PR"`)
  }
  const walk = e => {
    if (e.parent)
      lines.push(
        `  checkout ${q(e.parent)}`,
        `  branch ${q(e.key)}`,
        `  checkout ${q(e.key)}`,
        "  commit",
      )
    for (const c of children(e.key, false)) walk(c)
    for (const c of children(e.key, true)) example(c)
    if (e.parent && e.pr !== "none")
      lines.push(`  checkout ${q(e.parent)}`, `  merge ${q(e.key)} tag: "PR"`)
  }
  for (const r of roots) walk(cfg.branches[r]) // 他の軸も主線へは戻さない（親がないため）
  return lines.join("\n")
}

export const LANGS = ["ja", "en"]
// マニュアルの出力先: 設定の manualFile が英語版、同じ場所の「_ja」付きが日本語版（docs/branch-rule.md → docs/branch-rule_ja.md）
export function manualFiles(manualFile) {
  const ext = path.extname(manualFile)
  return {
    en: manualFile,
    ja: `${manualFile.slice(0, manualFile.length - ext.length)}_ja${ext}`,
  }
}

// 言語ごとの文言。本文の組み立て（manual）は共通で、ここだけを差し替える
const TEXT = {
  ja: {
    switcher: href => `**日本語** | [English](${href})`,
    prLabel: {
      required: "必ず作る",
      optional: "`--pr` を付けたときだけ作る",
      none: "作らない",
    },
    defaultTag: "（`start` の既定）",
    allowed: "可",
    denied: "不可",
    name: "<名前>",
    branchName: "<ブランチ名>",
    parent: "<親>",
    branch: "<ブランチ>",
    startShort: (sample, other) =>
      `   - \`<名前>\` は \`${sample}\` として扱います（設定の \`default\`）。${other ? `別の種類は完全名で指定します（例: \`start ${other}<名前>\`）。` : ""}`,
    startFull: "   - ブランチ名は完全名（例: `release/v1`）で指定します。",
    mergeSection: list => `
## 親の変更を取り込む

設定で \`protected\`（直接変更を禁止する）が付き、かつ \`parent\`（親）を持つブランチが対象です。上の表では、「直接変更」が不可で、「切り出し元（親）」に値がある行にあたります。このリポジトリでは ${list.map(e => `\`${e.key}\`（親: \`${e.parent}\`）`).join("、")} です。

親の変更を取り込むときは、作業ブランチを作らず、そのブランチの上で次の順に操作します。

1. \`git merge <親>\`
2. 競合があれば手作業で解消して \`git commit\`
3. \`git push\`

この操作だけは、フックが許可します（親の取り込みだけを含む場合に限ります）。
`,
    body: ({ startLine, wtDir, rows, graph, mergeSection }) => `# ブランチ運用

このリポジトリでは、ブランチの種類ごとに「どこから切るか」「直接変更してよいか」「PR を作るか」を決めています。
作業は専用の作業場所（\`.worktree/\` 配下）で行い、終わったら \`finish\` で取り込みます。

## 作業の流れ

作業場所（worktree）とは、元のフォルダとは別に、ブランチごとに用意する作業用のフォルダです。

1. **始める**: \`node .branch-manage-workflow/bmw.mjs start <名前>\`
${startLine}
   - リモートに同名のブランチがあれば、それを取得して作業を再開します。なければ、親ブランチ（切り出し元）の最新から新しく切ります。
   - 作業場所は \`${wtDir}\` に作られます。
2. **作業する**: 作業場所の中で、好きなだけコミットします。この間は、ツールがリモートに触れることはありません。
3. **終える**: \`node .branch-manage-workflow/bmw.mjs finish\`
   - 溜めたコミットをまとめて push します。
   - PR が必要な種類（下の表を参照）は、親ブランチへの PR を作ります。
   - 作業場所とローカルのブランチを削除します。push 済みなので、内容はリモートに残ります。
4. **続きをする**: もう一度 \`start\` を実行します。リモートのブランチから再開します。

作業を中断するときは、作業場所の中で \`git push -u origin <ブランチ>\` を実行します。再開するときは、同じブランチ名で \`start\` を実行します。

## ブランチの種類

| ブランチ | 直接変更 | 切り出し元（親）・PR の宛先 | \`finish\` での PR |
|---|---|---|---|
${rows}

各線がブランチ、丸がコミット、合流が PR によるマージです（パターンのブランチは例）。

\`\`\`mermaid
${graph}
\`\`\`

## ルール

- 保護されたブランチ（上の表で「不可」）には、直接コミット・マージ・push をしません。
- 名前の決まったパターン（たとえば \`dev/*\`）のブランチは、決まった親からだけ切れます。直接コミットする枝（PR を作らないもの）を、別の直接コミットする枝から切ることはできません。
- 作業ブランチ同士の結合は自由です。たとえば \`fix/\` のブランチを \`dev/\` のブランチにマージして構いません。
- これらはエージェントのフックで強制されます。違反する操作は、実行前に拒否されます。
${mergeSection}
## 困ったとき

| 表示されるメッセージ | 意味と対処 |
|---|---|
| \`local <ブランチ> has N commit(s) not in <親> and origin has no <ブランチ>\` | ローカルにだけ未 push の作業が残っています。\`git push -u origin <ブランチ>\` で push するか、不要なら \`git branch -D <ブランチ>\` で消してから \`start\` し直します |
| \`cannot reach origin\` | リモートに繋がっていません。繋がる状態にしてからやり直します（繋がらないまま親から作り直すと、履歴が食い違うため止めています） |
| \`local <ブランチ> diverged from origin/<ブランチ>\` | ローカルとリモートの両方に、相手にないコミットがあります。作業場所の中で \`git pull --rebase\`（または \`git merge origin/<ブランチ>\`）をして、手作業で解消します |
| \`cannot fast-forward\` | 未コミットの変更が、リモートの内容に合わせる操作と衝突しています。変更をコミットするか退避してから、\`start\` し直します |
| \`uncommitted changes\` | \`finish\` の前に、未コミットの変更をコミットするか退避します |
| マージ済みのはずの古い枝が、\`start\` で再開された | PR のマージ後にリモートのブランチが残っています。GitHub の設定「Automatically delete head branches」を有効にすると防げます |

## 用語

- **親**: そのブランチを切り出した元のブランチ。PR の宛先でもあります。
- **保護**: 直接コミット・マージ・push をしないこと。
- **作業場所（worktree）**: 元のフォルダとは別に作る、ブランチ専用の作業用フォルダ。
`,
  },
  en: {
    switcher: href => `**English** | [日本語](${href})`,
    prLabel: {
      required: "Always",
      optional: "Only with `--pr`",
      none: "Never",
    },
    defaultTag: " (default for `start`)",
    allowed: "Allowed",
    denied: "Not allowed",
    name: "<name>",
    branchName: "<branch>",
    parent: "<parent>",
    branch: "<branch>",
    startShort: (sample, other) =>
      `   - \`<name>\` is treated as \`${sample}\` (the \`default\` in the config).${other ? ` Pass the full name for other kinds (e.g. \`start ${other}<name>\`).` : ""}`,
    startFull: "   - Pass the full branch name (e.g. `release/v1`).",
    mergeSection: list => `
## Merging the parent into a branch

This applies to branches that have \`protected\` (direct changes are forbidden) and \`parent\` set in the config. In the table above, these are the rows where "Direct changes" is "Not allowed" and "Parent" has a value. In this repository: ${list.map(e => `\`${e.key}\` (parent: \`${e.parent}\`)`).join(", ")}.

To merge the parent into such a branch, do not create a work branch. On that branch itself:

1. \`git merge <parent>\`
2. If there are conflicts, resolve them by hand and run \`git commit\`
3. \`git push\`

The hook allows only this operation (and only when the change consists of nothing but merging the parent).
`,
    body: ({ startLine, wtDir, rows, graph, mergeSection }) => `# Branch rules

This repository defines, for each kind of branch, where it is cut from, whether it may be changed directly, and whether a PR is created.
Work in a dedicated workspace under \`.worktree/\`, and merge it in with \`finish\` when done.

## Workflow

A workspace (worktree) is a separate working folder, prepared per branch, alongside the original folder.

1. **Start**: \`node .branch-manage-workflow/bmw.mjs start <name>\`
${startLine}
   - If the branch already exists on the remote, it is fetched and work resumes. Otherwise a new branch is cut from the latest of its parent branch (the one it is cut from).
   - The workspace is created at \`${wtDir}\`.
2. **Work**: commit as often as you like inside the workspace. The tool does not touch the remote in the meantime.
3. **Finish**: \`node .branch-manage-workflow/bmw.mjs finish\`
   - Pushes all accumulated commits at once.
   - For kinds that need a PR (see the table below), creates a PR to the parent branch.
   - Deletes the workspace and the local branch. Everything is already pushed, so the content stays on the remote.
4. **Continue**: run \`start\` again. Work resumes from the remote branch.

To pause work, run \`git push -u origin <branch>\` inside the workspace. To resume, run \`start\` with the same branch name.

## Kinds of branches

| Branch | Direct changes | Parent (cut from / PR target) | PR on \`finish\` |
|---|---|---|---|
${rows}

Each line is a branch, each dot is a commit, and a merge is a merge by PR (pattern branches are examples).

\`\`\`mermaid
${graph}
\`\`\`

## Rules

- Never commit, merge, or push directly to a protected branch (those marked "Not allowed" above).
- A branch with a fixed name pattern (e.g. \`dev/*\`) can only be cut from its designated parent. A direct-commit branch (one that creates no PR) cannot be cut from another direct-commit branch.
- Work branches may be merged into each other freely. For example, a \`fix/\` branch may be merged into a \`dev/\` branch.
- These rules are enforced by the agent hook. Operations that violate them are rejected before they run.
${mergeSection}
## Troubleshooting

| Message | Meaning and fix |
|---|---|
| \`local <branch> has N commit(s) not in <parent> and origin has no <branch>\` | Unpushed work exists only locally. Push it with \`git push -u origin <branch>\`, or delete it with \`git branch -D <branch>\` if unneeded, then run \`start\` again |
| \`cannot reach origin\` | The remote is unreachable. Retry once you are connected (starting from the parent while offline would make the histories diverge, so it is refused) |
| \`local <branch> diverged from origin/<branch>\` | Both the local and the remote have commits the other lacks. Inside the workspace, run \`git pull --rebase\` (or \`git merge origin/<branch>\`) and resolve by hand |
| \`cannot fast-forward\` | Uncommitted changes conflict with bringing the branch up to the remote. Commit or stash them, then run \`start\` again |
| \`uncommitted changes\` | Commit or stash your uncommitted changes before \`finish\` |
| A branch that should be merged was resumed by \`start\` | The remote branch was left behind after the PR was merged. Enable "Automatically delete head branches" in the GitHub settings to prevent this |

## Glossary

- **Parent**: the branch that a branch was cut from. It is also the PR target.
- **Protected**: no direct commits, merges, or pushes.
- **Workspace (worktree)**: a separate working folder dedicated to one branch, created alongside the original folder.
`,
  },
}

// 設定の項目名（protected / parent / default）と、設定から決まるブランチ名の例をまとめて本文に埋め込む。
// lang は "ja" か "en"。otherHref は切り替え先の言語版へのリンク（同じフォルダからの相対パス）
export function manual(cfg, lang = "ja", otherHref = null) {
  const t = TEXT[lang]
  const entries = Object.values(cfg.branches)
  const rows = entries
    .map(e => {
      const name = `\`${e.key}\`${e.key === cfg.default ? t.defaultTag : ""}`
      return `| ${name} | ${e.protected ? t.denied : t.allowed} | ${e.parent ? `\`${e.parent}\`` : "-"} | ${e.protected ? "-" : t.prLabel[e.pr]} |`
    })
    .join("\n")
  const short = cfg.default ? cfg.branches[cfg.default] : null
  const other = entries.find(e => e.pattern && e.key !== cfg.default) // 別の種類の例（start に完全名で渡す）
  const sample = short ? `${short.prefix}${t.name}` : t.branchName
  const wtDir = `.worktree/${sample.replace(/\//g, "-")}` // worktree のディレクトリ名: ブランチ名の / を - にする
  const merged = entries.filter(e => e.protected && e.parent)
  const text = t.body({
    startLine: short ? t.startShort(sample, other?.prefix) : t.startFull,
    wtDir,
    rows,
    graph: gitGraph(cfg),
    mergeSection: merged.length ? t.mergeSection(merged) : "",
  })
  return otherHref ? `${t.switcher(otherHref)}\n\n${text}` : text
}
