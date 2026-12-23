/**
 * 実機で確かめた Chronosky の応答を、メモリ上の状態で再現する。
 * API テストと E2E の偽 Bluesky の両方から使う。
 */
export type FakeChronoskyPost = {
    id: string
    text: string
    scheduledAt: string
    status: string
    threadPosition: number
    children?: FakeChronoskyPost[]
    [key: string]: unknown
}

export type FakeChronosky = {
    readonly posts: FakeChronoskyPost[]
    /** 呼ばれた API の名前（`app.chronosky.` を除く）と JSON の本文。呼ばれた順 */
    readonly calls: { name: string; body: Record<string, unknown> | null }[]
    /** 名前ごとに、返す失敗を差し替える */
    readonly failures: Record<string, { status: number; error: string }>
    readonly limits: Record<string, number>
}

export const createFakeChronosky = (): FakeChronosky => ({
    posts: [],
    calls: [],
    failures: {},
    limits: {
        pendingPostsLimit: 15,
        monthlyPostsLimit: 50,
        maxScheduleDays: 30,
        scheduleIntervalMinutes: 10,
        maxImagesPerPost: 10,
        threadPostsLimit: 5,
    },
})

export const FAKE_IMAGE_CID =
    "bafkreihdwdcefgh4dqkjv67uzcmw7ojee6xedzdetojuzjevtenxquvyku"

type EmbedInput = {
    $type: string
    images?: { alt: string; image: { ref: { $link: string } } }[]
    items?: { alt: string; image: { ref: { $link: string } } }[]
}

/** 送った画像の埋め込みは、配信元の URL を持つ形で返る。リンクカードは送った形のまま返る */
const viewOf = (embed: EmbedInput | undefined, id: string) => {
    const images = embed?.images ?? embed?.items
    if (!images) return embed
    return {
        $type: "app.chronosky.schedule.listPosts#imageView",
        images: images.map(({ alt, image }) => ({
            alt,
            cid: image.ref.$link,
            thumb: `https://cdn.chronosky.app/usercontent/did/${id}/${image.ref.$link}`,
            fullsize: `https://cdn.chronosky.app/usercontent/did/${id}/${image.ref.$link}`,
        })),
    }
}

/** 1 回の呼び出しに答え、状態を変える。`name` は `app.chronosky.` を除いた API の名前 */
export const replyChronosky = (
    fake: FakeChronosky,
    name: string,
    query: URLSearchParams,
    text = "",
): { status: number; body: unknown } => {
    const body = text.startsWith("{")
        ? (JSON.parse(text) as Record<string, unknown>)
        : null
    fake.calls.push({ name, body })
    const failure = fake.failures[name]
    if (failure) {
        return { status: failure.status, body: { error: failure.error } }
    }
    const find = (id: unknown) => fake.posts.find(post => post.id === id)
    const notFound = { status: 404, body: { error: "PostNotFound" } }
    switch (name) {
        case "plan.getUsage":
            return {
                status: 200,
                body: {
                    limits: fake.limits,
                    usage: {
                        pendingPostsCount: fake.posts.filter(
                            post => post.status === "PENDING",
                        ).length,
                        pendingRepostsCount: 0,
                        monthlyPostsCount: fake.posts.length,
                    },
                },
            }
        case "media.uploadBlob":
            return {
                status: 200,
                body: {
                    blob: {
                        $type: "blob",
                        ref: { $link: FAKE_IMAGE_CID },
                        mimeType: "image/png",
                        size: 4,
                    },
                },
            }
        case "schedule.listPosts": {
            const page = Number(query.get("page") ?? 1)
            const limit = Number(query.get("limit") ?? 50)
            const matched = fake.posts.filter(
                post => post.status === query.get("status"),
            )
            return {
                status: 200,
                body: {
                    posts: matched.slice((page - 1) * limit, page * limit),
                    total: matched.length,
                    page,
                    limit,
                },
            }
        }
        case "schedule.getPost": {
            const post = find(query.get("id"))
            if (!post) return notFound
            const { children: _children, ...single } = post
            return { status: 200, body: { post: single } }
        }
        case "schedule.createPost": {
            const input = body as {
                posts: { text: string; embed?: EmbedInput }[]
                scheduledAt: string
                disableQuotePosts?: boolean
            } & Record<string, unknown>
            const taken = fake.posts.some(
                post =>
                    post.status === "PENDING" &&
                    post.scheduledAt === input.scheduledAt,
            )
            if (taken) {
                return { status: 400, body: { error: "SLOT_OCCUPIED_BY_POST" } }
            }
            const id = `post_${crypto.randomUUID()}`
            const [root, ...children] = input.posts.map((post, index) => {
                const own = index === 0 ? id : `post_${crypto.randomUUID()}`
                return {
                    ...post,
                    embed: viewOf(post.embed, own),
                    id: own,
                    scheduledAt: input.scheduledAt,
                    status: "PENDING",
                    threadPosition: index,
                }
            })
            fake.posts.push({
                ...root!,
                ...(input.replyTo ? { replyTo: input.replyTo } : {}),
                ...(input.threadgateRules
                    ? { threadgateRules: input.threadgateRules }
                    : {}),
                postgateDisableEmbedding: input.disableQuotePosts,
                children,
            })
            return {
                status: 200,
                body: {
                    id,
                    scheduledAt: input.scheduledAt,
                    postCount: input.posts.length,
                },
            }
        }
        case "schedule.updatePost": {
            const post = find(body?.id)
            if (!post) return notFound
            post.scheduledAt = body!.scheduledAt as string
            return { status: 200, body: { post } }
        }
        case "schedule.deletePost": {
            const post = find(body?.id)
            if (!post) return notFound
            if (post.status !== "PENDING") {
                return { status: 400, body: { error: "PostNotPending" } }
            }
            fake.posts.splice(fake.posts.indexOf(post), 1)
            return { status: 200, body: { success: true } }
        }
    }
    return { status: 501, body: { error: "MethodNotImplemented" } }
}

/** API のテストで `locals.agent` に渡すエージェント */
export const fakeChronoskyAgent = (fake: FakeChronosky) => ({
    fetchHandler: async (url: string, init?: RequestInit) => {
        const { pathname, searchParams } = new URL(url, "https://pds.test")
        const { status, body } = replyChronosky(
            fake,
            pathname.replace("/xrpc/app.chronosky.", ""),
            searchParams,
            typeof init?.body === "string" ? init.body : "",
        )
        return Response.json(body, { status })
    },
})
