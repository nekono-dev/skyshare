/**
 * Sidebar・FooterNav の行き先のページを先に取っておき、押した瞬間に移れるようにする。
 *
 * - 行き先はどれもビルド時に作った、利用者によらない HTML のため、持っておいて使い回せる。
 *   利用者のデータは、移った後に各画面が取得する。
 * - 手元に無いとき（取得の前・失敗）は、これまでどおり Astro が取得してから移る。
 */

/** これより古いものは取り直す（ms）。新しい版の配備を取り込むため */
const MAX_AGE_MS = 5 * 60 * 1000

type CachedPage = { html: string; fetchedAt: number }
const pages = new Map<string, CachedPage>()
const loading = new Set<string>()

/** 中で使う CSS と部品のファイルを先に取っておく。後の版の配備で消えても、取得済みのものが使われる */
const preloadAssets = (doc: Document) => {
    const add = (rel: string, href: string, as?: string) => {
        if (document.head.querySelector(`link[href="${CSS.escape(href)}"]`))
            return
        const link = document.createElement("link")
        link.rel = rel
        link.href = href
        if (as) link.as = as
        document.head.append(link)
    }
    doc.querySelectorAll('link[rel="stylesheet"]:not([media="print"])').forEach(
        link => add("preload", link.getAttribute("href") ?? "", "style"),
    )
    doc.querySelectorAll("astro-island").forEach(island => {
        for (const name of ["component-url", "renderer-url"]) {
            const url = island.getAttribute(name)
            if (url) add("modulepreload", url)
        }
    })
}

const parse = (html: string) =>
    new DOMParser().parseFromString(html, "text/html")

const loadPage = async (path: string) => {
    if (loading.has(path)) return
    loading.add(path)
    try {
        const res = await fetch(path, { priority: "low" })
        const isHtml = res.headers.get("content-type")?.startsWith("text/html")
        if (!res.ok || res.redirected || !isHtml) return
        const html = await res.text()
        pages.set(path, { html, fetchedAt: Date.now() })
        preloadAssets(parse(html))
    } catch {
        // 取れなければ、押したときに Astro が取得する
    } finally {
        loading.delete(path)
    }
}

/** 今のページ以外の行き先のうち、手元に無いか古いものを取る */
const refresh = () => {
    if (document.visibilityState === "hidden") return
    const paths = new Set(
        [
            ...document.querySelectorAll<HTMLAnchorElement>(
                "[data-nav] a[href]",
            ),
        ].map(link => new URL(link.href).pathname),
    )
    paths.delete(location.pathname)
    for (const path of paths) {
        const age = Date.now() - (pages.get(path)?.fetchedAt ?? 0)
        if (age > MAX_AGE_MS) void loadPage(path)
    }
}

/** 画面の表示と入力を妨げないよう、手が空いてから取る（Safari には requestIdleCallback が無い） */
const refreshWhenIdle = () => {
    if ("requestIdleCallback" in window)
        requestIdleCallback(refresh, { timeout: 2000 })
    else setTimeout(refresh, 300)
}

document.addEventListener("astro:before-preparation", event => {
    const page = pages.get(event.to.pathname)
    if (!page || event.formData) return
    event.loader = async () => {
        const doc = parse(page.html)
        // Astro の読み込みと同じく、移った後に効いてしまう noscript を外す
        doc.querySelectorAll("noscript").forEach(element => element.remove())
        event.newDocument = doc
    }
})
document.addEventListener("astro:page-load", refreshWhenIdle)
document.addEventListener("visibilitychange", refreshWhenIdle)
