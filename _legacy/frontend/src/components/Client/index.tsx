import { useState, useEffect } from "react"
import ReactDOM from "react-dom"
import { posturl } from "@/env/envs"

import {
    Session_context,
    type Session_info,
    emptySession,
    Profile_context,
    type Profile_info,
    clickedButtonContext,
} from "./common/contexts"
import { type msgInfo } from "./common/types"
import AppForm from "./AppForm"
import InfoLabel from "./common/InfoLabel"
import ProcButton from "./common/ProcButton"

import LogoutButton from "./bsky/buttons/LogoutButton"
import LoadSession from "./bsky/unique/LoadSession"
import { link } from "./common/tailwindVariants"
import { buttonID } from "./bsky/types"
import InfoOverlay from "./bsky/unique/InfoOverlay"

const Component = ({ portalonly = false }: { portalonly?: boolean }) => {
    const [isLoaded, setIsLoad] = useState<boolean>(false)
    const [isProcessing, setProcessing] = useState<boolean>(false)
    const [session, setSession] = useState<Session_info>(emptySession)
    const [profile, setProfile] = useState<Profile_info | null>(null)
    const buttonstyle = ["font-medium", "rounded-full", "focus:outline-none"]
    const [msgInfo, setMsgInfo] = useState<msgInfo>({ msg: "", isError: false })
    const [clickedButtonID, setClickedButtonID] = useState<buttonID>("")

    const handleClick = () => {
        location.href = posturl
    }
    const appElem = document.getElementById("app")
    const handleLoaded = () => {
        const loadElem = document.getElementById("bload")
        const headerElem = document.getElementById("hload")
        const pageElem = document.getElementById("pload")
        if (isLoaded) {
            if (loadElem !== null) {
                loadElem.style.display = "none"
            }
            if (headerElem !== null) {
                headerElem.style.display = "none"
            }
            if (pageElem !== null) {
                pageElem.style.display = "none"
            }
        }
    }
    useEffect(() => {
        handleLoaded()
    }, [isLoaded])
    return (
        <Session_context.Provider value={{ session, setSession }}>
            <clickedButtonContext.Provider
                value={{ clickedButtonID, setClickedButtonID }}
            >
                <Profile_context.Provider value={{ profile, setProfile }}>
                    {/* Appページ向けコンポーネント */}
                    {!isLoaded && (
                        <>
                            <LoadSession
                                setMsgInfo={setMsgInfo}
                                setIsLoad={setIsLoad}
                            />
                        </>
                    )}
                    {appElem !== null &&
                        (isLoaded
                            ? ReactDOM.createPortal(
                                  <>
                                      <AppForm
                                          isProcessing={isProcessing}
                                          setProcessing={setProcessing}
                                          session={session}
                                          setMsgInfo={setMsgInfo}
                                      />
                                      <InfoOverlay
                                          msgInfo={msgInfo}
                                          hide={!isProcessing}
                                      />
                                      <InfoLabel msgInfo={msgInfo} />
                                      <div
                                          className={
                                              session.did === "" ? "mb-16" : ""
                                          }
                                      ></div>
                                  </>,
                                  appElem,
                              )
                            : //* 未ロード時はラベルのみ表示する（くるくるは親コンポーネントに埋め込まれている）
                              ReactDOM.createPortal(
                                  <>
                                      <InfoLabel msgInfo={msgInfo} />
                                  </>,
                                  appElem,
                              ))}
                </Profile_context.Provider>
                {/* 本体のコンポーネント */}
                {!portalonly &&
                    isLoaded &&
                    (session.did !== "" ? (
                        <>
                            <LogoutButton
                                className={buttonstyle}
                                reload={true}
                                isProcessing={isProcessing}
                                setProcessing={setIsLoad}
                            />
                        </>
                    ) : (
                        <ProcButton
                            handler={handleClick}
                            isProcessing={isProcessing}
                            disabled={isProcessing}
                            showAnimation={false}
                            context="ログイン"
                            className={buttonstyle}
                        />
                    ))}
            </clickedButtonContext.Provider>
        </Session_context.Provider>
    )
}
export default Component
