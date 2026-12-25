// utils
import { useState, useContext, Dispatch, SetStateAction } from "react"

// components
import ProcButton from "../../common/ProcButton"

// backend api
import deleteV2Session from "@/lib/v2BackendAPI/deleteV2Session"

// service
import { Session_context, emptySession } from "../../common/contexts"
import { type msgInfo } from "../../common/types"
import { resetLoginInfo } from "@/utils/useLocalStorage"

export const Component = ({
    className,
    setMsgInfo,
    reload,
    isProcessing,
    setProcessing,
}: {
    className?: Array<string>
    setMsgInfo?: Dispatch<SetStateAction<msgInfo>>
    reload: boolean
    isProcessing: boolean
    setProcessing: Dispatch<SetStateAction<boolean>>
}) => {
    const { session, setSession } = useContext(Session_context)
    const [loading, setLoad] = useState<boolean>(false)
    const handleLogout = async () => {
        setProcessing(true)
        setLoad(true)
        try {
            await deleteV2Session(session.did)
            resetLoginInfo()
            setSession(emptySession)
            if (setMsgInfo !== undefined) {
                setMsgInfo({
                    msg: "ログアウトしました!",
                    isError: false,
                })
            }
        } catch (error: unknown) {
            let msg: string = "Unexpected Unknown Error"
            if (error instanceof Error) {
                msg = error.name + ": " + error.message
            }
            if (setMsgInfo !== undefined) {
                setMsgInfo({
                    msg: msg,
                    isError: true,
                })
            }
        }
        setProcessing(false)
        setLoad(false)
        if (reload) {
            window.location.reload()
        }
    }

    return (
        <ProcButton
            handler={handleLogout}
            isProcessing={isProcessing}
            context="ログアウト"
            showAnimation={loading}
            className={className}
        />
    )
}

export default Component
