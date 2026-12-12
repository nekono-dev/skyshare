/**
 * ビルド後の各ページのリンクとアンケート結果ページの整合を検査する。
 *
 * - 出力先から HTML を読み、内容は表示しない。
 */
import { existsSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import { fileURLToPath } from "node:url"

const ROOT = resolve(fileURLToPath(new URL("../..", import.meta.url)))

export const findLinkMismatch = ({ pages, surveysPageExists }) => {
  for (const page of pages) {
    const hasSurveyLink = page.html.includes('href="/surveys/"')

    if (hasSurveyLink && !surveysPageExists) {
      return { page: page.name, kind: "link-without-page" }
    }
    if (!hasSurveyLink && surveysPageExists) {
      return { page: page.name, kind: "page-without-link" }
    }
  }
  return undefined
}

const run = () => {
  const pagePaths = [
    { name: "login", path: resolve(ROOT, "dist/client/login/index.html") },
    {
      name: "settings",
      path: resolve(ROOT, "dist/client/settings/index.html"),
    },
  ]
  const surveysPath = resolve(ROOT, "dist/client/surveys/index.html")
  for (const page of pagePaths) {
    if (!existsSync(page.path)) {
      process.stderr.write(
        `Survey results link check: missing output ${page.name}\n`,
      )
      process.exitCode = 1
      return
    }
  }

  const mismatch = findLinkMismatch({
    pages: pagePaths.map(({ name, path }) => ({
      name,
      html: readFileSync(path, "utf8"),
    })),
    surveysPageExists: existsSync(surveysPath),
  })

  if (mismatch) {
    process.stderr.write(
      `Survey results link mismatch: ${mismatch.page} ${mismatch.kind}\n`,
    )
    process.exitCode = 1
  }
}

if (
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  run()
}
