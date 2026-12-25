/**
 * 検証用アカウントの設定を読む。`npm run test:live` と `npm run live:login` が共有する。
 * 秘密値をエラーに含めず、設定不足はテストをスキップする理由として返す。
 */
import { existsSync, readFileSync } from "node:fs"
import { readDevVarsFile, withDevVars } from "./dev-vars.mjs"

/** PDS の既定の接続先（config/live.json で省略したときに使う） */
export const DEFAULT_SERVICE = "https://bsky.social"

/**
 * 公開の AppView（認証なしで app.bsky.* を読める）。PDS は app.bsky を認証付きで中継するため、プロフィールの取得はこちらに送る。
 */
export const PUBLIC_APPVIEW = "https://public.api.bsky.app"

/**
 * 検証用アカウントの設定を読む。
 *
 * Input: `configPath`（config/live.json）、`devVarsPath`（.dev.vars）、`env`（環境変数。既定は process.env。値があればファイルより優先）
 * - `SKYSHARE_E2E_IDENTIFIER`: ハンドル。設定すると config/live.json は無くてもよい
 * - `SKYSHARE_E2E_APP_PASSWORD`: アプリパスワード
 * Output: 揃っているとき `{ identifier, service, appPassword }`。揃っていないとき `{ skip: "理由" }`
 * 失敗: 形式が不正なとき Error（項目名だけを示す）
 */
export const readLiveConfig = ({
  configPath,
  devVarsPath,
  env = process.env,
}) => {
  const envIdentifier = (env.SKYSHARE_E2E_IDENTIFIER ?? "").trim()
  const configExists = existsSync(configPath)
  if (!configExists && envIdentifier === "") {
    return {
      skip: "config/live.json がありません（config/live.example.json をコピーして作成するか、環境変数 SKYSHARE_E2E_IDENTIFIER を設定する）",
    }
  }
  let config = {}
  if (configExists) {
    try {
      config = JSON.parse(readFileSync(configPath, "utf8"))
    } catch {
      throw new Error("config/live.json を JSON として読めません")
    }
  }
  const identifier =
    envIdentifier ||
    (typeof config.identifier === "string" ? config.identifier.trim() : "")
  if (identifier === "") {
    throw new Error(
      "config/live.json に identifier（検証用アカウントのハンドル）がありません",
    )
  }
  if (config.service !== undefined && typeof config.service !== "string") {
    throw new Error("config/live.json の service は文字列で指定してください")
  }
  const merged = withDevVars(env, readDevVarsFile(devVarsPath), [
    "SKYSHARE_E2E_APP_PASSWORD",
  ])
  const appPassword = (merged.SKYSHARE_E2E_APP_PASSWORD ?? "").trim()
  if (appPassword === "") {
    return {
      skip: "環境変数にも .dev.vars にも SKYSHARE_E2E_APP_PASSWORD がありません",
    }
  }
  return {
    identifier,
    service: (config.service ?? DEFAULT_SERVICE).replace(/\/+$/, ""),
    appPassword,
  }
}

/**
 * セッション作成の応答（com.atproto.server.createSession）が、設定のハンドルと一致するかを確かめる。
 *
 * Input: `session`（応答の本文）、`identifier`（設定のハンドル）
 * Output: 食い違った項目名の配列（一致なら空）
 */
export const sessionMismatches = (session, identifier) => {
  const problems = []
  if (typeof session?.did !== "string" || !session.did.startsWith("did:"))
    problems.push("did")
  if (session?.handle !== identifier) problems.push("handle")
  return problems
}
