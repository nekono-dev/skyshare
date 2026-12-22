import React, { createContext } from "react"
import { buttonID } from "../bsky/types"

/**
 * ログイン中のアカウント。トークンはv2のHttpOnly Cookieにあり、画面側では持たない。
 * @param did 未ログインの場合は空文字
 */
export type Session_info = {
    did: string
    handle: string | null
}
export const emptySession: Session_info = { did: "", handle: null }
export const Session_context = createContext(
    {} as {
        session: Session_info
        setSession: React.Dispatch<React.SetStateAction<Session_info>>
    },
)

export type Profile_info = {
    displayName?: string
    avatar?: string
}
export const Profile_context = createContext(
    {} as {
        profile: Profile_info | null
        setProfile: React.Dispatch<React.SetStateAction<Profile_info | null>>
    },
)

export const clickedButtonContext = createContext(
    {} as {
        clickedButtonID: buttonID
        setClickedButtonID: React.Dispatch<React.SetStateAction<buttonID>>
    },
)
