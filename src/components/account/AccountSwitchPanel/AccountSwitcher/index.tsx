/**
 * 複数アカウントの一覧、切り替え、ログアウトを提供する。
 *
 * - セッショントークンは HttpOnly cookie に保持し、この画面は表示用メタデータだけを扱う。
 * - 切り替え先のセッション失効時は再ログインを呼び出し側へ通知する。
 */
import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import { useCallback, useEffect, useState } from "react"
import Avatar from "@/components/common/media/Avatar"
import ComponentList from "@/components/common/list/ComponentList"
import { clearListCaches } from "@/components/common/list/ComponentList/listCache"
import InlinePanel from "@/components/common/section/InlinePanel"
import {
  getSession,
  updateSession,
  deleteSession,
} from "@/client/openapi/client"
import type { GetSession200AccountsItem } from "@/client/openapi/model"
import { clearKnownUnauthenticated } from "@/lib/session/activeAccountSession"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type AccountItem = GetSession200AccountsItem

type AccountCardProps = {
  item: AccountItem
  onSwitch: (item: AccountItem) => void | Promise<void>
  onLogout: (item: AccountItem) => void | Promise<void>
  /** 直近の切り替えでセッション切れと判定された場合に true */
  needsReauth?: boolean
}

/**
 * アカウント1件分のカードを描画する。
 *
 * Input:
 * - `item`: アカウント情報（did/handle/displayName/avatarUrl/isActive）
 * - `onSwitch`: カード全体クリック時（アクティブなカードでは無効）のハンドラ
 * - `onLogout`: 「ログアウト」を押し、その場の確認で選んだときのハンドラ
 *
 * Output:
 * - アバター・表示名・handle・ログアウトボタンを持つカード
 *
 * 例:
 * - 入力: `{ item: { did, handle, isActive: false } }`
 * - 出力: クリックで切り替え可能なカード
 */
