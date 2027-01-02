/**
 * アンケートを、入口のあった場所に 1 問ずつ表示する。
 *
 * - 選択と進み具合を持ち、最後の質問で送信を通知する。前の質問へ戻っても選択は残る。
 * - 個人情報の取り扱いの案内は、送信する直前の質問に出す。
 */
import { useEffect, useRef, useState } from "react"
import ChoiceQuestion from "@/components/common/select/ChoiceQuestion"
import { renderSlots } from "@/components/i18n/renderSlots"
import { useLocale, useT } from "@/components/i18n/useTranslation"
import closeIcon from "@/images/close-muted.svg"
import {
  emptyDraft,
  toAnswers,
  type SurveyDraft,
} from "@/lib/survey/answerDraft"
import { localize, type Survey } from "@/lib/survey/definition"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

export type SurveyPanelProps = {
  survey: Survey
  /** 送信中。質問と操作を押せなくする */
  busy: boolean
  /** 直近の送信が失敗したか。真なら失敗の文言を示す */
  failed: boolean
  /** 完了した回答を通知する（送信本文は単一が文字列、複数が配列） */
  onSubmit: (answers: Record<string, string | string[]>) => void
  /** 回答せずに閉じる操作 */
  onDecline: () => void
}

/**
 * アンケートの欄を描画する。
 *
 * Input: `SurveyPanelProps`
 * Output: 進み具合・質問 1 つ・戻る（最初の質問では「回答しない」）・次へ（最後の質問では「送信する」）
 *
 * 例: 2 問のアンケートでは、1 問目を選んで「次へ」、2 問目を選んで「送信する」と `onSubmit` を呼ぶ。
 */
const SurveyPanel = ({
  survey,
  busy,
  failed,
  onSubmit,
  onDecline,
}: SurveyPanelProps) => {
  const locale = useLocale()
  const { t, raw } = useT()
  const [draft, setDraft] = useState<SurveyDraft>(() => emptyDraft(survey))
  const [step, setStep] = useState(0)
  const panelRef = useRef<HTMLElement>(null)

  const total = survey.questions.length
  const question = survey.questions[step]
  const selectedIds = draft[question.id] ?? []
  const isLast = step === total - 1
  const progress = t("survey.progress", { current: step + 1, total })

  // 開いたときと質問が変わったときに、読み上げとキーボードの位置を欄の先頭へ移す
  useEffect(() => {
    panelRef.current?.focus({ preventScroll: true })
    panelRef.current?.scrollIntoView({ block: "nearest" })
  }, [step])

  const quietButton = `${ui["base-button"]} ${ui["text-button"]} ${ui["ghost-button"]} ${ui["flush-start"]}`

  return (
    <section
      ref={panelRef}
      className={styles.panel}
      aria-label={progress}
      tabIndex={-1}
      data-testid="survey-panel"
    >
      <div className={styles.head}>
        <span className={styles.progress}>{progress}</span>
        <button
          type="button"
          className={styles.close}
          aria-label={t("survey.close")}
          disabled={busy}
          onClick={onDecline}
        >
          <img src={closeIcon.src} width={24} height={24} alt="" />
        </button>
      </div>
      <div className={styles.bar} aria-hidden>
        {survey.questions.map(({ id }, index) => (
          <span
            key={id}
            className={index <= step ? styles["bar-done"] : undefined}
          />
        ))}
      </div>
      <ChoiceQuestion
        key={question.id}
        kind={question.kind}
        legend={<strong>{localize(question.title, locale)}</strong>}
        choices={question.options.map(option => ({
          id: option.id,
          label: localize(option.label, locale),
        }))}
        selectedIds={selectedIds}
        maxSelect={
          question.kind === "multiple" ? question.maxSelect : undefined
        }
        disabled={busy}
        onChange={next => setDraft(prev => ({ ...prev, [question.id]: next }))}
      />
      {isLast ? (
        <p className={styles.note}>
          {renderSlots(raw("survey.privacy"), {
            link: (
              <a href="/privacy/" target="_blank" rel="noreferrer">
                {t("privacy.link")}
              </a>
            ),
          })}
        </p>
      ) : null}
      {failed && isLast ? (
        <p role="alert" className={styles.error}>
          {t("survey.submitFailed")}
        </p>
      ) : null}
      <div className={styles.actions}>
        {step === 0 ? (
          <button
            type="button"
            className={quietButton}
            disabled={busy}
            onClick={onDecline}
          >
            {t("survey.decline")}
          </button>
        ) : (
          <button
            type="button"
            className={quietButton}
            disabled={busy}
            onClick={() => setStep(step - 1)}
          >
            {t("survey.back")}
          </button>
        )}
        <button
          type="button"
          className={`${ui["base-button"]} ${ui["text-button"]} ${ui["blue-button"]}`}
          disabled={busy || selectedIds.length === 0}
          onClick={() =>
            isLast ? onSubmit(toAnswers(survey, draft)) : setStep(step + 1)
          }
        >
          {t(isLast ? "survey.submit" : "survey.next")}
        </button>
      </div>
    </section>
  )
}

export default SurveyPanel
