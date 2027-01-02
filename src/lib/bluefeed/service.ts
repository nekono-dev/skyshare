/** bluefeed（Bluesky のフィードを作るサービス）の宛先を定義する。 */

/** 利用者がフィードを作るページ */
export const BLUEFEED_URL = "https://www.bluefeed.app/"

/** 本人の証明の宛先。この値を含む証明だけを bluefeed が受け付ける */
export const BLUEFEED_DID = "did:web:www.bluefeed.app"

/** API の配信元。E2E では偽のサービスへ向ける */
export const BLUEFEED_ORIGIN =
    import.meta.env.PUBLIC_BLUEFEED_ORIGIN || "https://www.bluefeed.app"
