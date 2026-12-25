// 設定からブランチ運用マニュアル（日本語・英語の Markdown、Mermaid の gitGraph 入り）を生成する
import path from "node:path";
import { isStackable } from "./config.mjs";

// 色を使わない見た目（グレーの線、ブランチ名とタグは白地に黒文字）。
// 図の背景は透過で、描画側の背景（白・ダークモードの暗色）がそのまま見える。mermaid は svg 自体に背景を塗れないため、
// 線とコミットは明るい背景でも暗い背景でも読める中間のグレーにし、文字は白地の枠で囲んで読めるようにする。
// themeVariables だけでも読める（ブランチ名は灰地に白文字）。themeCSS を解釈する描画環境では細線にする。
const LINE = "#7a7a7a";
const range = Array.from({ length: 8 }, (_, i) => i);
function initConfig(mainBranchName) {
  const themeVariables = {
    background: "#ffffff", lineColor: LINE, primaryColor: "#ffffff", secondaryColor: "#ffffff", tertiaryColor: "#ffffff", mainBkg: "#ffffff",
    commitLabelColor: "#000000", commitLabelBackground: "#ffffff", tagLabelColor: "#000000", tagLabelBackground: "#ffffff", tagLabelBorder: "#000000",
    ...Object.fromEntries(range.flatMap((i) => [[`git${i}`, LINE], [`gitInv${i}`, "#ffffff"], [`gitBranchLabel${i}`, "#ffffff"]])),
  };
  const themeCSS =
    ".arrow{stroke-width:2px !important}.commit{stroke-width:2px !important}" +
    ".branchLabelBkg{fill:#fff !important;stroke:#000 !important;stroke-width:1.5px !important}" +
    range.map((i) => `.branch-label${i}{fill:#000 !important}`).join("");
  return { theme: "base", themeVariables, themeCSS, gitGraph: { mainBranchName, showCommitLabel: false } };
}

const q = (name) => `"${name}"`; // gitGraph のブランチ名は / を含むため引用符で囲む

// 合流した丸や分岐済みの丸からそのまま枝を分けると、縦の線が重なって読めないので、間にコミットを挟む
function spread(lines, trunk) {
  const out = [];
  const used = new Set(); // 先頭の丸が、合流点か分岐点になっているブランチ
  let cur = trunk;
  for (const line of lines) {
    const [op, name] = line.trim().split(" ");
    if (op === "checkout") cur = name;
    else if (op === "commit") used.delete(cur);
    else if (op === "merge") used.add(cur);
    else if (op === "branch") {
      if (used.has(cur)) out.push("  commit");
      used.add(cur);
    }
    out.push(line);
  }
  return out;
}

// ブランチの親子関係を、各ブランチに作業ブランチの例を載せた gitGraph にする。
// 親を持たない固定名（main など）が軸。最初の軸を主線とし、他の軸は主線から分岐させる。
// 固定名は親から分岐し、finish で PR を作るもの（pr が none 以外）は親へ PR で合流する。
// パターン（dev/* など）は例の枝を1本描き、pr が none のもの（release/* など）は合流させず伸ばしたままにする。
export function gitGraph(cfg) {
  const entries = Object.values(cfg.branches);
  const roots = entries.filter((e) => !e.pattern && !e.parent).map((e) => e.key);
  const children = (b, pattern) => entries.filter((e) => e.parent === b && e.pattern === pattern);
  const lines = [`%%{init: ${JSON.stringify(initConfig(roots[0]))}}%%`, "gitGraph", "  commit"];
  // パターンを親に持つ枝（feature/* など）がある親は、例の名前に ID（001 など）を使う
  const nestedOf = (p) => entries.filter((e) => e.nested && e.parents.includes(p.key));
  let ids = 0;
  const example = (e) => {
    // パターンの例: 親から分岐し、コミットを重ねる。PR を作るものは親へ戻す
    const children = nestedOf(e);
    const id = children.length ? String(++ids).padStart(3, "0") : "example";
    const w = `${e.prefix}${id}`;
    lines.push(`  checkout ${q(e.parent)}`, `  branch ${q(w)}`, `  checkout ${q(w)}`, "  commit");
    for (const c of children) {
      const cw = `${c.prefix}${id}/example`;
      lines.push(`  branch ${q(cw)}`, `  checkout ${q(cw)}`, "  commit", `  checkout ${q(w)}`);
      if (c.pr !== "none") lines.push(`  merge ${q(cw)} tag: "PR"`);
    }
    if (!children.length) lines.push("  commit");
    if (e.pr !== "none") merge(e, w);
  };
  const later = [];
  const made = (b) => b === roots[0] || lines.includes(`  branch ${q(b)}`);
  const merge = (e, name) => {
    // 宛先がまだ図に無いときだけ、後回しにする
    for (const t of e.target) (made(t) ? lines : later).push(`  checkout ${q(t)}`, `  merge ${q(name)} tag: "PR"`);
  };
  const walk = (e) => {
    if (e.parent) lines.push(`  checkout ${q(e.parent)}`, `  branch ${q(e.key)}`, `  checkout ${q(e.key)}`, "  commit");
    for (const c of children(e.key, false)) walk(c);
    for (const c of children(e.key, true)) example(c); // パターンを親に持つ枝は、親の例の中で描く
    if (e.parent && e.pr !== "none") merge(e, e.key);
  };
  for (const r of roots) walk(cfg.branches[r]); // 他の軸も主線へは戻さない（親がないため）
  return spread([...lines, ...later], q(roots[0])).join("\n");
}

