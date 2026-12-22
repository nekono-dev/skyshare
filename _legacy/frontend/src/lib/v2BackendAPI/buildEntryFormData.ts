// v2バックエンド POST /v2/entry の送信内容の組み立てと、応答の読み取り。
// v2側の入力スキーマ(src/lib/api/schema/v2/entry/post.ts)と形がずれると、
// 知らない項目は黙って捨てられ、エラーにならずエントリだけが作られなくなる。
// これを検出するため、tests/unit/legacy/entryFormData.test.ts がv2のスキーマへ
// 実際に通して検査する。そのテストから読み込めるよう、このファイルは他を import しない。

export type EntryImage = {
    blob: Blob
    width: number
    height: number
    alt: string
}

export type EntryLinkCard = {
    url: string
    title: string
    description: string
    /** 画像の無いページでは省略する */
    thumbnail?: Blob
}

export type EntryFormInput = {
    text: string
    langs: string[]
    facets?: unknown[]
    selfLabel?: "sexual" | "nudity" | "porn" | "spoiler" | "!warn"
    images?: EntryImage[]
    linkCard?: EntryLinkCard
    /** 指定した場合だけ、X用ページ(Skyshareエントリ)も作成する */
    entry?: {
        visual: Blob
        heading: string
        caption?: string
    }
}

export type EntryResponse = {
    posts: Array<{ url: string; uri: string; cid: string }>
    skyshareEntry?: { uri: string; visualUrl?: string }
}

/** 1件の投稿を、v2が受け取るmultipart/form-dataの形へ変換する。 */
export const buildEntryFormData = ({
    text,
    langs,
    facets,
    selfLabel,
    images,
    linkCard,
    entry,
}: EntryFormInput): FormData => {
    const formData = new FormData()
    const setJson = (key: string, value: unknown) =>
        formData.set(key, JSON.stringify(value))

    // 投稿元の画面の世代。投稿レコードのversionに入る
    formData.set("version", "v1")

    // 生の改行は送信時に\r\nへ変換され、facetsの位置がずれるためJSONにして送る
    if (text !== "") {
        setJson("posts[0][text]", text)
    }
    langs.forEach(lang => formData.append("posts[0][langs]", lang))
    if (facets && facets.length > 0) {
        setJson("posts[0][facets]", facets)
    }
    if (selfLabel) {
        formData.set("posts[0][selfLabels]", selfLabel)
    }

    if (images && images.length > 0) {
        images.forEach(({ blob }, index) =>
            formData.append("posts[0][images]", blob, `image${index}`),
        )
        setJson(
            "posts[0][imagesMeta]",
            images.map(({ width, height, alt }) => ({ width, height, alt })),
        )
    } else if (linkCard) {
        const { url, title, description, thumbnail } = linkCard
        setJson("posts[0][ogMeta]", { url, title, description })
        if (thumbnail) {
            formData.set("posts[0][ogImage]", thumbnail, "ogImage")
        }
    }

    if (entry) {
        setJson("createEntry", true)
        formData.set("visual", entry.visual, "visual")
        setJson("heading", entry.heading)
        if (entry.caption) {
            setJson("caption", entry.caption)
        }
    }
    return formData
}

/** 応答がv2の投稿成功の形かどうかを判定する。 */
export const isEntryResponse = (body: unknown): body is EntryResponse =>
    typeof body === "object" &&
    body !== null &&
    Array.isArray((body as { posts?: unknown }).posts)

/** 応答から、X用ページのURLとサムネイルのURLを取り出す。無ければundefined。 */
export const readSkyshareEntry = (
    body: EntryResponse,
): { url: string; visualUrl?: string } | undefined =>
    body.skyshareEntry?.uri
        ? {
              url: body.skyshareEntry.uri,
              visualUrl: body.skyshareEntry.visualUrl,
          }
        : undefined
