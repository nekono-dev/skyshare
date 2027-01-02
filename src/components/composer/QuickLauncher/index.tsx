/**
 * 投稿一覧以外の画面（Entry 一覧・アカウント）に置く、新規投稿のボタンと画面。
 *
 * - 押したその場で開き、画面を移らずに投稿できる。
 * - 固定表示のフォームが無いため、書きかけのまま閉じるときは確認する。
 */
import { useEffect, useRef, useState } from "react"
import ErrorBoundary from "@/components/common/section/ErrorBoundary"
import PostLauncher from "@/components/composer/PostLauncher"
import ThreadComposer, {
  type ThreadComposerHandle,
} from "@/components/composer/ThreadComposer"
import IntentShareDialog, {
  type IntentShareRequest,
} from "@/components/share/IntentShareDialog"
import { isGuestModeRequested } from "@/lib/guestMode"
import {
  getActiveAccountInfo,
  getSessionOnce,
} from "@/lib/session/activeAccountSession"

type Account = { avatarUrl: string | null; did: string | null; guest: boolean }

type Props = {
  /** 投稿できたとき（一覧の読み直しなど） */
  onPosted?: () => void
}

const QuickLauncher = ({ onPosted }: Props) => {
  // 投稿できるアカウントが分かるまで、ボタンを出さない
  const [account, setAccount] = useState<Account | null>(null)
  const [open, setOpen] = useState(false)
  // 投稿すると画面が閉じるため、共有先を選ぶ画面はフォームの外に置く
  const [shareRequest, setShareRequest] = useState<IntentShareRequest | null>(
    null,
  )
  const composerRef = useRef<ThreadComposerHandle>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const res = await getSessionOnce()
        if (res.status === 200) {
          const { avatarUrl, did } = await getActiveAccountInfo()
          if (!cancelled) setAccount({ avatarUrl, did, guest: false })
        } else if (res.status === 401 && isGuestModeRequested()) {
          if (!cancelled)
            setAccount({ avatarUrl: null, did: null, guest: true })
        }
      } catch (err) {
        console.error("QuickLauncher: failed to load session", err)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  if (!account) return null
  return (
    <>
      <PostLauncher
        open={open}
        onOpen={() => setOpen(true)}
        onRequestClose={() => composerRef.current?.requestClose()}
        avoid={null}
      >
        <ErrorBoundary>
          <ThreadComposer
            ref={composerRef}
            variant="dialog"
            autoFocus
            avatarUrl={account.avatarUrl}
            accountDid={account.did}
            guestMode={account.guest}
            onClose={() => setOpen(false)}
            onPosted={() => {
              setOpen(false)
              onPosted?.()
            }}
            onShareRequest={request => setShareRequest(request)}
          />
        </ErrorBoundary>
      </PostLauncher>
      <IntentShareDialog
        request={shareRequest}
        keepOpenOnSelect
        onClose={() => setShareRequest(null)}
      />
    </>
  )
}

export default QuickLauncher
