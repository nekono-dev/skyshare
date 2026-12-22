import { Dispatch, SetStateAction } from "react"
import getV2Session from "@/lib/v2BackendAPI/getV2Session"
import { Profile_info, Session_info } from "../../common/contexts"

/**
 * v2で有効なアカウントを取得し、画面のログイン状態へ反映する。
 * @returns ログイン中ならtrue。未ログインなら何も変更せずfalse
 */
export const resumeSession = async ({
    setSession,
    setProfile,
}: {
    setSession: Dispatch<SetStateAction<Session_info>>
    setProfile: Dispatch<SetStateAction<Profile_info | null>>
}): Promise<boolean> => {
    const account = await getV2Session()
    if (account === null) {
        return false
    }
    setProfile({
        displayName: account.displayName,
        avatar: account.avatarUrl,
    })
    setSession({ did: account.did, handle: account.handle })
    return true
}

export default resumeSession