const AccountCard = ({
  item,
  onSwitch,
  onLogout,
  needsReauth,
}: AccountCardProps) => {
  const { t } = useT()
  const canSwitch = !item.isActive

  const activate = () => {
    if (!canSwitch) return
    void onSwitch(item)
  }

  const [confirming, setConfirming] = useState(false)

  const identity = (
    <>
      <Avatar
        src={item.avatarUrl}
        alt={item.displayName ?? item.handle}
        size="md"
      />
      <span className={styles.meta}>
        <span className={styles["name-row"]}>
          <strong>{item.displayName ?? item.handle}</strong>
          {item.isActive ? (
            <span className={styles["active-badge"]}>
              {t("account.switcher.active")}
            </span>
          ) : null}
          {needsReauth ? (
            <span className={styles["reauth-badge"]}>
              {t("account.switcher.needsReauth")}
            </span>
          ) : null}
        </span>
        <span className={styles.handle}>@{item.handle}</span>
      </span>
    </>
  )

  return (
    // 使用中のカードは無効ではないため card-muted（無効の見た目）にしない。目印は「使用中」のバッジ
    <div className={`${ui["base-card"]} ${styles.card}`}>
      <div className={styles.row}>
        {canSwitch ? (
          <button
            type="button"
            className={`${styles.identity} ${ui["card-select"]}`}
            onClick={activate}
          >
            {identity}
          </button>
        ) : (
          <div className={styles.identity} aria-current="true">
            {identity}
          </div>
        )}
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["ghost-button"]} ${styles["logout-button"]}`}
          aria-expanded={confirming}
          onClick={() => setConfirming(open => !open)}
        >
          {t("account.switcher.logout")}
        </button>
      </div>
      {confirming ? (
        <InlinePanel
          ariaLabel={t("account.switcher.logout")}
          title={t("account.switcher.logoutConfirm", { handle: item.handle })}
          actions={
            <>
              <button
                type="button"
                className={`${ui["base-button"]} ${ui["text-button"]} ${ui["white-button"]}`}
                onClick={() => setConfirming(false)}
              >
                {t("common.cancel")}
              </button>
              <button
                type="button"
                className={`${ui["base-button"]} ${ui["text-button"]} ${ui["red-button"]}`}
                onClick={() => {
                  setConfirming(false)
                  void onLogout(item)
                }}
              >
                {t("account.switcher.logout")}
              </button>
            </>
          }
        />
      ) : null}
    </div>
  )
}

type ComponentProps = {
  /** 切り替え先アカウントのセッションが失効していた場合に呼ばれる。再ログイン導線は呼び出し側が用意する。 */
  onReauthRequired?: (item: AccountItem) => void
}

/**
 * アカウント一覧を取得・表示し、切り替え/ログアウト操作を提供する。
 *
 * Input:
 * - `onReauthRequired`: 切り替え先のセッションが失効していた場合の通知先
 *
 * Output:
 * - 読み込み中/エラー/空/一覧のいずれかの状態を描画する JSX
 *
 * 例:
 * - 出力: アカウントカードの一覧（アクティブなカードには「使用中」バッジ）
 */
export const Component = ({ onReauthRequired }: ComponentProps = {}) => {
  const { t } = useT()
  const [accounts, setAccounts] = useState<AccountItem[]>([])
  const [loading, setLoading] = useState(true)
  // 初回一覧取得の失敗（一覧全体をエラー表示に置き換える）
  const [loadError, setLoadError] = useState<PlainMessageKey | "">("")
  // 切り替え/ログアウト操作の失敗（一覧は表示したままインライン表示する）
  const [actionError, setActionError] = useState<PlainMessageKey | "">("")
  // 直近の切り替えでセッション切れと判定されたアカウントの did（カードへのバッジ表示用）
  const [invalidDid, setInvalidDid] = useState<string | null>(null)

  /**
   * `GET /v2/bsky/session` を呼び出し、アカウント一覧を再取得する。
   *
   * 処理の趣旨:
   * - ログアウト後の再描画にも使うため、初回読み込みと共通化する。
   * - Cookie 自体が無い、またはプール・アクティブとも空でサーバが401を返す場合は
   *   「そもそもこの端末にログイン中のアカウントが無い」ことを意味するため、この画面に
   *   留まらせず `/login/` へ遷移させる（`/accounts/` への直接アクセス・全アカウント
   *   ログアウト後の再取得のいずれもこの分岐を通る）。
   *
   * Output:
   * - 取得成功時: 最新のアカウント一覧
   * - 401時: `/login/` へ遷移し、`undefined`
   * - その他の取得失敗時: `undefined`
   */
  const load = useCallback(async (): Promise<AccountItem[] | undefined> => {
    setLoading(true)
    setLoadError("")
    try {
      const res = await getSession()
      if (res.status === 401) {
        window.location.href = "/login/"
        return undefined
      }
      if (res.status !== 200) {
        setAccounts([])
        setLoadError("account.switcher.loadFailed")
        return undefined
      }
      setAccounts(res.data.accounts)
      return res.data.accounts
    } catch (err) {
      console.error(err)
      setLoadError("error.network")
      return undefined
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  /**
   * カード選択時にアカウントを切り替える。
   *
   * 処理の趣旨:
   * - `PUT /v2/bsky/session` で対象 did をアクティブへ昇格させ、成功したらページを再読み込みして
   *   以降のリクエストが新しいアクティブアカウントで行われるようにする。
   * - 切り替え先のセッションが atproto 側で失効している場合、API は 401 を返す。
   *   その場合はページ遷移せず、`onReauthRequired` で呼び出し側に再ログインを委ねる。
   *
   * Input:
   * - `item`: 切り替え先アカウント
   *
   * Output:
   * - 返り値なし（成功時はページ遷移、失敗時はエラー表示）
   */
  const handleSwitch = async (item: AccountItem) => {
    setActionError("")
    try {
      const res = await updateSession({ did: item.did })
      if (res.status === 401) {
        setInvalidDid(item.did)
        onReauthRequired?.(item)
        return
      }
      if (res.status !== 200) {
        setActionError("account.switcher.switchFailed")
        return
      }
      clearKnownUnauthenticated()
      window.location.href = "/"
    } catch (err) {
      console.error(err)
      setActionError("error.network")
    }
  }

  /**
   * カード内ログアウトボタン押下時にアカウントをログアウトする。
   *
   * 処理の趣旨:
   * - `DELETE /v2/bsky/session/{did}` を呼び出し、成功したら一覧を再取得して表示を更新する。
   * - 再取得の結果、ログイン中のアカウントが0件になった（＝全アカウントからログアウトした）場合、
   *   または再取得自体に失敗した場合は、この画面に留まっても操作できることがないため
   *   `/login/` へフォールバックする。
   *
   * Input:
   * - `item`: ログアウト対象アカウント
   *
   * Output:
   * - 返り値なし（成功時は一覧再取得または `/login/` へ遷移、失敗時はエラー表示）
   */
  const handleLogout = async (item: AccountItem) => {
    setActionError("")
    try {
      const res = await deleteSession(item.did)
      if (res.status !== 200) {
        setActionError("account.switcher.logoutFailed")
        return
      }
      // 使用中のアカウントが替わることがあるため、覚えている一覧を残さない
      clearListCaches()
      const remaining = await load()
      if (!remaining || remaining.length === 0) {
        window.location.href = "/login/"
      }
    } catch (err) {
      console.error(err)
      setActionError("error.network")
    }
  }

  if (loading) {
    return <p className={styles.state}>{t("common.loading")}</p>
  }

  if (loadError) {
    return (
      <p className={`${styles.state} ${styles["error-state"]}`}>
        {t(loadError)}
      </p>
    )
  }

  if (accounts.length === 0) {
    return <p className={styles.state}>{t("account.switcher.empty")}</p>
  }

  return (
    <>
      {actionError ? (
        <p className={`${styles.state} ${styles["error-state"]}`}>
          {t(actionError)}
        </p>
      ) : null}
      <ComponentList
        itemComponent={AccountCard}
        getItemProps={item => ({
          onSwitch: handleSwitch,
          onLogout: handleLogout,
          needsReauth: item.did === invalidDid,
        })}
        getItemKey={item => item.did}
        className={styles.list}
        items={accounts}
      />
    </>
  )
}

export default Component
