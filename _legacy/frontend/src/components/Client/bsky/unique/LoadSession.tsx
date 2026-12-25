// utils
import { Dispatch, SetStateAction, useContext, useEffect } from "react"

// atproto
import deleteSession from "@/utils/atproto_api/deleteSession"

// service
import { type msgInfo } from "../../common/types"
import { takeLegacyRefreshJwt } from "@/utils/useLocalStorage"
import resumeSession from "../lib/resumeSession"
import { Session_context, Profile_context } from "../../common/contexts"

export const Component = ({
    setIsLoad,
    setMsgInfo,
}: {
    setIsLoad: Dispatch<SetStateAction<boolean>>
    setMsgInfo: Dispatch<SetStateAction<msgInfo>>
}) => {
    const { setSession } = useContext(Session_context)
    const { setProfile } = useContext(Profile_context)
    const handleLoad = async () => {
        // 以前の版が残したトークンは使わないため、Bluesky側でも無効にする。
        // 失敗してもブラウザからは削除済みのため、結果は待たない
        const legacyRefreshJwt = takeLegacyRefreshJwt()
        if (legacyRefreshJwt !== null) {
            void deleteSession({ refreshJwt: legacyRefreshJwt })
        }
        try {
            setMsgInfo({
                msg: "セッションの再開中...",
                isError: false,
            })
            const isResumed = await resumeSession({ setSession, setProfile })
            setMsgInfo({
                msg: isResumed ? "セッションを再開しました!" : "",
                isError: false,
            })
        } catch (error: unknown) {
            let msg: string = "Unexpected Unknown Error"
            if (error instanceof Error) {
                msg = error.name + ": " + error.message
            }
            setMsgInfo({
                msg: msg,
                isError: true,
            })
        }
        setIsLoad(true)
    }
    useEffect(() => {
        void handleLoad()
    }, [])

    return <></>
}

export default Component