export const LANGS = ["ja", "en"];
// マニュアルの出力先: 設定の manualFile が英語版、同じ場所の「_ja」付きが日本語版（docs/branch-rule.md → docs/branch-rule_ja.md）
export function manualFiles(manualFile) {
  const ext = path.extname(manualFile);
  return { en: manualFile, ja: `${manualFile.slice(0, manualFile.length - ext.length)}_ja${ext}` };
}

// 言語ごとの文言。本文の組み立て（manual）は共通で、ここだけを差し替える
const TEXT = {
  ja: {
    switcher: (href) => `**日本語** | [English](${href})`,
    prLabel: { required: "必ず作る", optional: "`--pr` を付けたときだけ作る", none: "作らない" },
    defaultTag: "（`start` の既定）",
    allowed: "可", denied: "不可",
    name: "<名前>", branchName: "<ブランチ名>", parent: "<親>", branch: "<ブランチ>",
    startShort: (sample, other) => `   - \`<名前>\` は \`${sample}\` として扱います（設定の \`default\`）。${other ? `別の種類は完全名で指定します（例: \`start ${other}<名前>\`）。` : ""}`,
    startFull: (ex) => `   - ブランチ名は完全名（例: \`${ex}\`）で指定します。`,
    mergeSection: (list) => `
## 親の変更を取り込む

設定で \`protected\`（直接変更を禁止する）が付き、かつ \`parent\`（親）を持つブランチが対象です。上の表では、「直接変更」が不可で、「切り出し元（親）」に値がある行にあたります。このリポジトリでは ${list.map((e) => `\`${e.key}\`（親: \`${e.parent}\`）`).join("、")} です。

親の変更を取り込むときは、作業ブランチを作らず、そのブランチの上で次の順に操作します。

1. \`git merge <親>\`
2. 競合があれば手作業で解消して \`git commit\`
3. \`git push\`

この操作だけは、フックが許可します（親の取り込みだけを含む場合に限ります）。
`,
    target: (ts) => `（PR の宛先: ${ts.map((t) => `\`${t}\``).join("、")}）`,
    nestedSection: (list) => `
## 親を名前で指定するブランチ

${list.map((e) => `\`${e.key}\` は ${e.parents.map((p) => `\`${p.replace("*", "<ID>")}\``).join(" または ")} から切ります。名前は \`${e.prefix}<ID>/<名前>\` とし、同じ ID の親へ PR を出します。`).join("")}<ID> は親の \`*\` に当たる部分で、数字に限らず任意の文字列を使えます（\`/\` も含められます）。

先に親を \`start\` で作成します（作成と同時に push されます）。親には直接コミットしません。子の PR をすべてマージしたら、親で \`finish\` を実行して PR を作ります。
`,
    stackSection: (list) => `
## 未マージの作業ブランチに重ねる

レビュー待ちのブランチの変更を前提にした作業を、マージを待たずに進めるときだけ使います。対象は ${list.map((e) => `\`${e.key}\``).join("、")} で、同じ種類のブランチどうしに限ります。

