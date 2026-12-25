import { ReactNode, useState } from "react"
import { button_base } from "../common/tailwindVariants"
import { buildIntentUrl } from "./callPopup"
import { popupOptions } from "./types"

export const Component = ({
    options,
    labeltext,
    clikedtext,
    className,
}: {
    options: popupOptions
    labeltext: ReactNode
    clikedtext: ReactNode
    className?: string
}) => {
    const [clicked, setCliked] = useState<ReactNode>(<></>)
    const [color, setColor] = useState<"sky" | "blue" | "gray">("sky")
    const handleClick = () => {
        setCliked(clikedtext)
        setColor("gray")
    }
    return (
        <>
            {/* window.openはiPhoneのSafariで何も起きないことがあるため、通常のリンクで開く */}
            <a
                href={buildIntentUrl(options)}
                target="_blank"
                rel="noopener noreferrer"
                className={button_base({
                    color: color,
                    class: [
                        "w-fit",
                        "text-center",
                        "hover:text-white",
                        className,
                    ],
                })}
                onClick={handleClick}
            >
                {labeltext}
                {clicked}
            </a>
        </>
    )
}
export default Component
