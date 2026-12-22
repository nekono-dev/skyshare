/**
 * 子の描画中に起きたエラーを受け止め、白い画面の代わりにエラー内容を表示する。
 *
 * - 受け止めたエラーの名前・メッセージ・発生場所（スタック）を画面に出し、報告に使えるようにする。
 * - 子の部品が壊れても、周りの画面（ナビゲーションなど）は残る。
 */
import React from "react"
import { useT } from "@/components/i18n/useTranslation"
import styles from "./index.module.css"

type Props = {
  children: React.ReactNode
}

type State = {
  error: Error | null
  componentStack: string
}

/** 画面に出すエラー内容。報告しやすいよう、1つの文字列にまとめる */
const describeError = (error: Error, componentStack: string): string =>
  [
    `${error.name}: ${error.message}`,
    error.stack ?? "",
    componentStack ? `Component stack:${componentStack}` : "",
  ]
    .filter(part => part !== "")
    .join("\n\n")

const ErrorPanel = ({ details }: { details: string }) => {
  const { t } = useT()
  return (
    <div className={styles.panel} role="alert" data-testid="error-boundary">
      <p className={styles.title}>{t("common.error.boundary.title")}</p>
      <p className={styles.description}>
        {t("common.error.boundary.description")}
      </p>
      <pre className={styles.details}>{details}</pre>
      <button
        type="button"
        className={styles.reload}
        onClick={() => window.location.reload()}
      >
        {t("common.error.boundary.reload")}
      </button>
    </div>
  )
}

export class ErrorBoundary extends React.Component<Props, State> {
  state: State = { error: null, componentStack: "" }

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error }
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(error, info.componentStack)
    this.setState({ componentStack: info.componentStack ?? "" })
  }

  render() {
    const { error, componentStack } = this.state
    if (error) {
      return <ErrorPanel details={describeError(error, componentStack)} />
    }
    return this.props.children
  }
}

export default ErrorBoundary
