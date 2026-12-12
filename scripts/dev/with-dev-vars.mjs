/**
 * 指定のコマンドを、`.dev.vars` の Cloudflare 認証情報を環境変数へ補ってから実行する。
 * 使い方: node scripts/dev/with-dev-vars.mjs <コマンド> [引数...]（例: `... wrangler deploy`）
 * シェルの環境変数が先で、無い名前だけ `.dev.vars` で補う。値は出力しない。
 * 終了コードはコマンドのものをそのまま返す。
 */
import { spawn } from "node:child_process"
import {
  WRANGLER_CREDENTIAL_NAMES,
  readDevVarsFile,
  withDevVars,
} from "../lib/dev-vars.mjs"

const [command, ...args] = process.argv.slice(2)
if (!command) {
  console.error(
    "使い方: node scripts/dev/with-dev-vars.mjs <コマンド> [引数...]",
  )
  process.exit(2)
}

const env = withDevVars(
  process.env,
  readDevVarsFile(),
  WRANGLER_CREDENTIAL_NAMES,
)
const child = spawn(command, args, { stdio: "inherit", env })
child.on("error", error => {
  console.error(`${command} を起動できません: ${error.code ?? "unknown"}`)
  process.exit(127)
})
child.on("exit", (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 1)
})
