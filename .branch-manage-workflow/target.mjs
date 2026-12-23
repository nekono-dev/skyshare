// コマンドの各区切りが、本リポジトリの外（使い捨てや別のリポジトリ）を対象にするかを推定する。
// 実行前の文字列しか見られないため、外だと確かめられたものだけを true にし、分からないものは false（従来どおり判定する）。
// ファイルや git への問い合わせは repo として受け取る:
//   cwd: コマンドを実行する場所
//   probe(dir): 実在しなければ null、本リポジトリ（同じ origin の別の複製を含む）なら "inside"、それ以外は "outside"
//   hasGit(dir): すでに git リポジトリか
//   isProject(word, base): word（URL またはパス）が本リポジトリを指すか
import path from "node:path"

// mktemp -d で作る場所を表す仮のパス（実行前なので実際の名前は分からない）
const SCRATCH = "/__bmw_scratch__"
// このサブコマンドの引数に本リポジトリが現れたら、別の場所から本リポジトリを操作できるので、全体を緩めない
const REMOTE_SUBS = new Set([
  "clone",
  "remote",
  "push",
  "pull",
  "fetch",
  "submodule",
  "config",
])
// git init / clone で、次の語を値として取るオプション（作る場所と取り違えないようにする）
const VALUE_FLAGS = new Set([
  "-b",
  "--branch",
  "--initial-branch",
  "--depth",
  "-o",
  "--origin",
  "-c",
  "--config",
  "--template",
  "--separate-git-dir",
])

