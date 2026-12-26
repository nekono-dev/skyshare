#!/usr/bin/env node
/**
 * エージェントが作った PR の本文に、確認用の URL（プレビュー）を必ず載せる（PostToolUse のフック）。
 *
 * - `bmw.mjs finish` と `gh pr create` の直後に動く。本文に URL が無ければ末尾に加え、
 *   加えられなかったときは、エージェントに理由を返して対応を求める。
 * - bmw 本体は更新で上書きされるため、このリポジトリだけの決まりはここに置く。
 * - URL の決め方は `.github/workflows/preview.yaml` の「Resolve preview alias」と揃える。
 */
import { execFileSync } from "node:child_process"
import path from "node:path"
import { fileURLToPath } from "node:url"

const repoRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
)

/**
 * ブランチ名から確認用の URL を作る。確認用の環境が無いブランチは null。
 *
 * 例（ドメインが `example.com` のとき）:
 * - `"fix/login"` → `"https://fix-login.develop.example.com"`
 * - `"develop"` → `"https://develop.example.com"`（develop 環境）
 * - `"release/v2"` → `null`
 */
export const previewUrlOf = (branch, siteHost) => {
  if (branch === "develop") return `https://develop.${siteHost}`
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

const FINISH = /bmw\.mjs["']?\s+finish\b(?:[ \t]+([a-z]+\/[\w./-]+|develop\b))?/
const PR_CREATE = /\bgh\s+pr\s+create\b/

/**
 * 実行したコマンドと出力から、調べる PR を決める。
 *
 * Output: PR を作るコマンドでなければ null。出力に PR の URL があればその番号、
 * 無ければ（出力を捨てたとき）コマンドに書かれたブランチ名
 * 例: `node …/bmw.mjs finish fix/a` と `https://github.com/o/r/pull/12` → `{ numbers: [12], branch: "fix/a" }`
 */
export const findTargets = (command, output) => {
  const finish = command.match(FINISH)
  if (!finish && !PR_CREATE.test(command)) return null
  const numbers = [
    ...output.matchAll(/https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/g),
  ].map(match => Number(match[1]))
  return { numbers: [...new Set(numbers)], branch: finish?.[1] ?? null }
}

/** GitHub の API を呼ぶ。`{owner}/{repo}` は gh がこのリポジトリに置き換える。 */
const callGitHub = (endpoint, method = "GET", body = undefined) =>
  JSON.parse(
    execFileSync(
      "gh",
      [
        "api",
        "-X",
        method,
        `repos/{owner}/{repo}/${endpoint}`,
        ...(body ? ["--input", "-"] : []),
      ],
      {
        cwd: repoRoot,
        encoding: "utf8",
        input: body ? JSON.stringify(body) : "",
        stdio: ["pipe", "pipe", "pipe"],
        timeout: 15_000,
      },
    ),
  )

/**
 * 対象の PR の本文に、足りない URL を加える。
 *
 * Input: `findTargets` の結果と、GitHub の API を呼ぶ関数
 * Output: 本文を書き換えた PR の一覧
 */
export const addPreviewUrls = ({ numbers, branch }, api = callGitHub) => {
  const pulls =
    numbers.length > 0
      ? numbers.map(number => api(`pulls/${number}`))
      : branch
        ? api("pulls?state=open&per_page=100").filter(
            pull => pull.head.ref === branch,
          )
        : []
  // fork からの PR には、このリポジトリのプレビューが無い
  const own = pulls.filter(
    pull =>
      pull.state === "open" &&
      pull.head.repo?.full_name === pull.base.repo.full_name,
  )
  if (own.length === 0) return []

  const siteHost = api("actions/variables/SITE_HOST").value
  const added = []
  for (const pull of own) {
    const url = previewUrlOf(pull.head.ref, siteHost)
    const body = pull.body ?? ""
    if (url === null || includesPreviewUrl(body, url)) continue
    api(`pulls/${pull.number}`, "PATCH", {
      body: `${body.trimEnd()}\n\n## プレビュー\n\n${url}\n`.trimStart(),
    })
    added.push({ pr: pull.html_url, url })
  }
  return added
}

const main = async () => {
  let raw = ""
  for await (const chunk of process.stdin) raw += chunk
  const input = JSON.parse(raw)
  const targets = findTargets(
    String(input.tool_input?.command ?? ""),
    JSON.stringify(input.tool_response ?? ""),
  )
  if (!targets) return
  try {
    const added = addPreviewUrls(targets)
    if (added.length === 0) return
    const list = added.map(({ pr, url }) => `${pr} ← ${url}`).join("\n")
    console.log(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PostToolUse",
          additionalContext: `PR の本文にプレビュー URL を加えた（本文を書き換えるときも残すこと）:\n${list}`,
        },
      }),
    )
  } catch (error) {
    const prs = targets.numbers.map(number => `#${number}`).join(", ")
    const detail = String(error?.stderr || error?.message || error).trim()
    console.log(
      JSON.stringify({
        decision: "block",
        reason: `コマンドは実行済みだが、PR ${prs || targets.branch} の本文にプレビュー URL を加えられなかった。このリポジトリの PR には必須なので、https://<名前>.develop.<SITE_HOST>（docs/DEVELOP.md 5.1）を本文に書くこと。原因: ${detail}`,
      }),
    )
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main().catch(error => {
    process.stderr.write(`pr-preview-url: ${error?.message ?? error}\n`)
  })
}
