/**
 * 検証用アカウントでログイン済みのブラウザの状態を作り、`tests/e2e/.auth/live.json`（Git 管理外）に保存する。
 * 使い方: npm run live:login [-- --url <確認する環境の URL>] [--open]
 *   --url   既定は https://localhost:4321（npm run dev）。develop 環境・プレビューも指定できる
 *   --open  ログイン済みのブラウザを開く（画面のある環境だけ）。閉じると終了する
 * 必要な設定と使い方の決まり: docs/DEVELOP.md の「検証用アカウント」
 */
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs"
import path from "node:path"
import { parseArgs } from "node:util"
import { chromium, request } from "@playwright/test"
import { REPO_ROOT } from "../lib/dev-vars.mjs"
import { readLiveConfig } from "../lib/live-config.mjs"
import { loginWithLiveAccount, resolveLoginTarget } from "../lib/live-login.mjs"

const STATE_PATH = path.join(REPO_ROOT, "tests/e2e/.auth/live.json")

const readSiteHost = () => {
  const file = path.join(REPO_ROOT, "config/production.json")
  return existsSync(file)
    ? JSON.parse(readFileSync(file, "utf8")).siteHost
    : undefined
}

const main = async () => {
  const { values } = parseArgs({
    options: {
      url: { type: "string", default: "https://localhost:4321" },
      open: { type: "boolean", default: false },
    },
  })
  const target = resolveLoginTarget(values.url, readSiteHost())
  const live = readLiveConfig({
    configPath: path.join(REPO_ROOT, "config/live.json"),
    devVarsPath: path.join(REPO_ROOT, ".dev.vars"),
  })
  if ("skip" in live) throw new Error(live.skip)

  const context = await request.newContext({
    baseURL: target.origin,
    ignoreHTTPSErrors: target.loopback,
  })
  let state
  try {
    state = await loginWithLiveAccount(context, live)
  } finally {
    await context.dispose()
  }
  mkdirSync(path.dirname(STATE_PATH), { recursive: true })
  // 既存のファイルの権限は writeFileSync の mode では変わらないため、別に設定する
  writeFileSync(STATE_PATH, JSON.stringify(state), { mode: 0o600 })
  chmodSync(STATE_PATH, 0o600)
  console.log(
    `${live.identifier} で ${target.origin} にログインし、状態を ${path.relative(REPO_ROOT, STATE_PATH)} に保存しました`,
  )

  if (!values.open) return
  const browser = await chromium.launch({ headless: false })
  const page = await browser.newPage({
    storageState: STATE_PATH,
    ignoreHTTPSErrors: target.loopback,
    viewport: null,
  })
  await page.goto(target.origin)
  await page.waitForEvent("close", { timeout: 0 })
  await browser.close()
}

main().catch(error => {
  // 通信の失敗の詳細には送信内容が含まれうるため、1 行目だけを表示する
  console.error(`live:login: ${String(error?.message ?? error).split("\n")[0]}`)
  process.exit(1)
})
