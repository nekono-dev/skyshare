/**
 * お試しで投稿した内容を、「Entryを開く」で開いた別のタブへ渡す。
 *
 * - 投稿した内容は投稿したタブのメモリにしか無いため、同じブラウザのタブ同士で直接やり取りする
 *   （`BroadcastChannel`。サーバーは通らない）。
 * - 投稿したタブが閉じられている・別の人がリンクを開いたときは応答が無く、`null` になる。
 */
import { entryAtUri } from "@/lib/atproto/nsid"
import type { GuestSample } from "./samples"
import { GUEST_DID } from "./samples/posts"
import { findGuestPostedSample } from "./state"

/** お試しで投稿した内容のレコードキーの先頭。固定の投稿と見分けるために使う */
export const GUEST_POSTED_RKEY_PREFIX = "guestposted"

const CHANNEL_NAME = "skyshare-guest-preview"
const RESPONSE_TIMEOUT_MS = 3_000

type PreviewMessage =
    | { type: "request"; rkey: string }
    | {
          type: "response"
          rkey: string
          sample: GuestSample
          media: Map<string, Blob>
      }

export const isGuestPostedRkey = (rkey: string): boolean =>
    rkey.startsWith(GUEST_POSTED_RKEY_PREFIX)

let serving: BroadcastChannel | undefined

/** 別のタブからの問い合わせに答え始める。2 回目以降は何もしない。 */
export const serveGuestSamples = (): void => {
    if (serving || typeof BroadcastChannel === "undefined") return
    const channel = new BroadcastChannel(CHANNEL_NAME)
    serving = channel
    channel.addEventListener(
        "message",
        ({ data }: MessageEvent<PreviewMessage>) => {
            if (data.type !== "request") return
            const found = findGuestPostedSample(
                entryAtUri(GUEST_DID, data.rkey),
            )
            if (!found) return
            const { media, ...sample } = found
            channel.postMessage({
                type: "response",
                rkey: data.rkey,
                sample,
                media,
            } satisfies PreviewMessage)
        },
    )
}

/** 受け取ったデータの URL を、このタブで作り直した URL に置き換える。 */
const withOwnUrls = (
    sample: GuestSample,
    media: Map<string, Blob>,
): GuestSample => {
    const urls = new Map(
        [...media].map(([url, blob]) => [url, URL.createObjectURL(blob)]),
    )
    return JSON.parse(JSON.stringify(sample), (_key, value: unknown) =>
        typeof value === "string" ? (urls.get(value) ?? value) : value,
    ) as GuestSample
}

/** 投稿したタブに内容を問い合わせる。応答が無ければ `null`。 */
export const requestGuestSample = (rkey: string): Promise<GuestSample | null> =>
    new Promise(resolve => {
        if (typeof BroadcastChannel === "undefined") return resolve(null)
        const channel = new BroadcastChannel(CHANNEL_NAME)
        const finish = (sample: GuestSample | null) => {
            clearTimeout(timer)
            channel.close()
            resolve(sample)
        }
        const timer = setTimeout(() => finish(null), RESPONSE_TIMEOUT_MS)
        channel.addEventListener(
            "message",
            ({ data }: MessageEvent<PreviewMessage>) => {
                if (data.type !== "response" || data.rkey !== rkey) return
                finish(withOwnUrls(data.sample, data.media))
            },
        )
        channel.postMessage({ type: "request", rkey } satisfies PreviewMessage)
    })
