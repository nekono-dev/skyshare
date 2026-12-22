// 設定（.branch-manage-workflow/config.json）の読み込みと検証
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

export const DEFAULT_MANUAL_FILE = "docs/branch-rule.md" // install が生成するマニュアル（英語版）の出力先（リポジトリルートからの相対パス）。日本語版は同じ場所の _ja 付き
export const PR_MODES = ["required", "optional", "none"]
// install が最初に作る config.json の雛形（install の --template で選ぶ）
export const TEMPLATES = {
  gitflow: {
    default: "feature/*",
    branches: {
      main: { protected: true },
      develop: { parent: "main", protected: true, pr: "none" },
      "feature/*": { parent: "develop" },
      "release/*": { parent: "develop", target: ["main", "develop"] },
      "hotfix/*": { parent: "main", target: ["main", "develop"] },
    },
  },
  oneflow: {
    default: "feature/*",
    branches: { main: { protected: true }, "feature/*": { parent: "main" } },
  },
  cgflow: {
    branches: {
      main: { protected: true },
      "develop/*": { parent: "main", protected: true },
      "hotfix/*": { parent: "main", protected: true },
      "feature/*": { parent: ["develop/*", "hotfix/*"] },
    },
  },
}
export const DEFAULT_TEMPLATE = "gitflow"
export const INITIAL_CONFIG = TEMPLATES[DEFAULT_TEMPLATE]
// install の --setup で選ぶ依存導入コマンドのプリセット。指定しなければ setup は書き込まない。
// 対象を作業フォルダに限る。限らないと、package.json が無いブランチでは親フォルダ（元の作業コピー）へ
// さかのぼって、そちらの node_modules を書き換える。npm の --prefix はグローバル設定の参照先まで変えるので使わない
export const SETUP_PRESETS = {
  npm: [`node -e "require('fs').accessSync('package.json')" && npm ci`],
  pnpm: ["pnpm --dir . install --frozen-lockfile"], // beta
}

// 設定は branches をルートにし（ほかの全体の項目は default、manualFile、setup）、キーは固定名（main）か末尾が /* のパターン（dev/*）。
// 各ブランチのキーは次の4つだけで、既定値はどのブランチでも同じ（ほかのキーは無視する）。
//   parent    切り出し元（根のブランチは書かない）。固定名か、パターン（"develop/*"）またはそのリスト。
//             パターンを指す場合、ブランチ名は <接頭辞><ID>/<名前>（ID は親の "*" に当たる任意の文字列。feature/blog/api の親は develop/blog）
//   target    finish の PR の宛先のリスト（固定名のみ。省略すると parent だけ）。宛先ごとに PR を1つ作る
//   protected 直接の commit・merge・push を禁止する（既定 false）。固定名は finish もできない。パターンは start で作成して push し、finish で PR を作れる
//   pr        finish で PR を作るか（required=必ず / optional=--pr のとき / none=作らない。既定 required）

/** 直接コミット型か（保護されておらず、finish で PR が必須でない。例: release/*） */
export const isDirectType = e => !e.protected && e.pr !== "required"

/** ブランチ名に該当する設定を返す（固定名を優先し、次にパターン）。なければ null */
export function resolveBranch(cfg, name) {
  if (typeof name !== "string" || !name) return null
  const fixed = cfg.branches[name]
  if (fixed) return fixed
  return (
    Object.values(cfg.branches).find(
      e =>
        e.pattern && name.length > e.prefix.length && name.startsWith(e.prefix),
    ) ?? null
  )
}

/**
 * パターン型の親を持つ枝の、親ブランチ名の候補。名前は <接頭辞><ID>/<名前> で、ID は親の "*" に当たる任意の文字列。
 * ID は "/" を含めるので、区切れる位置すべてを候補にする（どれが親かは、実在するかで決める）。形が合わなければ空
 */
export function parentCandidates(cfg, entry, branch) {
  const seg = branch.slice(entry.prefix.length).split("/")
  if (seg.some(s => !s)) return []
  return seg
    .slice(1)
    .flatMap((_, i) =>
      entry.parents.map(
        p => cfg.branches[p].prefix + seg.slice(0, i + 1).join("/"),
      ),
    )
}

/** パターン型の親を持つ枝の名前の規則（エラー表示用） */
export const nestedNameRule = entry =>
  `name it ${entry.prefix}<id>/<name>, where <id> is the "*" part of its parent ${entry.parents.join(" or ")}`

const fail = msg => {
  throw new Error(`config: ${msg}`)
}

