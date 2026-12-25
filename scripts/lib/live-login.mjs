/**
 * 検証用アカウントで Skyshare にログインし、ログイン済みのブラウザの状態を作る。
 * `scripts/dev/live-login.mjs` が使う。
 * アプリパスワードを知らない相手へ送らないよう、接続先を手元と develop の環境に限る。
 */

const LOOPBACK_HOSTS = ["localhost", "127.0.0.1"]

/**
 * ログインの送信先を検査する。
 *
 * Input: `url`（確認する環境の URL）、`siteHost`（config/production.json の siteHost。無ければ undefined）
 * Output: `{ origin, loopback }`。`loopback` は手元の環境（自己署名の証明書を許す）なら true
 * 失敗: 手元・`develop.<siteHost>`・`<名前>.develop.<siteHost>` 以外、または手元以外の http のとき Error
 *
 * 例:
 * - 入力: `("https://localhost:4321", undefined)` → 出力: `{ origin: "https://localhost:4321", loopback: true }`
 * - 入力: `("https://example.com", "s.example")` → Error
 */
export const resolveLoginTarget = (url, siteHost) => {
  let target
  try {
    target = new URL(url)
  } catch {
    throw new Error("--url は https:// から始まる URL で指定してください")
  }
  const { hostname, protocol, origin } = target
  if (LOOPBACK_HOSTS.includes(hostname) && /^https?:$/.test(protocol))
    return { origin, loopback: true }
  const develop = siteHost ? `develop.${siteHost}` : undefined
  if (
    protocol === "https:" &&
    develop &&
    (hostname === develop || hostname.endsWith(`.${develop}`))
  )
    return { origin, loopback: false }
  throw new Error(
    `${hostname} にはログインできません。手元（localhost）か、config/production.json の siteHost の develop 環境・プレビューだけを指定できます`,
  )
}

/**
 * ログイン API を呼び、ログイン済みの状態（Playwright の storageState）を返す。
 *
 * Input: `context`（Playwright の APIRequestContext。baseURL に接続先を設定したもの）、`live`（`readLiveConfig` の結果）
 * Output: storageState
 * 失敗: ログインできない、または別のアカウントになったとき Error（秘密の値は含めない）
 */
export const loginWithLiveAccount = async (context, live) => {
  const login = await context.post("/v2/bsky/session/", {
    data: {
      identifier: live.identifier,
      password: live.appPassword,
      service: live.service,
    },
    // 別の相手へ資格情報を転送しない
    maxRedirects: 0,
  })
  if (login.status() !== 200)
    throw new Error(`ログインに失敗しました（HTTP ${login.status()}）`)
  const session = await context.get("/v2/bsky/session/")
  const accounts =
    session.status() === 200 ? (await session.json()).accounts : []
  if (accounts.find(account => account.isActive)?.handle !== live.identifier)
    throw new Error("検証用アカウントでログインした状態になっていません")
  return context.storageState()
}