1. 土台のブランチを \`finish\` で push しておきます。
2. \`node .branch-manage-workflow/bmw.mjs start <名前> --on <土台のブランチ>\` で始めます。
3. \`finish\` を実行すると、土台のブランチに向けた PR ができます。PR は土台のほうを先にマージします。
4. 土台がマージされたら、もう一度 \`start <名前>\` と \`finish\` を実行します。PR の宛先が、土台のマージ先に変わります。

スカッシュマージなどで土台のコミットが残っている場合、4 の \`finish\` は何も push せずに止まり、\`git rebase --onto\` のコマンドを表示します。作業場所で実行し、動作を確認してから、\`finish\` をやり直します。
`,
    splitSection: (list) => `
## PR の宛先が切り出し元と異なる、または複数あるブランチ

\`finish\` は宛先ごとに PR を1つ作ります。すべての PR を確認してマージしてください。宛先に無いコミットが無い場合、その宛先の PR は作りません。

${list.map((e) => `- \`${e.key}\`: \`${e.parent}\` から切り、PR の宛先は ${e.target.map((t) => `\`${t}\``).join("、")}${e.target.includes(e.parent) ? "" : `（\`${e.parent}\` への反映は手作業です）`}`).join("\n")}
`,
    syncSection: `
## リモートへの追従

保護されたブランチ上で、自身のリモートの先行分を取り込むだけなら、次のコマンドを使えます（履歴を作らず、ローカルにだけコミットがあれば失敗します）。

- \`git pull --ff-only\`（\`origin <ブランチ>\` を付けてもよい）
- \`git merge --ff-only origin/<ブランチ>\`

\`--ff-only\` の無い \`git pull\`、\`--rebase\`、\`--no-ff\` は、保護ブランチ上では拒否されます。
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
   - PR が必要な種類（下の表を参照）は、PR の宛先への PR を作ります。
   - 作業場所とローカルのブランチを削除します。push 済みなので、内容はリモートに残ります。
   - 手元の保護ブランチを、リモートの最新まで進めます（\`start\` でも行います）。進められない場合は、警告だけを表示して変更しません。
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
- 名前の決まったパターン（たとえば \`feature/*\`）のブランチは、決まった親からだけ切れます。直接コミットする枝（PR を作らないもの）を、別の直接コミットする枝から切ることはできません。
- 作業ブランチ同士の結合は自由です。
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
| マージ済みのはずの古い枝が、\`start\` で再開された | PR のマージ後にリモートのブランチが残っています。新しい作業には、別のブランチ名を使います |

## 用語

- **親**: そのブランチを切り出した元のブランチ。別に指定がなければ、PR の宛先でもあります。
- **保護**: 直接コミット・マージ・push をしないこと。
- **作業場所（worktree）**: 元のフォルダとは別に作る、ブランチ専用の作業用フォルダ。
`,
  },
  en: {
    switcher: (href) => `**English** | [日本語](${href})`,
    prLabel: { required: "Always", optional: "Only with `--pr`", none: "Never" },
    defaultTag: " (default for `start`)",
    allowed: "Allowed", denied: "Not allowed",
    name: "<name>", branchName: "<branch>", parent: "<parent>", branch: "<branch>",
    startShort: (sample, other) => `   - \`<name>\` is treated as \`${sample}\` (the \`default\` in the config).${other ? ` Pass the full name for other kinds (e.g. \`start ${other}<name>\`).` : ""}`,
    startFull: (ex) => `   - Pass the full branch name (e.g. \`${ex}\`).`,
    mergeSection: (list) => `
## Merging the parent into a branch

This applies to branches that have \`protected\` (direct changes are forbidden) and \`parent\` set in the config. In the table above, these are the rows where "Direct changes" is "Not allowed" and "Parent" has a value. In this repository: ${list.map((e) => `\`${e.key}\` (parent: \`${e.parent}\`)`).join(", ")}.

To merge the parent into such a branch, do not create a work branch. On that branch itself:

1. \`git merge <parent>\`
2. If there are conflicts, resolve them by hand and run \`git commit\`
3. \`git push\`

The hook allows only this operation (and only when the change consists of nothing but merging the parent).
`,
    target: (ts) => ` (PR targets: ${ts.map((t) => `\`${t}\``).join(", ")})`,
    nestedSection: (list) => `
## Branches whose parent is given by name

${list.map((e) => `\`${e.key}\` is cut from ${e.parents.map((p) => `\`${p.replace("*", "<id>")}\``).join(" or ")}. Name it \`${e.prefix}<id>/<name>\`; its PR targets the parent with the same id. `).join("")}The id is the \`*\` part of the parent: any string, not only digits (it may contain \`/\`).

Create the parent with \`start\` first (it is pushed immediately). Do not commit to the parent directly. Once all child PRs are merged, run \`finish\` on the parent to open its PR.
`,
    stackSection: (list) => `
## Stacking on an unmerged work branch

Use this only to continue with work that depends on a branch still under review. It applies to ${list.map((e) => `\`${e.key}\``).join(", ")}, and both branches must be of the same kind.