/** 読み込み済みの JSON（オブジェクト）を検証し、正規化した設定を返す。不正な内容は例外 */
export function parseConfig(raw) {
  for (const old of ["bases", "defaultBase", "prefix"])
    if (old in raw) fail(`"${old}" was removed; use "branches" (see README)`)
  const {
    branches: rawBranches,
    default: def,
    manualFile = DEFAULT_MANUAL_FILE,
    setup = [],
  } = raw
  if (
    !rawBranches ||
    typeof rawBranches !== "object" ||
    Array.isArray(rawBranches) ||
    !Object.keys(rawBranches).length
  )
    fail("branches must be a non-empty object")
  // 出力先はリポジトリ内の相対パスのみ（絶対パスや .. での外部への書き出しは拒否する）
  if (
    typeof manualFile !== "string" ||
    !manualFile ||
    path.isAbsolute(manualFile) ||
    manualFile.split(/[\\/]/).includes("..")
  )
    fail("manualFile must be a relative path inside the repository")
  if (
    !Array.isArray(setup) ||
    !setup.every(s => typeof s === "string" && s.trim())
  )
    fail("setup must be a list of commands")

  const branches = {}
  for (const [key, v = {}] of Object.entries(rawBranches)) {
    if (!v || typeof v !== "object" || Array.isArray(v))
      fail(`"${key}" must be an object`)
    const pattern = key.includes("*")
    if (pattern ? !/^[^*]+\/\*$/.test(key) : !key.trim())
      fail(`"${key}" must be a branch name or a pattern ending with "/*"`)
    if (v.protected !== undefined && typeof v.protected !== "boolean")
      fail(`protected of "${key}" must be a boolean`)
    if (v.pr !== undefined && !PR_MODES.includes(v.pr))
      fail(`pr of "${key}" must be one of ${PR_MODES.join(", ")}`)
    const parents = v.parent === undefined ? [] : [v.parent].flat()
    if (
      v.parent !== undefined &&
      !(parents.length && parents.every(p => typeof p === "string" && p))
    )
      fail(`parent of "${key}" must be a branch name, or a list of patterns`)
    if (
      v.target !== undefined &&
      !(
        Array.isArray(v.target) &&
        v.target.length &&
        v.target.every(t => typeof t === "string" && t)
      )
    )
      fail(`target of "${key}" must be a non-empty list of branch names`)
    if (v.target && new Set(v.target).size !== v.target.length)
      fail(`target of "${key}" has duplicates`)
    if (v.target !== undefined && v.pr === "none")
      fail(`"${key}" creates no PR (pr: none); remove target`)
    branches[key] = {
      target: v.target ?? null,
      key,
      pattern,
      prefix: pattern ? key.slice(0, -1) : null,
      parents,
      parent: null,
      protected: v.protected ?? false,
      pr: v.pr ?? "required",
    }
  }
  const entries = Object.values(branches)
  const patterns = entries.filter(e => e.pattern)
  // パターンの重なり、パターンに該当する固定名は曖昧になるため拒否する
  for (const a of patterns) {
    for (const b of patterns)
      if (a !== b && a.prefix.startsWith(b.prefix))
        fail(`patterns overlap: "${a.key}" and "${b.key}"`)
    for (const f of entries)
      if (!f.pattern && f.key.startsWith(a.prefix))
        fail(`"${f.key}" matches pattern "${a.key}"`)
  }
  for (const e of entries) {
    if (e.pattern && !e.parents.length)
      fail(`pattern "${e.key}" requires parent`)
    const ps = e.parents.map(
      p =>
        branches[p] ??
        fail(`parent "${p}" of "${e.key}" must be listed in branches`),
    )
    // 親は「固定名1つ」か「パターン（1つ以上）」のどちらか
    e.nested = ps.some(p => p.pattern)
    if (e.nested) {
      if (!e.pattern || !ps.every(p => p.pattern))
        fail(
          `parent of "${e.key}": a list or pattern parent is only for a pattern, and every parent must be a pattern`,
        )
      if (e.target)
        fail(
          `"${e.key}" has a pattern parent; its PR target is that parent (remove target)`,
        )
    } else if (ps.length > 1)
      fail(
        `parent of "${e.key}" must be one branch name, or a list of patterns`,
      )
    else e.parent = e.parents[0] ?? null
  }
  for (const e of entries) {
    e.target ??= e.parent ? [e.parent] : []
    for (const t of e.target)
      if (
        t !== e.parent &&
        (!branches[t] || branches[t].pattern || t === e.key)
      )
        fail(
          `target "${t}" of "${e.key}" must be another branch name listed in branches`,
        )
    for (const p of e.parents.map(k => branches[k])) {
      if (e.nested && branches[p.parents[0]]?.pattern)
        fail(
          `"${p.key}" must be cut from a fixed branch to be a parent of "${e.key}"`,
        )
      if (isDirectType(e) && isDirectType(p))
        fail(
          `"${e.key}" (direct) cannot be cut from "${p.key}" (direct); a direct branch may only be cut from a protected branch or a branch that requires PRs`,
        )
    }
    // 固定名の親をたどって自分に戻る（循環）場合は図を描けないので拒否する
    for (let cur = e, n = 0; cur.parent; cur = branches[cur.parent])
      if (cur.parent === e.key || ++n > entries.length)
        fail(`parent cycle at "${e.key}"`)
  }
  if (
    def !== undefined &&
    !(branches[def]?.pattern && branches[def].parents.length)
  )
    fail(`default "${def}" must be a pattern in branches that has parent`)
  return { default: def ?? null, manualFile, setup, branches }
}

/** dir 直下の config.json を読む。なければ初期設定。不正な内容は例外 */
export function loadConfig(dir) {
  const file = path.join(dir, "config.json")
  let raw = INITIAL_CONFIG
  if (existsSync(file)) {
    try {
      raw = JSON.parse(readFileSync(file, "utf8"))
    } catch {
      throw new Error(`invalid JSON: ${file}`)
    }
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    fail("config.json must be an object")
  return parseConfig(raw)
}
