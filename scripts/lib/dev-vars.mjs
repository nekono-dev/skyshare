/**
 * `.dev.vars`（Git 管理外の秘密の置き場）の認証情報を、ツールの起動時に環境変数へ補う。
 * `scripts/secrets/sync-github-variables.mjs`・`scripts/secrets/ensure-worker-secrets.mjs`・`scripts/dev/with-dev-vars.mjs`・`scripts/lib/live-config.mjs` が使う。
 *
 * 決まり: シェルの環境変数が先で、`.dev.vars` は環境変数が未設定または空の名前だけを補う。
 * 値は出力せず、`.dev.vars` へも書き戻さない。
 * `npm run survey` は空の環境変数や空行に独自の決まりがあるため、この仕組みを使わない（`docs/survey-operation.md`）。
 */
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseDotenv } from "./dotenv.mjs"

/** リポジトリのルート（`.dev.vars` を置く場所） */
export const REPO_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
)

/** wrangler が Cloudflare への認証に使う名前 */
export const WRANGLER_CREDENTIAL_NAMES = [
  "CLOUDFLARE_API_TOKEN",
  "CLOUDFLARE_ACCOUNT_ID",
]

/**
 * `.dev.vars` を読む。ファイルが無ければ空のオブジェクトを返す。
 *
 * Input: `file`（既定はリポジトリ直下の `.dev.vars`）
 * Output: `{ KEY: value }`
 */
export const readDevVarsFile = (file = path.join(REPO_ROOT, ".dev.vars")) =>
  existsSync(file) ? parseDotenv(readFileSync(file, "utf8")) : {}

/**
 * 環境変数に、`.dev.vars` の値を補った新しい環境変数を返す（元の `env` は変えない）。
 *
 * Input: `env`（環境変数）、`devVars`（`readDevVarsFile` の結果）、`names`（補う名前）
 * Output: 環境変数のコピー。`env[name]` が未設定または空で、`devVars[name]` が空でない名前だけ補う
 *
 * 例:
 * - 入力: env `{ A: "shell" }`、devVars `{ A: "file", B: "file" }`、names `["A", "B"]` → 出力: `{ A: "shell", B: "file" }`
 */
export const withDevVars = (env, devVars, names) => {
  const result = { ...env }
  for (const name of names) {
    if (!result[name] && devVars[name]) result[name] = devVars[name]
  }
  return result
}