1. Push the base branch with \`finish\`.
2. Start with \`node .branch-manage-workflow/bmw.mjs start <name> --on <base branch>\`.
3. \`finish\` opens a PR against the base branch. Merge the PR of the base branch first.
4. Once the base is merged, run \`start <name>\` and \`finish\` again. The PR target changes to the branch the base was merged into.

If the commits of the base remain (e.g. after a squash merge), \`finish\` in step 4 stops without pushing and prints a \`git rebase --onto\` command. Run it in the workspace, check that everything works, then run \`finish\` again.
`,
    splitSection: (list) => `
## Branches with other or multiple PR targets

\`finish\` creates one PR per target. Review and merge all of them. No PR is created for a target that already has all the commits.

${list.map((e) => `- \`${e.key}\`: cut from \`${e.parent}\`, PR targets ${e.target.map((t) => `\`${t}\``).join(", ")}${e.target.includes(e.parent) ? "" : ` (bring the change back into \`${e.parent}\` by hand)`}`).join("\n")}
`,
    syncSection: `
## Catching up with the remote

On a protected branch, you can pull in the remote's new commits with the following (no history is created, and it simply fails if there are local-only commits).

- \`git pull --ff-only\` (optionally with \`origin <branch>\`)
- \`git merge --ff-only origin/<branch>\`

\`git pull\` without \`--ff-only\`, \`--rebase\` and \`--no-ff\` are rejected on a protected branch.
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
   - For kinds that need a PR (see the table below), creates a PR to its PR target.
   - Deletes the workspace and the local branch. Everything is already pushed, so the content stays on the remote.
   - Fast-forwards your local protected branches to the latest remote state (\`start\` does this too). If one cannot be fast-forwarded, it only prints a warning and leaves it unchanged.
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
- A branch with a fixed name pattern (e.g. \`feature/*\`) can only be cut from its designated parent. A direct-commit branch (one that creates no PR) cannot be cut from another direct-commit branch.
- Work branches may be merged into each other freely.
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
| A branch that should be merged was resumed by \`start\` | The remote branch was left behind after the PR was merged. Use a different branch name for new work |

## Glossary

- **Parent**: the branch that a branch was cut from. It is also the PR target unless another one is specified.
- **Protected**: no direct commits, merges, or pushes.
- **Workspace (worktree)**: a separate working folder dedicated to one branch, created alongside the original folder.
`,
  },
};

// PR の宛先が「切り出し元だけ」ではないブランチ
const differs = (e) => !!e.parent && (e.target.length !== 1 || e.target[0] !== e.parent);

// 設定の項目名（protected / parent / default）と、設定から決まるブランチ名の例をまとめて本文に埋め込む。
// lang は "ja" か "en"。otherHref は切り替え先の言語版へのリンク（同じフォルダからの相対パス）
export function manual(cfg, lang = "ja", otherHref = null) {
  const t = TEXT[lang];
  const entries = Object.values(cfg.branches);
  const rows = entries
    .map((e) => {
      const name = `\`${e.key}\`${e.key === cfg.default ? t.defaultTag : ""}`;
      return `| ${name} | ${e.protected ? t.denied : t.allowed} | ${e.parents.length ? e.parents.map((p) => `\`${p}\``).join(" / ") : "-"}${differs(e) ? t.target(e.target) : ""} | ${e.protected && !e.pattern ? "-" : t.prLabel[e.pr]} |`;
    })
    .join("\n");
  const short = cfg.default ? cfg.branches[cfg.default] : null;
  const other = entries.find((e) => e.pattern && !e.nested && e.key !== cfg.default); // 別の種類の例（start に完全名で渡す）
  const sample = short ? `${short.prefix}${t.name}` : t.branchName;
  const wtDir = `.worktree/${sample.replace(/\//g, "-")}`; // worktree のディレクトリ名: ブランチ名の / を - にする
  const merged = entries.filter((e) => e.protected && e.parent);
  const split = entries.filter(differs);
  const nested = entries.filter((e) => e.nested);
  const stackable = entries.filter(isStackable);
  const text = t.body({
    startLine: short ? t.startShort(sample, other?.prefix) : t.startFull(`${entries.find((e) => e.pattern)?.prefix ?? ""}v1`),
    wtDir,
    rows,
    graph: gitGraph(cfg),
    mergeSection: (nested.length ? t.nestedSection(nested) : "") + (stackable.length ? t.stackSection(stackable) : "") + (split.length ? t.splitSection(split) : "") + (merged.length ? t.mergeSection(merged) : "") + (entries.some((e) => e.protected) ? t.syncSection : ""),
  });
  return otherHref ? `${t.switcher(otherHref)}\n\n${text}` : text;
}
