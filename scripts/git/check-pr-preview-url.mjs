#!/usr/bin/env node
/**
 * PR の本文に、そのブランチのプレビュー URL が書かれているかを検査する（`.github/workflows/pr-preview-url.yaml`）。
 *
 * - 入力は環境変数: `HEAD_REF`（PR のブランチ名）、`PR_BODY`（本文）、`SITE_HOST`（本番のドメイン）。
 * - URL の決め方は `.github/workflows/preview.yaml` の「Resolve preview alias」と揃える。
 */
import path from "node:path"
import { fileURLToPath } from "node:url"

/**
 * ブランチ名からプレビューの URL を作る。プレビューが作られないブランチは null。
 *
 * 例: `("fix/login", "example.com")` → `"https://fix-login.develop.example.com"`、`("release/v2", …)` → null
 */
export const previewUrlOf = (branch, siteHost) => {
  if (!/^(dev|fix)\/[a-z0-9]+(-[a-z0-9]+)*$/.test(branch)) return null
  const alias = branch.replace(/^dev\//, "").replaceAll("/", "-")
  return alias.length <= 50 ? `https://${alias}.develop.${siteHost}` : null
}

/** 本文に URL があるか。画面に出ない HTML コメントの中と、別のドメインの一部は数えない。 */
export const includesPreviewUrl = (body, url) => {
  const visible = body.replace(/<!--[\s\S]*?(-->|$)/g, "")
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
  return new RegExp(`${escaped}(?![a-z0-9-]|\\.[a-z0-9]|:)`, "i").test(visible)
}

const main = () => {
  const { HEAD_REF: branch, PR_BODY: body = "", SITE_HOST: host } = process.env
  if (!branch || !host) {
    console.error("::error::HEAD_REF と SITE_HOST を指定してください")
    return 1
  }
  const url = previewUrlOf(branch, host)
  if (url === null) {
    console.log(`${branch} はプレビューの対象外のため、検査しません`)
    return 0
  }
  if (includesPreviewUrl(body, url)) {
    console.log(`プレビュー URL を確認しました: ${url}`)
    return 0
  }
  console.error(
    `::error::PR の本文にプレビュー URL がありません。次の行を本文に加えてください（保存すると自動で再検査します）: プレビュー: ${url}`,
  )
  return 1
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exit(main())
