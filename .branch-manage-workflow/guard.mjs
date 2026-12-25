// PreToolUse 用の判定ロジック（純粋関数）。入出力は持たない。
// 保護ブランチへの直接マージ・コミット・push、および設定に反するブランチ作成を招くコマンドを検出し、拒否理由を返す。
import { isDirectType, nestedNameRule, parentCandidates, resolveBranch } from "./config.mjs";
import { segmentTargets } from "./target.mjs";

// コマンド文字列を ; && || | 改行で分割する（引用符内は考慮しない簡易実装）
// ヒアドキュメント（<<EOF）の本文をシェルへ渡す場合は実行されるので、取り除かない
const SHELL_CONSUMER = /(^|[\s|;&(/])(bash|sh|zsh|dash|ksh|ssh|eval|source)(?=$|[\s|;&)<])/;

// ヒアドキュメントの本文は、ファイルの内容などのデータでコマンドではないため、判定の前に取り除く。
// 引用符の中の << を開始と取り違えないように先頭から読む。終わりの行が見つからなければ何も取り除かない
function stripHeredocs(command) {
  let out = "";
  let copied = 0;
  let lineStart = 0;
  let pending = [];
  const stack = [{ quote: "", parens: 0 }]; // $( ) の中は引用符の状態が新しくなる
  for (let i = 0; i < command.length; i++) {
    const c = command[i];
    const top = stack[stack.length - 1];
    if (top.quote === "'") {
      if (c === "'") top.quote = "";
    } else if (c === "\\") i++;
    else if (c === "$" && command[i + 1] === "(") {
      stack.push({ quote: "", parens: 0 });
      i++;
    } else if (top.quote === '"') {
      if (c === '"') top.quote = "";
    } else if (c === "'" || c === '"') top.quote = c;
    else if (c === "#" && (i === 0 || /[\s;|&(]/.test(command[i - 1]))) {
      const end = command.indexOf("\n", i);
      i = (end < 0 ? command.length : end) - 1;
    } else if (c === "(") top.parens++;
    else if (c === ")") {
      if (top.parens) top.parens--;
      else if (stack.length > 1) stack.pop();
    } else if (c === "<" && command[i + 1] === "<") {
      if (command[i + 2] === "<") {
        i += 2; // <<< は本文を持たない
        continue;
      }
      const m = command.slice(i + 2).match(/^(-?)[ \t]*(?:(["'])([^"'\n]+)\2|(\\?)([A-Za-z_][\w.-]*))/);
      if (!m) continue;
      pending.push({ dash: !!m[1], literal: !!(m[2] || m[4]), delimiter: m[3] ?? m[5] });
      i += 1 + m[0].length;
    } else if (c === "\n") {
      const opener = command.slice(lineStart, i);
      lineStart = i + 1;
      if (!pending.length) continue;
      let at = i + 1;
      for (const h of pending) {
        const start = at;
        let found = false;
        while (!found && at < command.length) {
          const n = command.indexOf("\n", at);
          const end = n < 0 ? command.length : n;
          const line = command.slice(at, end);
          found = (h.dash ? line.replace(/^\t+/, "") : line) === h.delimiter;
          if (found) {
            const body = command.slice(start, at);
            // 区切り語を引用していない本文の $( ) と ` ` は実行される
            if (!SHELL_CONSUMER.test(opener) && (h.literal || !/\$\(|`/.test(body))) {
              out += command.slice(copied, start);
              copied = end;
            }
          }
          at = end + 1;
        }
        if (!found) return command;
      }
      pending = [];
      i = at - 2; // 終わりの行の改行から読み直す
      lineStart = at;
    }
  }
  return out + command.slice(copied);
}

// before / after は前後の区切り記号（cd が後続に効くかの判定に使う）
const splitSegments = (cmd) => {
  const parts = cmd.split(/(&&|\|\||[;|\n])/);
  const out = [];
  for (let i = 0; i < parts.length; i += 2) {
    const text = parts[i].trim();
    if (text) out.push({ text, before: parts[i - 1] ?? "", after: parts[i + 1] ?? "" });
  }
  return out;
};

// 先頭の環境変数代入・sudo 等を除いたトークン列にする
function tokenize(segment) {
  const t = segment.split(/\s+/).filter(Boolean);
  while (t.length && (/^[A-Za-z_][A-Za-z0-9_]*=/.test(t[0]) || t[0] === "sudo" || t[0] === "env")) t.shift();
  return t;
}

// git のグローバルオプション（-C <path> / -c <k=v> / --no-pager 等）を飛ばしてサブコマンドを得る
function gitSub(tokens) {
  let i = 1;
  while (i < tokens.length) {
    const x = tokens[i];
    if (x === "-C" || x === "-c" || x === "--git-dir" || x === "--work-tree") i += 2;
    else if (x.startsWith("-")) i += 1;
    else break;
  }
  return { sub: tokens[i], args: tokens.slice(i + 1) };
}

// push の宛先ブランチ名（main / HEAD:main / refs/heads/main / +main / :main 削除 のいずれからも宛先名を取り出す）
const pushDest = (a) => {
  const s = a.replace(/^\+/, "");
  return (s.includes(":") ? s.slice(s.lastIndexOf(":") + 1) : s).replace(/^refs\/heads\//, "");
};
// push の宛先のうち、条件に合う設定のブランチを返す（except は対象外にするブランチ名）
const pushTargets = (args, cfg, pred, except) =>
  args.filter((a) => !a.startsWith("-")).map(pushDest).filter((d) => d !== except && resolveBranch(cfg, d) && pred(resolveBranch(cfg, d)));
const isForce = (args) => args.some((a) => a === "-f" || a.startsWith("--force") || a.startsWith("+") || a.includes(":+"));

// ブランチを作成するコマンドから { name, start } を取り出す（作成でなければ null）。start は未指定なら null
function createdBranch(sub, args) {
  const pos = (xs) => xs.filter((a) => !a.startsWith("-"));
  const flagVal = (flags) => {
    const i = args.findIndex((a) => flags.includes(a));
    return i >= 0 ? { name: args[i + 1], rest: args.slice(i + 2) } : null;
  };
  if (sub === "checkout" || sub === "switch") {
    const f = flagVal(sub === "checkout" ? ["-b", "-B"] : ["-c", "-C", "--create", "--force-create"]);
    return f && f.name ? { name: f.name, start: pos(f.rest)[0] ?? null } : null;
  }
  if (sub === "branch") {
    // 削除・改名・一覧などは作成ではない
    if (args.some((a) => /^(-[dDmMcClurav]|--(delete|move|copy|list|show-current|set-upstream-to|unset-upstream|contains|merged|no-merged|remotes|all|verbose))/.test(a))) return null;
    const [name, start] = pos(args);
    return name ? { name, start: start ?? null } : null;
  }
  if (sub === "worktree" && args[0] === "add") {
    const f = flagVal(["-b", "-B"]);
    if (!f || !f.name) return null;
    const rest = pos(args.slice(1).filter((a) => a !== f.name)); // [path, start?]
    return { name: f.name, start: rest[1] ?? null };
  }
  return null;
}

const normalizeRef = (r) => r.replace(/^refs\/(heads|remotes\/origin)\//, "").replace(/^origin\//, "");

// ブランチ作成の規則:
//  - 固定名のブランチ（main 等）から切るなら、名前はその親を持つ設定（dev/* 等）に一致しなければならない
//  - 直接コミット型のパターン（release/* 等）は、親からしか切れない（作業ブランチ等から切るのは不可）
//  - 親がパターンの枝（feature/<ID>/<名前>）は、名前に合う親か、同じ ID の兄弟の枝からしか切れない
function checkCreation(created, branch, cfg) {
  const startName = created.start && created.start !== "HEAD" ? normalizeRef(created.start) : branch;
  const startEntry = cfg.branches[startName]; // 固定名でなければ undefined（作業ブランチ等から切るのは原則自由）
  const entry = resolveBranch(cfg, created.name);
  if (entry?.nested) {
    const candidates = parentCandidates(cfg, entry, created.name);
    if (!candidates.length) return `branch "${created.name}": ${nestedNameRule(entry)}`;
    const sibling = resolveBranch(cfg, startName) === entry && parentCandidates(cfg, entry, startName).some((c) => candidates.includes(c));
    if (candidates.includes(startName) || sibling) return null;
    return `branch "${created.name}" must be cut from ${candidates.join(" or ")}, not ${startName || "a detached HEAD"}`;
  }
  if (startEntry) {
    if (entry?.parent === startName) return null;
    const names = Object.values(cfg.branches).filter((e) => e.parent === startName).map((e) => e.key);
    return `branch "${created.name}" cut from ${startName} must be named ${names.length ? names.map((n) => `"${n}"`).join(" or ") : "(none allowed)"}`;
  }
  if (entry?.pattern && isDirectType(entry) && entry.parent) return `branch "${created.name}" matches "${entry.key}" and must be cut from ${entry.parent}`;
  return null;
}

// 例外: 保護されたブランチ（例: develop）が自分の親（例: main）を取り込む操作は許可する。
// 競合の解消は保護ブランチ上でエージェントが手作業で行う。許可するのは次の3つだけ
//  - git merge <上位> / --continue / --abort（--abort は取り込みの中止）
//  - 取り込み中（ctx.merging）の git commit
//  - 取り込みだけを含む状態（ctx.synced）での、その起点自身への通常の push
const VALUE_FLAGS = new Set(["-m", "-F", "-s", "-X", "--message", "--file", "--strategy", "--strategy-option"]);
// オプションと値を除いた位置引数を返す
function positional(args) {
  const pos = [];
  for (let i = 0; i < args.length; i++) {
    if (VALUE_FLAGS.has(args[i])) {
      // 引用符つきの値は空白で分割されているので、閉じるトークンまで飛ばす
      const q = args[i + 1]?.[0];
      i++;
      if ((q === "'" || q === '"') && !(args[i].length > 1 && args[i].endsWith(q))) while (i + 1 < args.length && !args[i].endsWith(q)) i++;
    } else if (!args[i].startsWith("-") && !/^\d*[<>]/.test(args[i])) pos.push(args[i]); // リダイレクト（2>&1 等）は引数ではない
  }
  return pos;
}

// 例外: 保護されたブランチが自身のリモート（origin/<自分>）を fast-forward だけで取り込む操作は許可する。
// 履歴を作らず、ローカルにだけコミットがあれば失敗するので、保護の目的を損なわない
//  - git merge --ff-only origin/<自分>
//  - git pull --ff-only [origin [<自分>]]（--no-ff / --rebase / --no-rebase は不可）
function isFastForwardSelf(sub, args, branch) {
  if (!args.includes("--ff-only")) return false;
  const pos = positional(args);
  if (sub === "merge") return pos.length === 1 && [`origin/${branch}`, `refs/remotes/origin/${branch}`].includes(pos[0]);
  if (sub === "pull") {
    if (args.some((a) => a === "--no-ff" || a === "--rebase" || a === "-r" || a === "--no-rebase" || a.startsWith("--rebase="))) return false;
    return pos.length === 0 || (pos[0] === "origin" && pos.length <= 2 && (pos[1] === undefined || pos[1] === branch || pos[1] === `refs/heads/${branch}`));
  }
  return false;
}

function isUpstreamSync(sub, args, branch, cfg, ctx) {
  const upper = resolveBranch(cfg, branch)?.parent;
  if (!upper) return false;
  const pos = positional(args);
  if (sub === "merge") {
    if (args.some((a) => a === "--continue" || a === "--abort")) return true;
    const ok = [upper, `origin/${upper}`, `refs/heads/${upper}`, `refs/remotes/origin/${upper}`];
    return pos.length === 1 && ok.includes(pos[0]);
  }
  if (sub === "commit") return !!ctx.merging;
  if (sub === "push") {
    if (!ctx.synced || args.some((a) => a === "-f" || a.startsWith("--force") || a.startsWith("+") || a.includes(":+"))) return false;
    if (pushTargets(args, cfg, (e) => e.protected, branch).length) return false;
    return pos.every((a, i) => (i === 0 && a === "origin") || a === branch || a === `HEAD:${branch}` || a === `HEAD:refs/heads/${branch}`);
  }
  return false;
}

/**
 * @param {string} command 実行しようとするシェルコマンド
 * @param {string} branch 現在のブランチ名
 * @param {import("./config.mjs").Config} cfg 設定（parseConfig / loadConfig の戻り値）
 * @param {{merging?: boolean, synced?: boolean, repo?: object}} [ctx] 現在の git の状態（取り込み中か、親の取り込みだけを含むか）
 * ctx.repo を渡すと、git の対象の場所を推定する（target.mjs）。本リポジトリの外なら判定せず、
 *   本リポジトリ内の場所が分かれば、ctx.repo.state(dir) が返すその場所のブランチと状態で判定する
 * @returns {string|null} 拒否理由（許可なら null）
 */
export function judge(command, branch, cfg, ctx = {}) {
  const segments = splitSegments(stripHeredocs(command));
  const targets = segmentTargets(segments, ctx.repo);
  const current = { ...ctx, branch };
  for (const [i, { text }] of segments.entries()) {
    const t = tokenize(text);
    if (t[0] === "gh" && t[1] === "pr" && t[2] === "merge") return "gh pr merge";
    if (t[0] !== "git" || targets[i].outside) continue;
    const { dir } = targets[i];
    const at = (dir && dir !== ctx.repo.cwd && ctx.repo.state?.(dir)) || current;
    const here = resolveBranch(cfg, at.branch);
    const onProtected = !!here?.protected;
    const { sub, args } = gitSub(t);
    if (onProtected && (isFastForwardSelf(sub, args, at.branch) || isUpstreamSync(sub, args, at.branch, cfg, at))) continue;
    if (sub === "push") {
      const noTarget = !args.some((a) => !a.startsWith("-") && a !== "origin"); // git push / git push origin など宛先なし
      const prot = pushTargets(args, cfg, (e) => e.protected);
      if (prot.length || (onProtected && noTarget)) return `git push to protected branch ${(prot[0] ?? at.branch)}`;
      // 直接コミット型（release/* 等）への強制 push は履歴を書き換えるので拒否する
      if (isForce(args) && (pushTargets(args, cfg, isDirectType).length || (noTarget && here && isDirectType(here)))) return `force push to direct branch`;
    }
    if (onProtected && ["merge", "commit", "cherry-pick", "push", "pull"].includes(sub)) return `git ${sub} on protected branch ${at.branch}`;
    const created = createdBranch(sub, args);
    const bad = created && checkCreation(created, at.branch, cfg);
    if (bad) return bad;
  }
  return null;
}

export const denyMessage = (what, tool) =>
  `blocked: ${what}. Use \`node ${tool} start <name>\` (a short name uses the default series; a full name such as release/v1 picks the series; it creates the correctly named branch and a worktree), commit there, then \`node ${tool} finish\` (opens a PR when the branch requires one). Do not change protected branches directly. To only catch up with the remote, use \`git pull --ff-only\`.`;