const unquote = w => w.replace(/^(["'])(.*)\1$/, "$2")

/**
 * @param {{text: string, before: string, after: string}[]} segments コマンドの区切り（前後の区切り記号つき）
 * @returns {boolean[]} 区切りごとに、本リポジトリの外を対象にする git コマンドなら true
 */
export function outsideSegments(segments, repo) {
  const none = segments.map(() => false)
  if (
    !repo ||
    segments.some(s => /\bGIT_(DIR|WORK_TREE|COMMON_DIR)=/.test(s.text))
  )
    return none

  const vars = new Map() // 変数名 → 値（mktemp -d の結果は仮のパス）
  const created = new Map() // このコマンドで作る場所 → "repo"（新しいリポジトリ）| "dir"（ただのフォルダ）
  let scratches = 0
  let dir = repo.cwd // null は「分からない」

  // 変数を展開する。展開しきれなければ null
  const expand = word => {
    if (word === undefined || /^'.*\$.*'$/.test(word)) return null
    const w = unquote(word).replace(
      /^\$(?:\{(\w+)\}|(\w+))/,
      (m, a, b) => vars.get(a ?? b) ?? m,
    )
    return /[$`*?()"'~\\]/.test(w) ? null : w
  }
  const resolve = (base, word) => {
    const w = expand(word)
    if (!w) return null
    if (path.isAbsolute(w)) return path.normalize(w)
    return base ? path.join(base, w) : null
  }
  const kind = target => {
    if (!target) return null
    for (let p = target; ; p = path.dirname(p)) {
      if (
        created.get(p) === "repo" ||
        (path.dirname(p) === SCRATCH && p !== SCRATCH)
      )
        return "outside"
      if (!p.startsWith(SCRATCH)) {
        const found = repo.probe(p)
        // 実在しない場所は、このコマンドで作るフォルダでなければ分からない
        if (found) return p === target || created.has(target) ? found : null
      }
      if (p === path.dirname(p)) return null
    }
  }
  const create = (target, type) => {
    if (
      target &&
      (target.startsWith(SCRATCH) ||
        !repo.probe(target) ||
        (type === "repo" && !repo.hasGit(target)))
    )
      created.set(target, type)
  }

  // 値が $(mktemp -d …) で、使い捨ての場所だと認められるか。作成先を指定した場合は、親フォルダが本リポジトリの外であることを確かめる。
  // テンプレートに XXX が無いと mktemp は失敗し、変数が空のまま cd が元の場所に残るため、認めない
  const isScratch = value => {
    const m = value.match(/^("?)\$\(\s*mktemp\s+([^()]*?)\s*\)\1$/)
    if (!m) return false
    let directory = false
    let named = false
    let tmpdir
    let template
    const words = m[2].split(/\s+/)
    for (let n = 0; n < words.length; n++) {
      const w = words[n]
      if (w === "-d" || w === "--directory") directory = true
      else if (w === "-t") named = true
      else if (w === "-p") tmpdir = words[++n] ?? ""
      else if (w.startsWith("--tmpdir=")) tmpdir = w.slice("--tmpdir=".length)
      else if (w.startsWith("-") || template !== undefined) return false
      else template = w
    }
    if (!directory) return false
    // -t の名前は、既定の一時フォルダの直下に作る
    if (named)
      return (
        tmpdir === undefined &&
        (template === undefined || /^[\w.-]+$/.test(template))
      )
    if (template === undefined && tmpdir === undefined) return true
    const base = tmpdir === undefined ? dir : resolve(dir, tmpdir)
    if (template === undefined) return kind(base) === "outside"
    const name = expand(template)
    // -p の下のテンプレートに絶対パスは指定できない
    if (
      !/XXX[^/]*$/.test(name ?? "") ||
      (tmpdir !== undefined && (!base || path.isAbsolute(name)))
    )
      return false
    const full = resolve(base, template)
    return !!full && kind(path.dirname(full)) === "outside"
  }

  const result = [...none]
  for (const [i, { text, before, after }] of segments.entries()) {
    if (text.startsWith("#")) continue
    const assign = text.match(/^(?:export\s+)?([A-Za-z_]\w*)=(.*)$/s)
    if (assign) {
      const [, name, value] = assign
      if (isScratch(value)) vars.set(name, `${SCRATCH}/${++scratches}`)
      else if (/^("?)[^\s"'$`]+\1$/.test(value)) vars.set(name, unquote(value))
      else vars.delete(name)
      continue
    }
    const tokens = text.split(/\s+/).filter(Boolean)
    while (
      tokens.length &&
      (/^[A-Za-z_]\w*=/.test(tokens[0]) ||
        tokens[0] === "sudo" ||
        tokens[0] === "env")
    )
      tokens.shift()
    const [cmd] = tokens
    if (cmd === "cd" || cmd === "pushd") {
      // パイプや || の前後の cd は、後続に効くとは限らない
      const certain =
        before !== "|" && before !== "||" && after !== "|" && after !== "||"
      const args = tokens.slice(1).filter(a => !/^\d*[<>]/.test(a))
      const target = certain && args.length === 1 ? resolve(dir, args[0]) : null
      dir = kind(target) ? target : null
      continue
    }
    // サブシェルや if の中などの移動は追えない
    if (/(^|[\s({])(cd|pushd|popd)([\s)};]|$)/.test(text)) {
      dir = null
      continue
    }
    if (cmd === "mkdir") {
      for (const a of tokens.slice(1))
        if (!a.startsWith("-")) create(resolve(dir, a), "dir")
      continue
    }
    if (cmd !== "git") continue

    let at = dir
    let k = 1
    for (; k < tokens.length && tokens[k].startsWith("-"); k++) {
      if (tokens[k] === "-C") at = resolve(at, tokens[++k])
      else if (tokens[k] === "-c") k++
      else if (/^--(git-dir|work-tree)/.test(tokens[k])) {
        at = null
        if (!tokens[k].includes("=")) k++
      }
    }
    const sub = tokens[k]
    const args = tokens.slice(k + 1).filter(a => !/^\d*[<>]/.test(a))
    if (
      REMOTE_SUBS.has(sub) &&
      args.some(
        a => !a.startsWith("-") && repo.isProject(expand(a) ?? unquote(a), at),
      )
    )
      return none
    result[i] = kind(at) === "outside"

    // このコマンドが作る場所を覚える
    const pos = args.filter(
      (a, n) => !a.startsWith("-") && !VALUE_FLAGS.has(args[n - 1]),
    )
    if (sub === "init") create(pos.length ? resolve(at, pos[0]) : at, "repo")
    else if (sub === "clone") {
      const src = expand(pos[0])
      if (src)
        create(
          resolve(at, pos[1] ?? path.basename(src).replace(/\.git$/, "")),
          "repo",
        )
    } else if (sub === "worktree" && args[0] === "add" && result[i]) {
      const paths = args
        .slice(1)
        .filter(
          (a, n, all) =>
            !a.startsWith("-") && !["-b", "-B"].includes(all[n - 1]),
        )
      create(resolve(at, paths[0]), "repo")
    }
  }
  return result
}
