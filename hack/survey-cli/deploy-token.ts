/**
 * 再配備トークンの取得元を選び、保存前の安全性を確認する。
 *
 * - `.dev.vars` の対象行は環境変数の有無にかかわらず検証する。
 */
import { dirname, resolve } from "node:path"
import { fileURLToPath } from "node:url"
import {
    checkEnvLineWritable as defaultCheckEnvLineWritable,
    EnvLineError,
    readEnvLine as defaultReadEnvLine,
    type EnvLineRule,
    type EnvLineWriteMode,
    writeEnvLine as defaultWriteEnvLine,
} from "./account"

export type ResolvedDeployToken = {
    token: string
    source: "env" | "file"
    pendingSave: boolean
}

export type DeployTokenErrorKind =
    "invalid-token" | "storage-read" | "storage-write"

export class DeployTokenError extends Error {
    constructor(readonly kind: DeployTokenErrorKind) {
        super(kind)
        this.name = "DeployTokenError"
    }
}

export type SurveyDeployTokenService = {
    resolveToken(options: {
        checkWritable: boolean
    }): Promise<ResolvedDeployToken | undefined>
    persistToken(token: ResolvedDeployToken | undefined): Promise<void>
}

type ReadEnvLine = typeof defaultReadEnvLine
type CheckEnvLineWritable = typeof defaultCheckEnvLineWritable
type WriteEnvLine = (
    rule: EnvLineRule,
    value: string,
    options: { mode: EnvLineWriteMode; root?: string },
) => ReturnType<typeof defaultWriteEnvLine>

export type SurveyDeployTokenOptions = {
    root?: string
    env?: NodeJS.ProcessEnv
    readEnvLine?: ReadEnvLine
    checkEnvLineWritable?: CheckEnvLineWritable
    writeEnvLine?: WriteEnvLine
    writeStderr?: (text: string) => void
}

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..")

const validDeployToken = (value: string): boolean =>
    !/[\u0027\u0022\u0000-\u001f\u007f-\u009f\u2028\u2029]/u.test(value)

const deployTokenEnvLineRule: EnvLineRule = {
    key: "SURVEY_DEPLOY_TOKEN",
    validate: validDeployToken,
}

const deployTokenError = (kind: DeployTokenErrorKind): DeployTokenError =>
    new DeployTokenError(kind)

export const createSurveyDeployTokenService = (
    options: SurveyDeployTokenOptions = {},
): SurveyDeployTokenService => {
    const root = resolve(options.root ?? defaultRoot)
    const env = options.env ?? process.env
    const read = options.readEnvLine ?? defaultReadEnvLine
    const checkWritable =
        options.checkEnvLineWritable ?? defaultCheckEnvLineWritable
    const write = options.writeEnvLine ?? defaultWriteEnvLine
    const writeStderr =
        options.writeStderr ?? ((text: string) => process.stderr.write(text))

    return {
        resolveToken: async ({ checkWritable: shouldCheckWritable }) => {
            let fileToken: string | undefined
            try {
                fileToken = await read(deployTokenEnvLineRule, root)
            } catch (error) {
                if (error instanceof EnvLineError && error.kind === "invalid")
                    throw deployTokenError("invalid-token")
                throw deployTokenError("storage-read")
            }

            const envToken = env.SURVEY_DEPLOY_TOKEN
            if (envToken !== undefined && !validDeployToken(envToken))
                throw deployTokenError("invalid-token")

            if (envToken !== undefined) {
                const pendingSave = envToken !== "" && fileToken === undefined
                if (shouldCheckWritable && pendingSave) {
                    try {
                        await checkWritable(root)
                    } catch {
                        throw deployTokenError("storage-write")
                    }
                }
                return {
                    token: envToken,
                    source: "env",
                    pendingSave,
                }
            }

            if (fileToken) {
                return {
                    token: fileToken,
                    source: "file",
                    pendingSave: false,
                }
            }

            return undefined
        },
        persistToken: async token => {
            if (
                token === undefined ||
                token.token === "" ||
                token.source !== "env" ||
                !token.pendingSave
            )
                return

            let result
            try {
                result = await write(deployTokenEnvLineRule, token.token, {
                    mode: "append-if-absent",
                    root,
                })
            } catch {
                throw deployTokenError("storage-write")
            }
            if (result === "written")
                writeStderr("再配備トークンを .dev.vars に記録しました。\n")
        },
    }
}
