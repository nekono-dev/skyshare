/**
 * 返信できる人と、引用を許可するかの入力欄。押すたびに `onChange` で伝える。
 *
 * - 選び方の決まりは `rules/gateSelection.ts` が持つ。
 * - リストの一覧は、開いたときに認証の要らない Bluesky の公開 API から取る。失敗したら、開き直すと取り直す。
 */
import { useEffect, useId, useState } from "react"
import SegmentedControl from "@/components/common/input/SegmentedControl"
import ToggleSwitch from "@/components/common/input/ToggleSwitch"
import { useT } from "@/components/i18n/useTranslation"
import {
  MAX_REPLY_GATE_RULES,
  type PostGateValue,
  type ReplyAudience,
} from "@/lib/atproto/gate"
import { getOwnLists, type OwnedList } from "@/lib/atproto/lists"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import {
  countGateRules,
  selectAudience,
  toggleGateList,
  toggleGateRule,
  type GateRule,
} from "./rules/gateSelection"
import ui from "@/styles/ui.module.css"
import styles from "./index.module.css"

const RULES: { rule: GateRule; labelKey: PlainMessageKey }[] = [
  { rule: "allowMentioned", labelKey: "post.gate.mentioned" },
  { rule: "allowFollower", labelKey: "post.gate.follower" },
  { rule: "allowFollowing", labelKey: "post.gate.following" },
]

const CHIP = `${ui["base-button"]} ${ui["text-button"]} ${ui["gray-button"]} ${ui["chip-button"]}`

/** 選択を切り替えるボタン */
const Chip = ({
  pressed,
  disabled,
  onClick,
  children,
}: {
  pressed: boolean
  disabled: boolean
  onClick: () => void
  children: React.ReactNode
}) => (
  <button
    type="button"
    className={CHIP}
    aria-pressed={pressed}
    disabled={disabled}
    onClick={onClick}
  >
    {children}
  </button>
)

type Lists = OwnedList[] | "loading" | "failed"

/** 自分のリストの一覧を取る。`did` が null の間は取らない。 */
const useOwnLists = (did: string | null): Lists => {
  const [lists, setLists] = useState<Lists>("loading")
  useEffect(() => {
    if (!did) return
    let cancelled = false
    setLists("loading")
    getOwnLists(did)
      .then(result => !cancelled && setLists(result))
      .catch(err => {
        console.error("PostGateFields: failed to load lists", err)
        if (!cancelled) setLists("failed")
      })
    return () => {
      cancelled = true
    }
  }, [did])
  return lists
}

type Props = {
  value: PostGateValue
  onChange: (next: PostGateValue) => void
  /** リストを取るアカウント。分からない間は、リストを選べない */
  accountDid?: string | null
  disabled?: boolean
}

const PostGateFields = ({
  value,
  onChange,
  accountDid,
  disabled = false,
}: Props) => {
  const { t } = useT()
  const listPanelId = useId()
  const [listsOpen, setListsOpen] = useState(value.listUris.length > 0)
  const lists = useOwnLists(listsOpen ? (accountDid ?? null) : null)
  const atLimit = countGateRules(value) >= MAX_REPLY_GATE_RULES

  return (
    <div className={styles.fields}>
      <div className={styles.group}>
        <span className={styles.label} aria-hidden>
          {t("post.gate.audience")}
        </span>
        <SegmentedControl<ReplyAudience>
          value={value.replyAudience}
          ariaLabel={t("post.gate.audience")}
          options={[
            { value: "everyone", label: t("post.gate.everyone") },
            { value: "nobody", label: t("post.gate.nobody") },
          ]}
          disabled={disabled}
          onChange={next => {
            if (next !== "custom") onChange(selectAudience(value, next))
          }}
        />
      </div>

      <div className={styles.group} role="group" aria-label={t("post.gate.or")}>
        <span className={styles.note}>
          {t("post.gate.orWithLimit", { max: MAX_REPLY_GATE_RULES })}
        </span>
        <div className={styles.chips}>
          {RULES.map(({ rule, labelKey }) => (
            <Chip
              key={rule}
              pressed={value[rule]}
              disabled={disabled || (!value[rule] && atLimit)}
              onClick={() => onChange(toggleGateRule(value, rule))}
            >
              {t(labelKey)}
            </Chip>
          ))}
          <button
            type="button"
            className={`${CHIP} ${ui["disclosure-button"]}`}
            aria-expanded={listsOpen}
            aria-controls={listPanelId}
            disabled={disabled || !accountDid}
            onClick={() => setListsOpen(open => !open)}
          >
            {t("post.gate.chooseFromLists")}
          </button>
        </div>
        {listsOpen && (
          <div id={listPanelId} className={styles.lists}>
            {lists === "loading" ? (
              <p className={styles.note}>{t("post.gate.listsLoading")}</p>
            ) : lists === "failed" ? (
              <p className={styles.error}>{t("post.gate.listsLoadFailed")}</p>
            ) : lists.length === 0 ? (
              <p className={styles.note}>{t("post.gate.listsEmpty")}</p>
            ) : (
              lists.map(({ uri, name }) => {
                const pressed = value.listUris.includes(uri)
                return (
                  <Chip
                    key={uri}
                    pressed={pressed}
                    disabled={disabled || (!pressed && atLimit)}
                    onClick={() => onChange(toggleGateList(value, uri))}
                  >
                    {name}
                  </Chip>
                )
              })
            )}
          </div>
        )}
      </div>

      <div className={styles.quote}>
        <span aria-hidden>{t("post.gate.allowQuote")}</span>
        <ToggleSwitch
          checked={value.allowQuote}
          disabled={disabled}
          label=""
          aria-label={t("post.gate.allowQuote")}
          onCheckedChange={allowQuote => onChange({ ...value, allowQuote })}
        />
      </div>
    </div>
  )
}

export default PostGateFields
