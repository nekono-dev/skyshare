/** 検索語の強調が、リンクの境目をまたいでも本文とリンクを保つことを検証する。 */
// @vitest-environment happy-dom
import { render } from "@testing-library/react"
import { expect, it } from "vitest"
import PostRichText from "@/components/timeline/PostRichText"

it("リンクをまたぐ語を強調し、本文とリンク先を変えない", () => {
  const text = "見て example.com です"
  const { container } = render(
    <PostRichText text={text} highlightWords={["て example"]} />,
  )
  expect(container.textContent).toBe(text)
  expect(
    [...container.querySelectorAll("mark")].map(mark => mark.textContent),
  ).toEqual(["て ", "example"])
  expect(container.querySelector("a")?.getAttribute("href")).toBe(
    "https://example.com",
  )
})
