// 設定（.branch-manage-workflow/config.json）の読み込みと検証
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"

export const DEFAULT_MANUAL_FILE = "docs/branch-rule.md" // install が生成するマニュアル（英語版）の出力先（リポジトリルートからの相対パス）。日本語版は同じ場所の _ja 付き
export const PR_MODES = ["required", "optional", "none"]
// install が最初に作る config.json の内容
export const INITIAL_CONFIG = {
  default: "dev/*",
  branches: { main: { protected: true }, "dev/*": { parent: "main" } },
}

// 設定は branches をルートにし、キーは固定名（main）か末尾が /* のパターン（dev/*）。
// 各ブランチのキーは次の3つだけで、既定値はどのブランチでも同じ（ほかのキーは無視する）。
//   parent    切り出し元。finish の PR の宛先も兼ねる（固定名のみ。根のブランチは書かない）
//   protected 直接の commit・merge・push を禁止する（既定 false）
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
    if (v.parent !== undefined && (typeof v.parent !== "string" || !v.parent))
      fail(`parent of "${key}" must be a branch name`)
    branches[key] = {
      key,
      pattern,
      prefix: pattern ? key.slice(0, -1) : null,
      parent: v.parent ?? null,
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
    if (e.pattern && !e.parent) fail(`pattern "${e.key}" requires parent`)
    if (!e.parent) continue
    const p = branches[e.parent]
    if (!p || p.pattern)
      fail(
        `parent "${e.parent}" of "${e.key}" must be a branch name listed in branches`,
      )
    if (isDirectType(e) && isDirectType(p))
      fail(
        `"${e.key}" (direct) cannot be cut from "${p.key}" (direct); a direct branch may only be cut from a protected branch or a branch that requires PRs`,
      )
    // 親をたどって自分に戻る（循環）場合は図を描けないので拒否する
    for (let cur = e, n = 0; cur.parent; cur = branches[cur.parent])
      if (cur.parent === e.key || ++n > entries.length)
        fail(`parent cycle at "${e.key}"`)
  }
  if (def !== undefined && !(branches[def]?.pattern && branches[def].parent))
    fail(`default "${def}" must be a pattern in branches that has parent`)
  return { default: def ?? null, manualFile, branches }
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
