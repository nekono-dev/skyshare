// 利用者側リポジトリのフック設定へ bmw のフックを「追加」する。既存の設定は変更・削除しない。
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const MARK = "bmw.mjs"; // 既存登録の識別用（コマンド文字列に含まれる）

// 設定ファイルを読む。存在しなければ空、壊れていれば例外（上書きで既存設定を失わないため）
function readJson(file) {
  if (!existsSync(file)) return {};
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    throw new Error(`invalid JSON, not modified: ${file}`);
  }
}

/** bmw のフックを追加する（既定は PreToolUse の Bash）。matcher が null なら常に実行する。戻り値: "added" | "updated" | "unchanged" */
export function addHook(file, command, matcher = "Bash", event = "PreToolUse") {
  const conf = readJson(file);
  conf.hooks ??= {};
  const list = (conf.hooks[event] ??= []);
  const sub = command.slice(command.lastIndexOf(" ")); // 末尾のサブコマンド（" hook" など）

  for (const entry of list) {
    for (const h of entry.hooks ?? []) {
      if (typeof h.command === "string" && h.command.includes(MARK) && h.command.endsWith(sub)) {
        if (h.command === command) return "unchanged";
        h.command = command; // 導入先のパスが変わった場合のみ書き換える
        write(file, conf);
        return "updated";
      }
    }
  }
  list.push({ ...(matcher && { matcher }), hooks: [{ type: "command", command, timeout: 10 }] });
  write(file, conf);
  return "added";
}

/** permissions.allow に許可ルールを追加する（既存のルールは保持）。戻り値: "added" | "unchanged" */
export function addPermission(file, rule) {
  const conf = readJson(file);
  conf.permissions ??= {};
  const allow = (conf.permissions.allow ??= []);
  if (!Array.isArray(allow)) throw new Error(`permissions.allow is not an array, not modified: ${file}`);
  if (allow.includes(rule)) return "unchanged";
  allow.push(rule);
  write(file, conf);
  return "added";
}

function write(file, conf) {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(conf, null, 2) + "\n");
}
