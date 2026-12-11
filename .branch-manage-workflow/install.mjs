// 利用者側リポジトリのフック設定へ bmw のフックを「追加」する。既存の設定は変更・削除しない。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"

const MARK = "bmw.mjs" // 既存登録の識別用（コマンド文字列に含まれる）

// 設定ファイルを読む。存在しなければ空、壊れていれば例外（上書きで既存設定を失わないため）
function readJson(file) {
  if (!existsSync(file)) return {}
  try {
    return JSON.parse(readFileSync(file, "utf8"))
  } catch {
    throw new Error(`invalid JSON, not modified: ${file}`)
  }
}

/** PreToolUse(Bash) に bmw hook を追加する。戻り値: "added" | "updated" | "unchanged" */
export function addHook(file, command, matcher = "Bash") {
  const conf = readJson(file)
  conf.hooks ??= {}
  const list = (conf.hooks.PreToolUse ??= [])
  for (const entry of list) {
    for (const h of entry.hooks ?? []) {
      if (
        typeof h.command === "string" &&
        h.command.includes(MARK) &&
        h.command.endsWith(" hook")
      ) {
        if (h.command === command) return "unchanged"
        h.command = command // 導入先のパスが変わった場合のみ書き換える
        write(file, conf)
        return "updated"
      }
    }
  }
  list.push({ matcher, hooks: [{ type: "command", command, timeout: 10 }] })
  write(file, conf)
  return "added"
}

function write(file, conf) {
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, JSON.stringify(conf, null, 2) + "\n")
}
