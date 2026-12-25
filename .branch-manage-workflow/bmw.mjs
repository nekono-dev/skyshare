#!/usr/bin/env node
// branch-manage-workflow 最小CLI: start / finish / hook / install / manual
// 出力はエージェントが読むためトークン効率の良い英語で統一する
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { denyMessage, judge } from "./guard.mjs";
import { DEFAULT_MANUAL_FILE, DEFAULT_TEMPLATE, SETUP_PRESETS, TEMPLATES, isStackable, loadConfig, nestedNameRule, parentCandidates, resolveBranch } from "./config.mjs";
import { addHook, addPermission } from "./install.mjs";
import { LANGS, manual, manualFiles } from "./manual.mjs";

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...opts }).trim();
const die = (msg) => {
  console.error(`error: ${msg}`);
  process.exit(1);
};

// 元の作業コピー（メインworktree）のルート
const gitRoot = () => path.resolve(run("git", ["rev-parse", "--git-common-dir"]), "..");
const SELF = fileURLToPath(import.meta.url);
const DIR = ".branch-manage-workflow"; // 導入先リポジトリ内の配備ディレクトリ
const SCRIPTS = ["bmw.mjs", "guard.mjs", "install.mjs", "config.mjs", "manual.mjs", "target.mjs"];

// 設定は配備ディレクトリ（このスクリプトの隣）の config.json。不正なら理由を出して終了
let cfg;
try {
  cfg = loadConfig(path.dirname(SELF));
} catch (e) {
  die(e.message);
}
// start の引数からブランチ名を決める: 設定に該当する名前（固定名・dev/foo など）はそのまま、
// 該当しない短縮名は default のパターンの接頭辞を付ける
function branchNameOf(arg) {
  if (resolveBranch(cfg, arg)) return arg;
  const def = cfg.default && cfg.branches[cfg.default];
  if (arg.includes("/") || !def) die(`"${arg}" matches no entry of branches${def ? "" : " (and default is not set)"}; configured: ${Object.keys(cfg.branches).join(", ")}`);
  return def.prefix + arg;
}
// worktree のディレクトリ名: ブランチ名の / を - にする（dev/foo → dev-foo）
const wtDirOf = (branch) => path.join(gitRoot(), ".worktree", branch.replace(/\//g, "-"));

// 元の作業コピーの Git 無視ファイルを worktree へコピーする（.env 等を使えるようにする）
const SKIP = new Set([".worktree", "node_modules", ".git"]); // 再帰コピーや巨大ディレクトリを避ける
// Python の仮想環境は、中のスクリプト（pip など）が作成場所の絶対パスを持つため、コピーすると元の環境を操作してしまう
const skipCopy = (p) => SKIP.has(path.basename(p)) || existsSync(path.join(p, "pyvenv.cfg"));
function copyIgnored(dest) {
  const root = gitRoot();
  const list = run("git", ["ls-files", "-o", "-i", "--exclude-standard", "--directory"], { cwd: root })
    .split("\n")
    .filter(Boolean)
    .map((p) => p.replace(/\/$/, ""));
  const copied = [];
  for (const rel of list) {
    if (rel.split("/")[0] === ".worktree") continue;
    const to = path.join(dest, rel);
    if (existsSync(to)) continue; // 追跡ファイルとの衝突は上書きしない
    const from = path.join(root, rel);
    if (lstatSync(from).isSymbolicLink() || skipCopy(from)) continue; // シンボリックリンクは対象外
    // verbatimSymlinks: 指定しないと、フォルダ内の相対リンクが元の作業コピーを指す絶対パスに書き換わる
    cpSync(from, to, { recursive: true, verbatimSymlinks: true, filter: (src) => !skipCopy(src) });
    copied.push(rel);
  }
  return copied;
}

// 作業フォルダを新しく作ったときに、config.json の setup（依存の導入など）を順に実行する。
// 出力はエージェントが読むので、失敗時の末尾だけを出す。失敗しても作業フォルダは残し、start は続ける
function runSetup(dir) {
  for (const [i, command] of cfg.setup.entries()) {
    console.error(`setup: ${command}`);
    const r = spawnSync(command, { cwd: dir, shell: true, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024 });
    if (r.status === 0) continue;
    const tail = `${r.stdout ?? ""}${r.stderr ?? ""}`.trim().split("\n").slice(-20).join("\n");
    if (tail) console.error(tail);
    const rest = cfg.setup.slice(i).map((c) => `\`${c}\``).join(", ");
    console.error(`warning: setup failed (${r.error?.message ?? `exit ${r.status ?? r.signal}`}); the worktree is kept. Fix the cause, then run each from ${dir}: ${rest}`);
    return;
  }
}

// 指定ブランチを開いている worktree（メインの作業コピーを含む）のパス。なければ ""
function checkedOutAt(branch, root) {
  let cur = "";
  for (const line of run("git", ["worktree", "list", "--porcelain"], { cwd: root }).split("\n")) {
    if (line.startsWith("worktree ")) cur = line.slice(9);
    else if (line === `branch refs/heads/${branch}`) return cur;
  }
  return "";
}

// ブランチの実際の親。パターン型の親は名前の ID で決まる（feature/blog/api → develop/blog）。origin にあるものを正とする
function parentOf(entry, branch) {
  if (!entry.nested) return entry.parent;
  const candidates = parentCandidates(cfg, entry, branch);
  if (!candidates.length) die(nestedNameRule(entry));
  const found = candidates.filter((c) => {
    const r = spawnSync("git", ["ls-remote", "--exit-code", "--heads", "origin", `refs/heads/${c}`], { cwd: gitRoot(), encoding: "utf8" });
    if (r.status !== 0 && r.status !== 2) die(`cannot reach origin to look up ${c}; ${(r.stderr || "").trim()}`);
    return r.status === 0;
  });
  if (found.length > 1) die(`ambiguous parent for ${branch}: ${found.join(", ")} both exist`);
  if (!found.length) die(`no parent for ${branch} on origin; start ${candidates.join(" or ")} first`);
  return found[0];
}

// 別の作業ブランチの上に重ねたブランチ（start --on）の記録。base は土台のブランチ、tip は土台のコミットのうち取り込み済みの先端。
// finish は手元のブランチを消し、branch.<名前> の設定も一緒に消えるので、専用の項目に置く
const gitOk = (args, cwd) => spawnSync("git", args, { cwd, stdio: "ignore" }).status === 0;
const gitOut = (args, cwd) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8" });
  return r.status === 0 ? r.stdout.trim() : "";
};
const isAncestor = (a, b, cwd) => gitOk(["merge-base", "--is-ancestor", a, b], cwd);
const stackSection = (branch) => `bmw-stack.${branch}`;
function readStack(branch, cwd) {
  const base = gitOut(["config", "--get", `${stackSection(branch)}.base`], cwd);
  return base ? { base, tip: gitOut(["config", "--get", `${stackSection(branch)}.tip`], cwd) } : null;
}
function writeStack(branch, { base, tip }, cwd) {
  run("git", ["config", `${stackSection(branch)}.base`, base], { cwd });
  run("git", ["config", `${stackSection(branch)}.tip`, tip], { cwd });
}
const clearStack = (branch, cwd) => gitOk(["config", "--remove-section", stackSection(branch)], cwd);

// 土台にするブランチを確かめて取得する。リモートの最新から切るので、手元だけのコミットがあれば止める
function fetchStackBase(base, cwd) {
  const ls = spawnSync("git", ["ls-remote", "--exit-code", "--heads", "origin", `refs/heads/${base}`], { cwd, encoding: "utf8" });
  if (ls.status === 2) die(`origin has no ${base}; finish ${base} first, or cut from the parent (without --on) if it was merged`);
  if (ls.status !== 0) die(`cannot reach origin to look up ${base}; ${(ls.stderr || "").trim()}`);
  if (!gitOk(["fetch", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`], cwd)) die(`failed to fetch origin/${base}`);
  const own = gitOut(["rev-list", "--count", `refs/remotes/origin/${base}..refs/heads/${base}`], cwd);
  if (Number(own) > 0) die(`local ${base} has ${own} unpushed commit(s); finish ${base} first`);
}

// 手元にある保護ブランチ（main・develop など）を、origin の最新まで早送りする。exclude は呼び出し側が自分で扱うブランチ。
// 付随的な処理なので、手元だけのコミットがある・編集中のファイルと衝突する・通信できない場合も、警告だけ出して何も変えずに続ける
function syncProtected(root, exclude) {
  const git = (args, cwd = root) => {
    const r = spawnSync("git", args, { cwd, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
    return { ok: r.status === 0, out: (r.stdout ?? "").trim(), err: (r.stderr || r.error?.message || "").trim() };
  };
  const warn = (what, reason) => console.error(`warning: ${what} not updated: ${reason}`);
  const locals = git(["for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads"]).out.split("\n")
    .filter((b) => b && b !== exclude && resolveBranch(cfg, b)?.protected);
  if (!locals.length) return;
  // リモートに無いブランチを fetch に混ぜると全体が失敗するので、先に有無を調べる
  const ls = git(["ls-remote", "--heads", "origin", ...locals.map((b) => `refs/heads/${b}`)]);
  if (!ls.ok) return warn(`local ${locals.join(", ")}`, ls.err);
  const onRemote = new Set(ls.out.split("\n").map((l) => l.split("\t")[1]));
  const branches = locals.filter((b) => onRemote.has(`refs/heads/${b}`));
  if (!branches.length) return;
  const fetched = git(["fetch", "origin", ...branches.map((b) => `+refs/heads/${b}:refs/remotes/origin/${b}`)]);
  if (!fetched.ok) return warn(`local ${branches.join(", ")}`, fetched.err);
  for (const b of branches) {
    const [local, remote] = [`refs/heads/${b}`, `refs/remotes/origin/${b}`];
    if (git(["rev-parse", local]).out === git(["rev-parse", remote]).out) continue;
    if (!isAncestor(local, remote, root)) {
      warn(`local ${b}`, `it has commits not in origin/${b}`);
      continue;
    }
    // 開いているブランチは、そのフォルダのファイルごと進める。開いていなければ位置だけを進める
    const open = checkedOutAt(b, root);
    const r = open ? git(["merge", "--ff-only", "--no-autostash", remote], open) : git(["branch", "-f", "--no-track", b, remote]);
    if (r.ok) console.error(`updated: local ${b} (fast-forwarded to origin/${b})`);
    else warn(`local ${b}`, r.err);
  }
}

// 作業場所を用意する: ブランチがあれば開き（再開）、なければ親から新規に切る。出力は created / resumed
function start(args) {
  const root = gitRoot();
  if (args.some((a) => a === "--base" || a === "--from")) die(`${args.find((a) => a.startsWith("--"))} was removed; pass the full branch name instead (e.g. dev/foo, release/v1)`);
  const onAt = args.indexOf("--on");
  const onArg = onAt < 0 ? null : args[onAt + 1];
  if (onAt >= 0 && (!onArg || onArg.startsWith("--"))) die("--on requires a branch");
  const [name] = onAt < 0 ? args : args.filter((_, i) => i !== onAt && i !== onAt + 1);
  if (!name) die("usage: bmw start <name|branch> [--on <branch>]");
  const branch = branchNameOf(name);
  const entry = resolveBranch(cfg, branch);
  // 重ねる土台（未マージの作業ブランチ）。同じ種類で、親も同じものに限る
  const on = onArg && branchNameOf(onArg);
  if (on) {
    if (!isStackable(entry)) die(`${entry.key} cannot be stacked with --on (it needs a work-branch pattern with pr: required and a single target)`);
    if (on === branch || resolveBranch(cfg, on) !== entry) die(`--on takes another ${entry.key} branch, not ${on}`);
    if (entry.nested && parentOf(entry, on) !== parentOf(entry, branch)) die(`${branch} and ${on} have different parents`);
  }
  // 保護された固定名は作業場所を開かない。リモートに無いときに親から作り直すことだけを許す
  const fixedProtected = entry.protected && !entry.pattern;
  const dieProtected = () => die(`${branch} is protected; start a branch cut from it (${Object.values(cfg.branches).filter((e) => e.parent === branch).map((e) => e.key).join(", ") || "none configured"})`);
  if (fixedProtected && !entry.parent) dieProtected();
  const ok = (a, cwd = root) => { try { run("git", a, { cwd, stdio: "pipe" }); return true; } catch { return false; } };
  // 正本はリモート。存在確認は ls-remote で行い、「無い」と「通信できない」を区別する（後者を「無い」と誤判定して親から作り直すと履歴が分岐するため）
  const ls = spawnSync("git", ["ls-remote", "--exit-code", "--heads", "origin", branch], { cwd: root, encoding: "utf8" });
  if (ls.status !== 0 && ls.status !== 2) die(`cannot reach origin to look up ${branch}; ${(ls.stderr || "").trim()}`);
  const remote = ls.status === 0;
  if (fixedProtected && remote) dieProtected();
  syncProtected(root, branch);
  const hasLocal = ok(["rev-parse", "--verify", "-q", `refs/heads/${branch}`]);
  // 親の参照: origin の最新を優先し、取れなければローカルの親（警告する）。
  // 固定名は作成と同時に push するので、古いかもしれないローカルの親は使わない
  const parentRef = (parent) => {
    if (ok(["fetch", "origin", parent])) return `origin/${parent}`;
    if (!entry.pattern) die(`failed to fetch origin/${parent}; push ${parent} to origin first`);
    console.error(`warning: failed to fetch origin/${parent}; using local ${parent}`);
    return parent;
  };
  // 親に無い独自コミットを持つローカルは未 push の作業とみなして止める
  const assertNoOwnCommits = (parent, base) => {
    const own = Number(run("git", ["rev-list", "--count", branch, `^${base}`], { cwd: root }));
    if (own > 0) die(`local ${branch} has ${own} commit(s) not in ${parent} and origin has no ${branch}; push it (git push -u origin ${branch}) or delete it (git branch -D ${branch}) first`);
  };
  if (fixedProtected) {
    // 親の位置をそのまま push するだけで、新しいコミットは加えない。ローカルのブランチには触れない
    const base = parentRef(entry.parent);
    if (hasLocal) assertNoOwnCommits(entry.parent, base);
    run("git", ["push", "origin", `refs/remotes/${base}:refs/heads/${branch}`], { cwd: root });
    return console.error(`created: ${branch} (from ${entry.parent}; pushed, protected: no worktree)`);
  }
  if (remote && !ok(["fetch", "origin", `+refs/heads/${branch}:refs/remotes/origin/${branch}`])) die(`failed to fetch origin/${branch}`);
  const open = checkedOutAt(branch, root);
  if (remote || open) {
    const stack = readStack(branch, root);
    if (on && stack?.base !== on) die(`${branch} already exists${stack ? ` (stacked on ${stack.base})` : ""}; --on is only for a new branch`);
    if (stack) console.error(`stacked on: ${stack.base}`);
  }
  if (open) {
    // すでに開いている: リモートが先行していれば、その位置までローカルを進める（早送り）。分岐や衝突は手作業を求める
    if (remote && !ok(["merge-base", "--is-ancestor", `origin/${branch}`, branch], open)) {
      if (!ok(["merge-base", "--is-ancestor", branch, `origin/${branch}`], open)) die(`local ${branch} diverged from origin/${branch}; resolve manually in ${open}`);
      if (!ok(["merge", "--ff-only", `origin/${branch}`], open)) die(`cannot fast-forward ${branch} to origin/${branch} (uncommitted changes conflict?); resolve manually in ${open}`);
      console.error(`resumed: ${branch} (already checked out; fast-forwarded to origin/${branch})`);
    } else console.error(`resumed: ${branch} (already checked out)`);
    return console.log(open);
  }
  const dir = wtDirOf(branch);
  if (existsSync(dir)) die(`already exists: ${dir}`);
  let state;
  if (remote) {
    if (hasLocal) {
      // リモートが先行していれば追従し、分岐していれば手作業を求める。ローカルが先行（未 push あり）ならそのまま使う
      if (ok(["merge-base", "--is-ancestor", branch, `origin/${branch}`])) run("git", ["branch", "-f", branch, `origin/${branch}`], { cwd: root });
      else if (!ok(["merge-base", "--is-ancestor", `origin/${branch}`, branch])) die(`local ${branch} diverged from origin/${branch}; resolve manually`);
      run("git", ["worktree", "add", dir, branch], { cwd: root });
    } else run("git", ["worktree", "add", "-b", branch, dir, `origin/${branch}`], { cwd: root });
    state = "resumed";
  } else {
    // リモートに無い: 親の最新 HEAD から作る。親の設定が無い固定名は作れない
    if (!entry.pattern && !entry.parent) die(`branch ${branch} does not exist and cannot be created (no parent in config.json)`);
    if (on) fetchStackBase(on, root);
    const parent = on ?? parentOf(entry, branch);
    const base = on ? `origin/${on}` : parentRef(parent);
    if (hasLocal) {
      // 独自コミットが無ければ残骸なので消して作り直す
      assertNoOwnCommits(parent, base);
      run("git", ["branch", "-D", branch], { cwd: root });
    }
    run("git", ["worktree", "add", "-b", branch, dir, base], { cwd: root });
    clearStack(branch, root); // 同じ名前を以前に使ったときの記録を残さない
    if (on) writeStack(branch, { base: on, tip: run("git", ["rev-parse", "HEAD"], { cwd: dir }) }, root);
    // 固定名と保護されたパターン（develop/* など）は他のブランチの切り出し元になるので、すぐ push する
    if (!entry.pattern || entry.protected) run("git", ["push", "-u", "origin", branch], { cwd: dir });
    state = `created from ${parent}`;
  }
  console.error(`${state === "resumed" ? "resumed" : "created"}: ${branch}${state === "resumed" ? "" : ` (${state.slice(8)})`}`);
  const copied = copyIgnored(dir);
  if (copied.length) console.error(`copied ignored: ${copied.join(", ")}`);
  runSetup(dir);
  console.log(dir);
}

// 宛先（target）ごとに PR を1つ用意する。同じ比較元・比較先の PR が既にあればそのまま使う（push したコミットは PR に反映される）。
// 宛先に無いコミットが1つも無ければ PR は作れないので飛ばす。途中で失敗しても、再実行すれば残りを作れる
function openPrs(targets, branch, cwd) {
  for (const base of targets) {
    console.error(`base: ${base}`);
    const existing = run("gh", ["pr", "list", "--head", branch, "--base", base, "--json", "url", "--jq", ".[0].url"], { cwd });
    if (existing) {
      console.log(existing);
      continue;
    }
    run("git", ["fetch", "origin", base], { cwd, stdio: "pipe" });
    if (run("git", ["rev-list", "--count", `origin/${base}..HEAD`], { cwd }) === "0") console.error(`skipped: no commits to merge into ${base}`);
    else console.log(run("gh", ["pr", "create", "--base", base, "--head", branch, "--fill"], { cwd }));
  }
}

// 作業フォルダと一緒に消えるサブモジュールの git データと、サブモジュールの作業フォルダを列挙する。
// git データは .git/worktrees/<id>/modules/ 配下（deinit 済みも残る）か、サブモジュール内の .git フォルダにある
function submodulesOf(dir) {
  const gitDirs = new Set();
  const workDirs = [];
  const walkModules = (d) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const sub = path.join(d, e.name);
      if (!existsSync(path.join(sub, "HEAD"))) walkModules(sub); // 名前に / を含むサブモジュール
      else {
        gitDirs.add(sub);
        walkModules(path.join(sub, "modules"));
      }
    }
  };
  const walkTree = (d) => {
    for (const entry of run("git", ["ls-files", "--stage", "-z"], { cwd: d, maxBuffer: 64 * 1024 * 1024 }).split("\0")) {
      if (!entry.startsWith("160000 ")) continue;
      const sub = path.join(d, entry.slice(entry.indexOf("\t") + 1));
      if (!existsSync(path.join(sub, ".git"))) continue; // 未初期化
      workDirs.push(sub);
      gitDirs.add(run("git", ["rev-parse", "--absolute-git-dir"], { cwd: sub }));
      walkTree(sub);
    }
  };
  walkModules(path.join(run("git", ["rev-parse", "--absolute-git-dir"], { cwd: dir }), "modules"));
  walkTree(dir);
  return { gitDirs: [...gitDirs], workDirs };
}

// worktree を --force で削除すると失われるもの（理由の一覧。空なら削除してよい）
function lossesOf(dir) {
  const { gitDirs, workDirs } = submodulesOf(dir);
  const losses = [];
  // サブモジュール側の設定で変更が隠れないよう、それぞれの作業フォルダでも調べる
  for (const d of [dir, ...workDirs]) {
    if (run("git", ["status", "--porcelain", "--untracked-files=all", "--ignore-submodules=none"], { cwd: d })) losses.push(`uncommitted or untracked files in ${d}`);
  }
  for (const gitDir of gitDirs) {
    // deinit 済みだと core.worktree の指す先が無いので、--work-tree で上書きする
    const g = (...a) => run("git", [`--git-dir=${gitDir}`, `--work-tree=${gitDir}`, ...a]);
    const unpushed = (...exclude) => g("rev-list", "HEAD", "--branches", "--tags", "--not", "--remotes", ...exclude).split("\n").filter(Boolean);
    let commits = unpushed();
    if (commits.length) {
      // タグだけが指すコミットに固定したサブモジュールもあるので、リモートのタグにあるものは除く
      try {
        const tagged = g("ls-remote", "--tags", "origin").split("\n").map((l) => l.split("\t")[0])
          .filter((sha) => sha && spawnSync("git", [`--git-dir=${gitDir}`, "cat-file", "-e", `${sha}^{commit}`]).status === 0);
        commits = unpushed(...tagged);
      } catch {} // リモートに繋がらなければ、確かめられないので残す
    }
    if (commits.length) losses.push(`${commits.length} unpushed commit(s) in submodule data ${gitDir}`);
    if (g("for-each-ref", "refs/stash")) losses.push(`stash in submodule data ${gitDir}`);
  }
  return losses;
}

// finish 後の作業フォルダを削除する。git はサブモジュールを含む worktree を --force なしでは削除しないため、
// その場合に限り、失われるものが無いことを確かめてから --force を付ける。削除できなければ理由を出して終了する
function removeWorktree(dir, root) {
  // エラー文で原因を判定するので、翻訳されないようにする
  const remove = (...flags) => spawnSync("git", ["worktree", "remove", ...flags, dir], { cwd: root, encoding: "utf8", env: { ...process.env, LC_ALL: "C" } });
  const keep = (reason) => die(`the branch is pushed (and any PR above is created), but the worktree is kept at ${dir}: ${reason}\nSave or discard these, then run finish again.`);
  let r = remove();
  if (r.status !== 0 && r.stderr.includes("containing submodules")) {
    let losses;
    try {
      losses = lossesOf(dir);
    } catch (e) {
      keep(`cannot check the submodules (${e.message})`);
    }
    if (losses.length) keep(`removing it would lose:\n  ${losses.join("\n  ")}`);
    r = remove("--force");
  }
  if (r.status !== 0) keep((r.error?.message ?? r.stderr).trim());
}

// gh pr list の結果。失敗したときは null
function listPrs(branch, state, fields, cwd) {
  const r = spawnSync("gh", ["pr", "list", "--head", branch, "--state", state, "--json", fields], { cwd, encoding: "utf8" });
  if (r.status !== 0) return null;
  try {
    const prs = JSON.parse(r.stdout || "[]");
    return Array.isArray(prs) ? prs : [];
  } catch {
    return [];
  }
}

// 重ねたブランチの PR の宛先を決める（重ねていなければ null）。土台の PR がマージ済みなら、そのマージ先へ移る。
// スカッシュマージなどで土台のコミットがマージ先に無い場合は、差分に混ざるので、push する前に止めて載せ直す手順を出す
function resolveStack(branch, entry, cwd) {
  if (!isStackable(entry)) return null;
  let stack = readStack(branch, cwd);
  if (!stack) {
    // 別の端末で重ねたブランチには記録が無いので、既存の PR の宛先から復元する
    const pr = listPrs(branch, "open", "baseRefName", cwd)?.find((p) => p.baseRefName !== branch && resolveBranch(cfg, p.baseRefName) === entry);
    if (!pr) return null;
    stack = { base: pr.baseRefName, tip: "" };
  }
  let { base, tip } = stack;
  const left = []; // マージ済みになった土台
  while (resolveBranch(cfg, base) === entry) {
    const prs = listPrs(base, "all", "number,state,baseRefName,headRefOid", cwd);
    if (!prs) die(`cannot look up the PR of ${base} with gh; nothing was pushed`);
    const merged = !prs.some((p) => p.state === "OPEN") && prs.find((p) => p.state === "MERGED");
    if (!merged) {
      if (!gitOk(["fetch", "origin", `+refs/heads/${base}:refs/remotes/origin/${base}`], cwd))
        die(`${branch} is stacked on ${base}, but it cannot be fetched from origin and has no merged PR; nothing was pushed. Push ${base}, or to target the parent instead run: git config --remove-section ${stackSection(branch)}`);
      const fork = gitOut(["merge-base", "HEAD", `origin/${base}`], cwd);
      // 土台が書き換えられて古いコミットだけが残っている場合は、記録した先端のほうが新しいので保つ
      if (fork && (!tip || !isAncestor(tip, "HEAD", cwd) || isAncestor(tip, fork, cwd))) tip = fork;
      break;
    }
    const next = merged.baseRefName;
    if (left.includes(next) || next === base) die(`cannot follow the merged PRs of ${base}; nothing was pushed`);
    if (!gitOk(["fetch", "origin", `+refs/heads/${next}:refs/remotes/origin/${next}`], cwd)) die(`${base} was merged into ${next}, but origin/${next} cannot be fetched; nothing was pushed`);
    // 土台のブランチは消えていることがあるので、PR の先端を取得する
    if (!gitOk(["cat-file", "-e", `${merged.headRefOid}^{commit}`], cwd)) gitOk(["fetch", "origin", `refs/pull/${merged.number}/head`], cwd);
    const fork = gitOut(["merge-base", "HEAD", merged.headRefOid], cwd);
    const stale = [tip, fork].filter((c) => c && isAncestor(c, "HEAD", cwd) && !isAncestor(c, `origin/${next}`, cwd));
    if (stale.length) {
      const upstream = stale.length > 1 && isAncestor(stale[0], stale[1], cwd) ? stale[1] : stale[0];
      die(`${base} was merged into ${next}, but ${branch} still contains its commits; nothing was pushed. In ${cwd} run: git rebase --onto origin/${next} ${upstream}\nResolve conflicts and re-test, then run finish again (it updates the remote branch and the PR target).`);
    }
    left.push(base);
    base = next;
    tip = gitOut(["merge-base", "HEAD", `origin/${next}`], cwd);
  }
  return { base, tip, left, stacked: resolveBranch(cfg, base) === entry };
}

// 重ねたブランチを push する。載せ直した後は履歴が変わるので上書きする。
// ただし、上書きされる内容が手元のブランチにあったもの（履歴に残っている）の場合に限り、他の人のコミットは消さない
function pushStacked(branch, cwd) {
  const old = gitOut(["rev-parse", "--verify", "-q", `refs/remotes/origin/${branch}`], cwd);
  const rewritten = old && !isAncestor(old, "HEAD", cwd) && gitOut(["reflog", "show", "--format=%H", branch], cwd).split("\n").includes(old);
  run("git", ["push", "-u", ...(rewritten ? [`--force-with-lease=refs/heads/${branch}:${old}`] : []), "origin", branch], { cwd });
}

// 取り込む: 居るブランチの設定に従う。PR は required なら必ず、optional は --pr のときだけ、none は作らない（push のみ）
function finish(args) {
  const root = gitRoot();
  const flags = new Set(args.filter((a) => a.startsWith("--")));
  const unknown = [...flags].filter((f) => f !== "--pr" && f !== "--no-pr");
  if (unknown.length) die(`unknown option: ${unknown[0]}`);
  const [name] = args.filter((a) => !a.startsWith("--"));
  const cwd = name ? wtDirOf(branchNameOf(name)) : process.cwd();
  const branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd });
  const entry = resolveBranch(cfg, branch);
  if (!entry) die(`branch ${branch} matches no entry of branches (${Object.keys(cfg.branches).join(", ")})`);
  if (entry.protected && !entry.pattern) die(`${branch} is protected; there is nothing to finish`);
  if (flags.has("--pr") && flags.has("--no-pr")) die("--pr and --no-pr conflict");
  if (flags.has("--no-pr") && entry.pr === "required") die(`${entry.key} requires a PR; --no-pr is not allowed`);
  if (flags.has("--pr") && entry.pr === "none") die(`${entry.key} does not create PRs (pr: none)`);
  const doPr = entry.pr === "required" || (entry.pr === "optional" && flags.has("--pr"));
  const targets = !doPr ? [] : entry.nested ? [parentOf(entry, branch)] : entry.target;
  if (doPr && !targets.length) die(`${entry.key} has no parent to open a PR against`);
  if (run("git", ["status", "--porcelain"], { cwd })) die("uncommitted changes");
  const stack = doPr ? resolveStack(branch, entry, cwd) : null;
  if (stack) {
    pushStacked(branch, cwd);
    // 土台がマージされたら、土台に向けていた PR の宛先を変える（GitHub が変更済みの場合もある）
    const prs = listPrs(branch, "open", "number,baseRefName", cwd) ?? [];
    const old = prs.find((p) => stack.left.includes(p.baseRefName));
    // gh pr edit は、古い gh では廃止済みの機能（Projects classic）を参照して失敗するので使わない
    if (old && !prs.some((p) => p.baseRefName === stack.base)) run("gh", ["api", "-X", "PATCH", `repos/{owner}/{repo}/pulls/${old.number}`, "-f", `base=${stack.base}`, "--silent"], { cwd });
    openPrs([stack.base], branch, cwd);
    if (stack.stacked) writeStack(branch, stack, cwd);
    else clearStack(branch, cwd);
  } else run("git", ["push", "-u", "origin", branch], { cwd });
  if (stack) console.error(stack.stacked ? `stacked on: ${stack.base}; merge its PR first` : `no longer stacked: the PR targets ${stack.base}`);
  else if (doPr) openPrs(targets, branch, cwd);
  else console.error(`pushed: ${branch} (no PR)`);
  // .worktree 配下の作業場所だけ片付ける（メインの作業コピーや他の場所は残す）。
  // 片付けた場合は、push 済み（origin と同じ位置）のローカルブランチも消す。再開は常にリモートから行う
  const rel = path.relative(path.join(root, ".worktree"), cwd);
  if (rel && !rel.startsWith("..") && !path.isAbsolute(rel)) {
    const synced = run("git", ["rev-parse", "HEAD"], { cwd }) === run("git", ["rev-parse", `refs/remotes/origin/${branch}`], { cwd });
    removeWorktree(cwd, root);
    if (synced) {
      run("git", ["branch", "-D", branch], { cwd: root });
      console.error(`done: worktree and local branch removed (resume from origin/${branch}). return to the original checkout: cd ${root}`);
    } else console.error(`done: worktree removed; local ${branch} kept (differs from origin/${branch}). return to the original checkout: cd ${root}`);
  } else console.error("done: worktree and local branch kept (not under .worktree)");
  syncProtected(root, branch);
}

// 起点ブランチ上での「上位ブランチの取り込み」の状態を調べる（guard の例外判定用）
function upstreamState(branch, cwd) {
  const e = resolveBranch(cfg, branch);
  const upper = e?.protected ? e.parent : null;
  if (!upper) return {};
  const ok = (a) => { try { return run("git", a, { cwd, stdio: ["ignore", "pipe", "ignore"] }); } catch { return null; } };
  const merging = ok(["rev-parse", "-q", "--verify", "MERGE_HEAD"]) !== null;
  // 未 push のコミットがあり、そのうち上位に無い（=自前の）通常コミットが無ければ、取り込みだけの状態
  const ahead = ok(["rev-list", `origin/${branch}..HEAD`]);
  const own = ok(["rev-list", "--no-merges", `origin/${branch}..HEAD`, `^origin/${upper}`]);
  return { merging, synced: !!ahead && own === "" };
}

// フックが「コマンドの対象はどこで、どのブランチか」を調べるための問い合わせ（target.mjs）。
// 本リポジトリは、このスクリプトが置かれたリポジトリ。特定できなければ null（すべて本リポジトリとして判定する）
function repoProbe(cwd) {
  const git = (dir, ...a) => {
    const r = spawnSync("git", ["-C", dir, ...a], { encoding: "utf8" });
    return r.status === 0 ? r.stdout.trim() : "";
  };
  const isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return false; } };
  const commonDir = (dir) => {
    const d = git(dir, "rev-parse", "--git-common-dir");
    return d ? realpathSync(path.resolve(dir, d)) : "";
  };
  // 表記の違い（ssh と https、末尾の .git）を揃える
  const normalize = (url) => url.replace(/^[a-z+]+:\/\//i, "").replace(/^[^/@]+@/, "").replace(":", "/").replace(/(\.git)?\/*$/, "").toLowerCase();
  const here = path.dirname(SELF);
  const own = commonDir(here);
  if (!own) return null;
  const origin = git(here, "remote", "get-url", "origin");
  const sameOrigin = (url) => !!origin && !!url && normalize(url) === normalize(origin);
  const probe = (dir) => {
    if (!isDir(dir)) return null;
    return commonDir(dir) === own || sameOrigin(git(dir, "remote", "get-url", "origin")) ? "inside" : "outside";
  };
  const state = (dir) => {
    const branch = git(dir, "rev-parse", "--abbrev-ref", "HEAD");
    return branch ? { ...upstreamState(branch, dir), branch } : null;
  };
  return {
    cwd,
    probe,
    state,
    hasGit: (dir) => existsSync(path.join(dir, ".git")) || existsSync(path.join(dir, "HEAD")),
    isProject: (word, base) => {
      if (sameOrigin(word)) return true;
      if (!base && !path.isAbsolute(word)) return false;
      return probe(path.resolve(base ?? "/", word)) === "inside";
    },
  };
}

// PreToolUse フック: stdin の JSON を判定し、拒否時のみ deny を JSON で返す（Claude Code / Codex 共通形式）
function hook() {
  let input = {};
  try {
    input = JSON.parse(readFileSync(0, "utf8"));
  } catch {
    return; // 解釈できない入力は通す（作業を止めない）
  }
  const command = input.tool_input?.command;
  if (typeof command !== "string") return;
  const cwd = input.cwd ?? process.cwd();
  let branch = "";
  try {
    branch = run("git", ["rev-parse", "--abbrev-ref", "HEAD"], { cwd, stdio: ["ignore", "pipe", "ignore"] });
  } catch {}
  const what = judge(command, branch, cfg, { ...upstreamState(branch, cwd), repo: repoProbe(cwd) });
  if (!what) return;
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: "deny",
      permissionDecisionReason: denyMessage(what, `${DIR}/bmw.mjs`),
    },
  }));
}

// SessionStart フック（Codex 用）: 手順書を読むよう案内する。
// モデルによっては SKILL の説明文だけでは読みに行かず、元の作業コピーを直接編集してしまうため
// 「質問だけなら不要」とは書かない（ファイルを読まずに答える原因になった）
function context() {
  console.log(JSON.stringify({
    hookSpecificOutput: {
      hookEventName: "SessionStart",
      additionalContext: "Before changing any file in this repo, read and follow the `bmw-workflow` skill (.agents/skills/bmw-workflow/SKILL.md). To continue earlier work on a branch, `start` that same branch.",
    },
  }));
}

// エージェント向け SKILL。クライアントごとにシェルの作業フォルダの扱いが違うため文面を分け、それぞれが読む場所へ置く
const SKILLS = [
  { src: "skills/claude/SKILL.md", dest: ".claude/skills/bmw-workflow/SKILL.md" },
  { src: "skills/codex/SKILL.md", dest: ".agents/skills/bmw-workflow/SKILL.md" },
];

// 既存の config.json に setup が無ければ追記する。他の項目の書き方を崩さないよう、末尾の "}" の前に差し込む
function addSetup(file, preset) {
  const text = readFileSync(file, "utf8");
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    return "kept (--setup skipped: invalid JSON)";
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "kept (--setup skipped: not an object)";
  if ("setup" in raw) return "kept (--setup ignored; setup already exists)";
  const sep = Object.keys(raw).length ? "," : "";
  writeFileSync(file, text.replace(/\s*\}\s*$/, () => `${sep}\n  "setup": ${JSON.stringify(SETUP_PRESETS[preset])}\n}\n`));
  return `added setup (${preset})`;
}

// 導入先リポジトリへスクリプトを配備し、Claude Code / Codex の設定にフックを追加する（既存設定は保持）
// 使い方: bmw install [導入先リポジトリ] [--template <雛形>] [--setup <プリセット>] [--no-allow-finish]（導入先は省略時、現在のリポジトリ）
function install(args) {
  // 引数の誤りは、何も書き込む前に止める
  let target;
  let template = null;
  let preset = null;
  let allowFinish = true;
  const names = Object.keys(TEMPLATES).join(", ");
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--template") {
      template = args[++i];
      if (!template || !Object.hasOwn(TEMPLATES, template)) die(`--template must be one of ${names}`);
    } else if (args[i] === "--setup") {
      preset = args[++i];
      if (!preset || !Object.hasOwn(SETUP_PRESETS, preset)) die(`--setup must be one of ${Object.keys(SETUP_PRESETS).join(", ")}`);
    } else if (args[i] === "--no-allow-finish") allowFinish = false;
    else if (args[i].startsWith("--") || target) die(`unknown argument: ${args[i]}`);
    else target = args[i];
  }
  const root = target ? run("git", ["rev-parse", "--show-toplevel"], { cwd: path.resolve(target) }) : gitRoot();
  const dest = path.join(root, DIR);
  const srcDir = path.dirname(SELF);
  mkdirSync(dest, { recursive: true });
  if (realpathSync(srcDir) !== realpathSync(dest)) {
    for (const f of SCRIPTS) cpSync(path.join(srcDir, f), path.join(dest, f));
    // SKILL はスクリプトと同じく配布物なので、更新のたびに上書きする
    for (const s of SKILLS) {
      const out = path.join(root, s.dest);
      mkdirSync(path.dirname(out), { recursive: true });
      cpSync(path.join(srcDir, s.src), out);
      console.log(`${s.dest}: deployed`);
    }
  } else {
    console.error("note: running from the deployed copy; scripts and skills were not updated. To update, run: npx -y github:nekono-dev/branch-manage-workflow install");
  }
  console.log(`${DIR}/: ${SCRIPTS.join(", ")} deployed`);
  const cfgFile = path.join(dest, "config.json");
  if (!existsSync(cfgFile)) {
    const name = template ?? DEFAULT_TEMPLATE;
    const initial = preset ? { ...TEMPLATES[name], setup: SETUP_PRESETS[preset] } : TEMPLATES[name];
    writeFileSync(cfgFile, JSON.stringify(initial, null, 2) + "\n");
    console.log(`${DIR}/config.json: created (template: ${name}${preset ? `, setup: ${preset}` : ""})`);
    // 雛形の固定名（develop など）がまだ無いと start できないので、作り方を案内する
    for (const [key, v] of Object.entries(TEMPLATES[name].branches)) {
      if (key.includes("*") || !v.parent) continue;
      const exists = [`refs/heads/${key}`, `refs/remotes/origin/${key}`].some((ref) => spawnSync("git", ["rev-parse", "--verify", "-q", ref], { cwd: root }).status === 0);
      if (!exists) console.error(`note: branch ${key} does not exist; after committing these files to ${v.parent}, run: git branch ${key} ${v.parent} && git push -u origin ${key}`);
    }
  } else {
    const ignored = template ? " (--template ignored; config.json already exists)" : "";
    console.log(`${DIR}/config.json: ${preset ? addSetup(cfgFile, preset) : "kept"}${ignored}`);
  }
  if (preset === "pnpm") console.error("note: --setup pnpm is beta");
  // 配備先の設定からマニュアルを生成する（install と更新のたびに最新にする）。
  // 英語版の出力先は設定の manualFile（既定 docs/branch-rule.md）、日本語版は同じ場所の _ja 付き。互いに切り替えリンクを持つ
  let files = manualFiles(DEFAULT_MANUAL_FILE);
  try {
    const c = loadConfig(dest);
    files = manualFiles(c.manualFile);
    for (const lang of LANGS) {
      const out = path.join(root, files[lang]);
      mkdirSync(path.dirname(out), { recursive: true });
      writeFileSync(out, manual(c, lang, path.basename(files[lang === "ja" ? "en" : "ja"])));
      console.log(`${files[lang]}: generated`);
    }
  } catch (e) {
    console.log(`${files.en}, ${files.ja}: skipped (${e.message})`);
  }
  // 作業用 worktree の置き場（.worktree/）を git の管理対象外にする。既に書いてあれば何もしない
  const giFile = path.join(root, ".gitignore");
  const giText = existsSync(giFile) ? readFileSync(giFile, "utf8") : "";
  if (giText.split(/\r?\n/).some((l) => [".worktree", ".worktree/", "/.worktree", "/.worktree/"].includes(l.trim()))) {
    console.log(".gitignore: kept (.worktree/ already ignored)");
  } else {
    writeFileSync(giFile, `${giText}${giText && !giText.endsWith("\n") ? "\n" : ""}.worktree/\n`);
    console.log(".gitignore: added .worktree/");
  }
  // worktree でも、どのクライアントでも同じ形で解決できるよう git からルートを引く
  // node が無い環境ではフックが静かに無効化されないよう、終了コード 2（ブロック）で理由を出して止める
  const command = `command -v node >/dev/null 2>&1 || { echo "node not found: bmw hook disabled" >&2; exit 2; }; node "$(git rev-parse --show-toplevel)/${DIR}/bmw.mjs" hook`;
  for (const f of [".claude/settings.json", ".codex/hooks.json"]) {
    try {
      console.log(`${f}: ${addHook(path.join(root, f), command)}`);
    } catch (e) {
      console.log(`${f}: skipped (${e.message})`);
    }
  }
  // 案内を出すだけなので、node が無くても起動は妨げない（PreToolUse 側が理由を出して止める）
  const contextCommand = `command -v node >/dev/null 2>&1 || exit 0; node "$(git rev-parse --show-toplevel)/${DIR}/bmw.mjs" context`;
  try {
    console.log(`.codex/hooks.json SessionStart: ${addHook(path.join(root, ".codex/hooks.json"), contextCommand, null, "SessionStart")}`);
  } catch (e) {
    console.log(`.codex/hooks.json SessionStart: skipped (${e.message})`);
  }
  // Claude Code の自動判定に finish（push と PR 作成）が止められないよう、許可ルールを足す
  if (!allowFinish) console.log(".claude/settings.json permissions: skipped (--no-allow-finish)");
  else try {
    console.log(`.claude/settings.json permissions: ${addPermission(path.join(root, ".claude/settings.json"), `Bash(node ${DIR}/bmw.mjs finish:*)`)}`);
  } catch (e) {
    console.log(`.claude/settings.json permissions: skipped (${e.message})`);
  }
  try {
    run("gh", ["--version"], { stdio: "pipe" });
  } catch {
    console.error("warning: gh (GitHub CLI) not found; `finish` needs it to create PRs");
  }
  console.error(`note: commit ${DIR}/, the hook settings and the skills so worktrees contain them. Codex requires trusting the hooks manually.`);
}

// 運用マニュアルを出力する。--lang ja|en で1言語だけ、省略すると日本語・英語の両方。
// 標準出力へ出すか、--out <file> でファイルへ保存する（両言語のときは install と同じく、<file> が英語版、同じ場所の _ja 付きが日本語版で、互いに切り替えリンクを持つ）
function manualCmd(args) {
  const opt = (name) => {
    const i = args.indexOf(name);
    if (i < 0) return null;
    if (!args[i + 1]) die(`${name} requires a value`);
    return args[i + 1];
  };
  const lang = opt("--lang");
  if (lang && !LANGS.includes(lang)) die(`--lang must be one of ${LANGS.join(", ")}`);
  const file = opt("--out");
  const write = (f, text) => {
    const out = path.resolve(f);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, text);
    console.error(`written: ${out}`);
  };
  if (lang) return file ? write(file, manual(cfg, lang)) : process.stdout.write(manual(cfg, lang));
  if (!file) return process.stdout.write(LANGS.map((l) => manual(cfg, l)).join("\n---\n\n"));
  const files = manualFiles(file);
  for (const l of LANGS) write(files[l], manual(cfg, l, path.basename(files[l === "ja" ? "en" : "ja"])));
}

const [cmd] = process.argv.slice(2);
if (cmd === "start") start(process.argv.slice(3));
else if (cmd === "finish") finish(process.argv.slice(3));
else if (cmd === "hook") hook();
else if (cmd === "context") context();
else if (cmd === "install") install(process.argv.slice(3));
else if (cmd === "manual") manualCmd(process.argv.slice(3));
else die("usage: bmw <start|finish|hook|context|install|manual> [name] [--pr|--no-pr]");
