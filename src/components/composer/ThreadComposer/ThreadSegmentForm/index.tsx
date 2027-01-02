/**
 * スレッドの各投稿セグメントを編集または簡略表示する。
 *
 * - 非表示の編集欄もマウントしておき、切替時に添付プレビューの state を保つ。
 * - X・タイッツーの文字数上限は、本文外に付く URL 分を差し引く。Bluesky は補正しない。
 */
import { useT } from "@/components/i18n/useTranslation"
import type { PlainMessageKey } from "@/lib/i18n/translate"
import React, { useEffect, useRef, useState } from "react"
import Avatar from "@/components/common/media/Avatar"
import CharacterCounters, {
  type CounterSpec,
} from "@/components/common/input/CharacterCounters"
import ImagePicker, {
  type ImagePickerHandle,
} from "@/components/composer/ThreadComposer/ImagePicker"
import {
  OgpFetchButton,
  useOgpFetch,
} from "@/components/composer/ThreadComposer/OgpFetchButton"
import OgpPreview from "@/components/composer/ThreadComposer/ThreadSegmentForm/OgpPreview"
import VideoPicker, {
  type VideoPickerHandle,
  type VideoUpload,
} from "@/components/composer/ThreadComposer/ThreadSegmentForm/VideoPicker"
import LanguageSelect from "@/components/composer/ThreadComposer/ThreadSegmentForm/LanguageSelect"
import SpecialTextPanel from "@/components/composer/ThreadComposer/ThreadSegmentForm/SpecialTextPanel"
import MediaButton from "@/components/composer/ThreadComposer/ThreadSegmentForm/MediaButton"
import { pickMedia } from "@/components/composer/ThreadComposer/ThreadSegmentForm/MediaButton/pickMedia"
import SettingsDialog from "@/components/common/dialog/SettingsDialog"
import PostGateFields from "@/components/composer/PostGateFields"
import SelfLabelsSelect, {
  selfLabelNameKey,
} from "@/components/composer/ThreadComposer/SelfLabelsSelect"
import SuggestPopover from "@/components/composer/ThreadComposer/ThreadSegmentForm/SuggestPopover"
import {
  defaultThumbnailMask,
  readThumbnailMaskSetting,
  writeThumbnailMaskSetting,
} from "@/lib/settings/thumbnailMaskSettings"
import {
  isMaskActive,
  maskForMode,
  maskKey,
  type ThumbnailMask,
} from "@/lib/image/thumbnailMask"
import { useCreatorSetting } from "@/components/settings/Settings/useCreatorSetting"
import { isDefaultPostGateValue } from "@/lib/settings/postGateSettings"
import {
  countGraphemes,
  countTaittsuuLength,
  countWeightedTweetLength,
} from "@/lib/share/textCount"
import {
  resolveCounterReserve,
  type CounterTarget,
} from "@/lib/share/counterReserve"
import PostBodyEditor from "@/components/composer/ThreadComposer/ThreadSegmentForm/PostBodyEditor"
import { useSuggest } from "@/components/composer/ThreadComposer/hooks/useSuggest"
import {
  MAX_POST_GRAPHEMES,
  revokeImageEntry,
  revokeVideoEntry,
  type SegmentState,
} from "@/components/composer/ThreadComposer/rules/segments"
import { watchFit } from "@/lib/platform/watchFit"
import styles from "./index.module.css"
import ui from "@/styles/ui.module.css"
import communityIcon from "@/images/community.svg"
import globeIcon from "@/images/globe.svg"
import plusIcon from "@/images/plus.svg"

type Props = {
  segment: SegmentState
  index: number
  isActive: boolean
  hasNext: boolean
  canRemove: boolean
  avatarUrl?: string | null
  accountDid?: string | null
  /** 動画のアップロードの差し替え（お試し表示用）。省略時は動画サービスへ送る */
  uploadVideo?: VideoUpload
  disabled: boolean
  variant: "dialog" | "page"
  hashtagSuggestEnabled: boolean
  mentionSuggestEnabled: boolean
  onActivate: () => void
  /** 末尾へセグメントを追加できるか（上限到達時はfalse） */
  canAddSegment: boolean
  /** 投稿ボタンが押せない理由（動画のアップロード待ち・文字数の超過など）。無ければ null */
  submitBlockedReason: PlainMessageKey | null
  onAddSegment: () => void
  /** スレッドに追加のボタンの左に置く、予約の日時の指定のボタン（編集中のセグメントだけに渡す） */
  runAtPicker?: React.ReactNode
  /** 真なら、画像からリンクカードを作らない（「画像を自分で添付する」がオンのとき） */
  linkCardDisabled: boolean
  /** リンクカードの元になる投稿の位置。なければ -1 */
  cardIndex: number
  /** この投稿の画像からリンクカードを作るように選ぶ。選べないとき（クリエイターモードがオフ）は渡さない */
  onChooseCard?: () => void
  /** 予約の実行日時が設定されているか。設定中は動画を添付できない */
  scheduled?: boolean
  /** フォーム全体の操作。編集中のセグメントの中に、決まった場所で出す */
  formActions: {
    /** 道具の行の上: 投稿できない理由など、フォーム全体の知らせ */
    notice: React.ReactNode
    /** 文字数の左: 書きかけをやめる */
    cancel: React.ReactNode
    /** 文字数のすぐ下: やめる前の確認（開いているときだけ） */
    quitPanel: React.ReactNode
    /** 投稿の設定の右: 下書きを開く（新規投稿の画面では、見出しの行に出すためここには置かない） */
    drafts: React.ReactNode
    /** いちばん下: 投稿後に開く共有先。「投稿」が画面の隅に来ないよう、その下に置く */
    /** `aside` は、説明と同じ行の右に並べるもの */
    shareTarget: (aside: React.ReactNode) => React.ReactNode
    /** 道具の行の右端: クリエイターモードの切り替えと、投稿する */
    submit: React.ReactNode
    /** 道具の行のすぐ上: 予約日時かクリエイターモードの欄（開いているときだけ） */
    panel: React.ReactNode
  }
  /** スレッド全体で共用する返信と引用の制限。渡すと、この投稿では変更できない */
  sharedPostGate?: SegmentState["postGate"] | null
  onRemove: () => void
  onChange: (next: SegmentState) => void
  onRequestSubmit: () => void
  /** 表示する共有先カウンタ（X / タイッツー）。Blueskyのカウンタは常に表示する */
  counterTargets: CounterTarget[]
  /**
   * 共有文の末尾に付く skyshare entry の予測URL。entryが作られない場合は null。
   * 共有文は先頭セグメントの本文を使うため、補正を受けるのも先頭セグメントのみ。
   */
  estimatedEntryUrl: string | null
  /** サムネ加工後の作り直し中かどうかを親へ伝える（作り直し中は投稿を待たせる） */
  onThumbnailPendingChange?: (pending: boolean) => void
}

const xWarnCount = 140
const taittsuuWarnCount = 140

/**
 * 本文欄に出す文字数カウンタの定義を組み立てる。
 *
 * 処理の趣旨:
 * - 共有文の末尾に付くURL（skyshare entry・本文に無いリンクカード）の分だけ、
 *   X・タイッツーの右側の値（上限）と警告開始値を減らし、警告色・エラー色を早めに出す。
 *   左側の値（本文の実文字数）は変えない。Blueskyは末尾URLが本文に入らないため補正しない。
 *
 * Input:
 * - `targets`: 表示する共有先カウンタ
 * - `reserves`: 共有先ごとに上限から引く量（カウンタ単位）
 * - `taittsuuLabel`: タイッツーのカウンタ末尾に出すラベル（言語ごとの文言）
 *
 * Output:
 * - `CounterSpec` の配列（共有先カウンタ → Bluesky の順）
 *
 * 例:
 * - 入力: `["x"]`, `{ x: 12, taittsuu: 0 }`, `"ﾀｲｯﾂｰ"`
 * - 出力: X（上限128）, Bluesky（上限300）
 */
const buildTextCounters = (
  targets: CounterTarget[],
  reserves: Record<CounterTarget, number>,
  taittsuuLabel: string,
): CounterSpec[] => {
  const specs: CounterSpec[] = []
  if (targets.includes("x")) {
    const limit = xWarnCount - reserves.x
    specs.push({
      key: "x",
      label: "X",
      count: countWeightedTweetLength,
      maxAssumed: limit,
      warnAt: limit,
      reduced: reserves.x > 0,
    })
  }
  if (targets.includes("taittsuu")) {
    const limit = taittsuuWarnCount - reserves.taittsuu
    specs.push({
      key: "taittsuu",
      label: taittsuuLabel,
      count: countTaittsuuLength,
      maxAssumed: limit,
      warnAt: limit,
      reduced: reserves.taittsuu > 0,
    })
  }
  specs.push({
    key: "bsky",
    label: "Bluesky",
    count: countGraphemes,
    maxAssumed: MAX_POST_GRAPHEMES,
    errorAt: MAX_POST_GRAPHEMES,
  })
  return specs
}
const pageMaxRows = 7
const pageMinRows = 3

/**
 * 簡略化表示用に本文冒頭を切り詰める。
 *
 * Input:
 * - `text`: セグメント本文
 *
 * Output:
 * - 改行を除去し80文字までに切り詰めた文字列
 */
const summarizeText = (text: string): string => {
  const singleLine = text.replace(/\s+/g, " ").trim()
  if (singleLine.length <= 80) return singleLine
  return `${singleLine.slice(0, 80)}…`
}

/**
 * スレッド投稿の1セグメントを描画する。
 *
 * Input:
 * - `segment`/`isActive`/`hasNext`/`canRemove`等: セグメント状態と表示制御に必要な値一式
 *
 * Output:
 * - アクティブなら入力補助UI一式、非アクティブならグレーアウトした簡略表示
 */
const Component: React.FC<Props> = ({
  segment,
  index,
  isActive,
  hasNext,
  canRemove,
  avatarUrl,
  accountDid,
  uploadVideo,
  disabled,
  variant,
  hashtagSuggestEnabled,
  mentionSuggestEnabled,
  onActivate,
  canAddSegment,
  submitBlockedReason,
  onAddSegment,
  runAtPicker,
  scheduled = false,
  linkCardDisabled,
  cardIndex,
  onChooseCard,
  formActions,
  sharedPostGate = null,
  onRemove,
  onChange,
  onRequestSubmit,
  counterTargets,
  estimatedEntryUrl,
  onThumbnailPendingChange,
}) => {
  const { t } = useT()
  // 共有文に使われる先頭セグメントのみ、末尾URL分を上限から引く（本文・リンクカードの変更に追従）
  const linkCardUrl = segment.ogpResult?.sourceUrl ?? ""
  const reserveFor = (target: CounterTarget): number =>
    index === 0
      ? resolveCounterReserve({
          target,
          body: segment.text,
          entryUrl: estimatedEntryUrl,
          linkCardUrl,
        })
      : 0
  const textCounters = buildTextCounters(
    counterTargets,
    {
      x: reserveFor("x"),
      taittsuu: reserveFor("taittsuu"),
    },
    t("post.composer.counterLabel.taittsuu"),
  )
  const postGate = sharedPostGate ?? segment.postGate
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [specialOpen, setSpecialOpen] = useState(false)
  // 今の設定を、ボタンに「誰でも反応可能・ネタバレ」のようにまとめて出す
  const labelNameKey = selfLabelNameKey(segment.selfLabel)
  const restricted = !isDefaultPostGateValue(postGate)
  const labelName = labelNameKey && t(labelNameKey)
  const settingsSummary = [
    t(restricted ? "post.segment.gateRestricted" : "post.segment.gateOpen"),
    labelName,
  ]
    .filter(Boolean)
    .join("・")
  // 入りきらない幅では、ラベルの名前（英語の補足は省く）だけにする。反応の制限は、絵で分かる
  const settingsShort =
    labelName?.replace(/\s*\(.*\)$/, "") ||
    t(
      restricted
        ? "post.segment.gateRestrictedShort"
        : "post.segment.gateOpenShort",
    )
  // 本文を入力しているか（画像の説明文の入力と区別する）。ボタンへフォーカスが移っただけでは変えず、
  // キーボードが閉じきるまで見え方を保つ。実際に見え方を変えるのは、キーボードが出ている間だけ（CSS）
  const [typingBody, setTypingBody] = useState(false)
  const handleAreaFocus = ({ target }: React.FocusEvent<HTMLElement>) => {
    if (target === editorRef.current) setTypingBody(true)
    else if (target.matches('textarea, input:not([type="file"])'))
      setTypingBody(false)
  }
  const [isDraggingMedia, setIsDraggingMedia] = useState(false)
  const imagePickerRef = useRef<ImagePickerHandle>(null)
  // 画像か動画を添付しているか（作り直すサムネがある条件）
  // カードになる投稿はスレッドで 1 つだけ。ほかの投稿の画像・動画は、カードの見た目にしない
  const plainNote =
    cardIndex === -1 || cardIndex === index
      ? null
      : linkCardDisabled
        ? t("image.card.plainNote")
        : t("image.card.plainNoteWithCard", { index: cardIndex + 1 })
  const hasMedia = !!segment.imageEntry || !!segment.videoEntry
  const isMaskReason = submitBlockedReason === "image.submit.waitMask"
  const [maskPending, setMaskPending] = useState({ image: false, video: false })
  const pendingChangeRef = useRef(onThumbnailPendingChange)
  pendingChangeRef.current = onThumbnailPendingChange
  useEffect(() => {
    // 添付が無ければ、作り直すサムネも無いので投稿を待たせない
    pendingChangeRef.current?.(
      hasMedia && (maskPending.image || maskPending.video),
    )
  }, [maskPending, hasMedia])
  useEffect(() => () => pendingChangeRef.current?.(false), [])
  // サムネのぼかしの設定。ラベルの有無が変わったら、その状態で前回保存した設定を初期値にする。
  // この投稿で自分で選んだぼかしは、ラベルを付け外ししても上書きしない。
  const [chosenMask, setThumbnailMask] = useState<ThumbnailMask>(() =>
    defaultThumbnailMask(undefined),
  )
  const [creatorMode] = useCreatorSetting("creatorMode")
  // クリエイターモードでしか選べない加工は、オフの間だけぼかしで代える（選択は残す）
  const thumbnailMask = maskForMode(chosenMask, creatorMode)
  const maskChosenRef = useRef(false)
  // 書き戻した予約の画像は、保存済みのサムネを使う。前回の設定で勝手に作り直さない
  const isRestoredRef = useRef(!!segment.imageEntry)
  const maskLabel = segment.selfLabel || undefined
  useEffect(() => {
    if (maskChosenRef.current) return
    setThumbnailMask(
      isRestoredRef.current && !maskLabel
        ? defaultThumbnailMask(undefined)
        : readThumbnailMaskSetting(maskLabel),
    )
  }, [maskLabel])
  const handleMaskChange = (next: ThumbnailMask) => {
    // 代わりのぼかしのまま位置だけを直したときは、元の選択を上書きしない
    if (
      thumbnailMask !== chosenMask &&
      maskKey(next) === maskKey(thumbnailMask)
    )
      return
    maskChosenRef.current = isMaskActive(next)
    setThumbnailMask(next)
    writeThumbnailMaskSetting(maskLabel, next)
  }
  const videoPickerRef = useRef<VideoPickerHandle>(null)
  const mediaInputRef = useRef<HTMLInputElement>(null)
  const imagePreviewContainerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const toolsRef = useRef<HTMLDivElement>(null)
  const areaRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (areaRef.current && toolsRef.current)
      return watchFit(areaRef.current, toolsRef.current, 520)
  }, [])
  const settingsRef = useRef<HTMLButtonElement>(null)
  const cancelShown = isActive && !!formActions.cancel
  useEffect(() => {
    const button = settingsRef.current
    const full = button?.querySelector("span")
    if (button && full) return watchFit(button, full)
  }, [settingsSummary, segment.languageCode, cancelShown, isActive])

  // スマホの新規投稿で、本文以外（見出し・ボタン・添付など）の高さを測り、本文の欄の上限を決められるようにする
  useEffect(() => {
    const editor = editorRef.current
    const sheet = editor?.closest<HTMLElement>("[data-overlay-content]")
    if (!editor || !sheet || !isActive || variant !== "dialog") return
    const measure = () => {
      // 上限に達していない欄の下の余白は、文章が増えれば使えるので、ほかの部品の高さに数えない
      const wrapper = editor.parentElement!
      const box = getComputedStyle(wrapper)
      const edges =
        parseFloat(box.paddingTop) +
        parseFloat(box.paddingBottom) +
        wrapper.offsetHeight -
        wrapper.clientHeight
      const rest = sheet.scrollHeight - wrapper.offsetHeight + edges
      editor.style.setProperty("--composer-rest", `${rest}px`)
      // 画像を除いた高さ。入力中に、本文の 4 行を取った残りを画像に使うため
      const media = mediaRef.current
      media?.style.setProperty(
        "--composer-fixed",
        `${rest - media.offsetHeight}px`,
      )
      // 開いた欄を、固定した部品に隠れない位置まで送るために使う
      const heightOf = (target: Element | null | undefined) =>
        `${(target as HTMLElement | null)?.offsetHeight ?? 0}px`
      sheet.style.setProperty(
        "--fixed-header-height",
        heightOf(sheet.querySelector("[data-composer-header]")),
      )
      sheet.style.setProperty(
        "--fixed-footer-height",
        heightOf(
          editor
            .closest("[data-testid=segment-editor]")
            ?.querySelector("[data-composer-footer]"),
        ),
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(sheet)
    for (const child of sheet.querySelectorAll("form, form > *"))
      observer.observe(child)
    return () => observer.disconnect()
  }, [isActive, variant])

  const update = (partial: Partial<SegmentState>) =>
    onChange({ ...segment, ...partial })

  useEffect(() => {
    return () => {
      revokeImageEntry(segment.imageEntry)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [segment.imageEntry])

  // 動画のプレビューURLは進捗更新のたびに `videoEntry` が作り直されても変わらないため、
  // URL をキーにして解放する（進捗更新のたびに解放しない）。
  const videoPosterPreview = segment.videoEntry?.posterPreview
  useEffect(() => {
    return () => {
      if (videoPosterPreview) URL.revokeObjectURL(videoPosterPreview)
    }
  }, [videoPosterPreview])
  const videoThumbnailPreview = segment.videoEntry?.thumbnailPreview
  useEffect(() => {
    return () => {
      if (videoThumbnailPreview) URL.revokeObjectURL(videoThumbnailPreview)
    }
  }, [videoThumbnailPreview])

  const suggest = useSuggest({
    text: segment.text,
    onReplaceText: text => update({ text }),
    editorRef,
    disabled,
    hashtagSuggestEnabled,
    mentionSuggestEnabled,
    accountDid,
  })

  const ogpFetch = useOgpFetch({
    text: segment.text,
    value: segment.ogpResult,
    onChange: nextOgp => {
      if (nextOgp) {
        update({ ogpResult: nextOgp, imageEntry: null })
        revokeImageEntry(segment.imageEntry)
        return
      }
      update({ ogpResult: nextOgp })
    },
    disabled,
  })

  // 「リンクカードを取得」を出すか。画像を付けているときと、その URL のカードを取得済みのときは出さない
  const canFetchOgp =
    !!ogpFetch.detectedUrl &&
    !segment.imageEntry &&
    segment.ogpResult?.sourceUrl !== ogpFetch.detectedUrl

  const autoGrowText = variant === "page"

  // 動画を付けられない理由。付けられるときは null
  const videoBlocked: PlainMessageKey | null = segment.imageEntry
    ? "video.picker.exclusiveWithImage"
    : segment.ogpResult
      ? "video.picker.exclusiveWithOgp"
      : scheduled
        ? "video.picker.exclusiveWithSchedule"
        : null
  // 選んだもののうち、付けなかったファイルがあるときの知らせ
  const [mediaNotice, setMediaNotice] = useState<PlainMessageKey | null>(null)

  /** 選ばれた・ドロップされたファイルから、画像か動画のどちらかを付ける */
  const addMedia = (files: File[]) => {
    if (disabled || segment.videoEntry) return
    const picked = pickMedia(files, videoBlocked)
    setMediaNotice(picked?.notice ?? null)
    if (!picked || picked.files.length === 0) return
    if (picked.kind === "image")
      void imagePickerRef.current?.addFiles(picked.files)
    else void videoPickerRef.current?.addFile(picked.files[0])
  }

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (disabled) return

    const items = e.clipboardData?.items
    if (!items) return

    const files = Array.from(items)
      .filter(item => item.kind === "file" && item.type.startsWith("image/"))
      .map(item => item.getAsFile())
      .filter((file): file is File => file !== null)

    if (files.length === 0) return

    e.preventDefault()
    addMedia(files)
  }

  /** スレッドからこの投稿を外す */
  const removeSelf = () => {
    revokeImageEntry(segment.imageEntry)
    revokeVideoEntry(segment.videoEntry)
    onRemove()
  }

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || !(e.ctrlKey || e.metaKey)) return
    e.preventDefault()
    onRequestSubmit()
  }

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (disabled) return
    if (!e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    setIsDraggingMedia(true)
  }

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return
    setIsDraggingMedia(false)
  }

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    if (!e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    setIsDraggingMedia(false)
    if (disabled) return

    addMedia(Array.from(e.dataTransfer.files))
  }

  // アバター列（アバター＋後続segmentへの連結線）。編集表示・簡略表示のそれぞれの
  // 先頭行に置くため、JSXを使い回す。
  const avatarCol = (
    <div className={styles["avatar-col"]}>
      <Avatar src={avatarUrl} alt="" aria-hidden size="md" />
      {hasNext && (
        <div className={styles["connector-line"]} aria-hidden="true" />
      )}
    </div>
  )

  return (
    <div
      className={`${styles.segment} ${variant === "dialog" && isActive ? styles.fill : ""}`}
      data-testid={`thread-segment-${index}`}
    >
      <>
        {/* isActiveで丸ごと出し分けず、両ブロックを常時マウントしたままhidden属性で
            表示/非表示を切り替える。ImagePicker等の重い入力コンポーネントをアンマウント
            すると内部state（ImagePickerのslots等）が失われ、非アクティブから戻った際に
            画像プレビューが消えて見える不具合があったため（`hidden`要素は自然に
            フォーカス対象外・非表示になるため、追加のCSSは不要）。 */}
        <div
          ref={areaRef}
          hidden={!isActive}
          data-testid="segment-editor"
          className={`${styles["editor-area"]} ${isDraggingMedia ? styles["drag-over"] : ""}`}
          data-typing-body={typingBody || undefined}
          onFocus={handleAreaFocus}
          onPaste={handlePaste}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          {isDraggingMedia && (
            <div className={styles["drag-overlay"]} aria-hidden>
              {t("post.segment.dropMedia")}
            </div>
          )}

          <div className={styles.row}>
            {avatarCol}
            <div className={styles.body}>
              <PostBodyEditor
                rows={variant === "page" ? pageMinRows : pageMaxRows}
                maxRows={autoGrowText ? pageMaxRows : undefined}
                autoGrow={autoGrowText}
                placeholder={
                  index === 0
                    ? t("post.segment.placeholderFirst")
                    : t("post.segment.placeholderNext")
                }
                value={segment.text}
                onChange={text => update({ text })}
                onBlur={suggest.handleBlur}
                onKeyDown={e => {
                  suggest.handleKeyDown(e)
                  handleTextareaKeyDown(e)
                }}
                onCompositionStart={suggest.handleCompositionStart}
                onCompositionEnd={suggest.handleCompositionEnd}
                onCaretMove={suggest.handleCaretMove}
                disabled={disabled}
                wrapperClassName={styles["text-input-wrapper"]}
                editorRef={editorRef}
              />
              <SuggestPopover
                candidates={suggest.candidates}
                activeIndex={suggest.activeIndex}
                position={suggest.position}
                listboxId={suggest.listboxId}
                onHoverIndex={suggest.onHoverIndex}
                onSelect={suggest.onSelect}
                onDismiss={suggest.close}
              />
            </div>
            {canRemove && (
              <button
                type="button"
                className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-red"]} ${ui["flush-end"]} ${styles["remove-active"]}`}
                aria-label={t("post.segment.removeActive")}
                disabled={disabled}
                onClick={removeSelf}
              >
                {t("post.segment.remove")}
              </button>
            )}
          </div>

          <div
            ref={mediaRef}
            className={styles.media}
            data-sheet-full={hasMedia || undefined}
          >
            {/* 切って見せている間に押すと、キーボードを閉じて全体を出す */}
            <button
              type="button"
              className={styles["media-cover"]}
              aria-label={t("image.card.showAll")}
              tabIndex={-1}
              onClick={() => editorRef.current?.blur()}
            />
            <OgpPreview
              ogpFetch={ogpFetch}
              disabled={disabled}
              onRemove={() => {
                update({ ogpResult: null })
                ogpFetch.clearOgpStatus()
              }}
            />
            <div className={styles["media-preview"]}>
              <div ref={imagePreviewContainerRef} />
              {onChooseCard &&
                plainNote !== null &&
                !linkCardDisabled &&
                hasMedia && (
                  <button
                    type="button"
                    className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]} ${ui["flush-start"]} ${styles["choose-card"]}`}
                    disabled={disabled}
                    onClick={onChooseCard}
                  >
                    {t("image.card.choose")}
                  </button>
                )}
              {/* 強さを変えるたびに出入りするため、行を取らず画像に重ねて画面の上下動を防ぐ */}
              {isMaskReason && (
                <p
                  role="status"
                  data-testid="mask-submit-reason"
                  className={styles["mask-reason"]}
                >
                  {t(submitBlockedReason)}
                </p>
              )}
            </div>
          </div>
          {canFetchOgp && (
            <div
              className={`${ui["base-component"]} ${ui["toolbar"]} ${ui["toolbar-align"]} ${ui["toolbar-align-left"]} ${ui["toolbar-wrap"]}`}
              data-testid={`thread-segment-${index}-media-actions`}
            >
              <span
                title={
                  segment.videoEntry
                    ? t("video.picker.exclusiveWithVideo")
                    : undefined
                }
                style={{ display: "inline-flex" }}
              >
                <OgpFetchButton
                  ogpFetch={ogpFetch}
                  disabled={disabled || !!segment.videoEntry}
                  className={ui["compact-button"]}
                />
              </span>
            </div>
          )}
          <div
            className={styles["settings-row"]}
            data-testid="composer-settings-row"
          >
            <button
              ref={settingsRef}
              type="button"
              className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-accent"]} ${ui["disclosure-button"]} ${ui["flush-start"]} ${styles["settings-button"]}`}
              aria-label={settingsSummary}
              disabled={disabled}
              aria-haspopup="dialog"
              aria-expanded={settingsOpen}
              onClick={() => setSettingsOpen(true)}
            >
              <img
                src={(restricted ? communityIcon : globeIcon).src}
                width={18}
                height={18}
                alt=""
              />
              <span className={styles["settings-summary"]}>
                {settingsSummary}
              </span>
              <span className={styles["settings-short"]}>{settingsShort}</span>
            </button>
            <div className={styles["settings-language"]}>
              <LanguageSelect
                id={`thread-segment-${index}-language`}
                value={segment.languageCode}
                onChange={languageCode => update({ languageCode })}
                disabled={disabled}
                plain
              />
            </div>
            {/* 狭い場所では、書きかけの間だけ「キャンセル」に入れ替える。行を増やさず、位置も変えない */}
            {isActive && variant === "page" && (
              <span className={cancelShown ? styles["wide-only"] : undefined}>
                {formActions.drafts}
              </span>
            )}
            {cancelShown && (
              <span className={`${styles["narrow-only"]} ${styles["cancel"]}`}>
                {formActions.cancel}
              </span>
            )}
          </div>
          <SettingsDialog
            open={settingsOpen}
            title={t("post.settings.title")}
            onClose={() => setSettingsOpen(false)}
          >
            {sharedPostGate && (
              <p className={styles["settings-label"]}>
                {t("schedule.sharedGate")}
              </p>
            )}
            <PostGateFields
              value={postGate}
              accountDid={accountDid}
              disabled={disabled || sharedPostGate !== null}
              onChange={postGate => update({ postGate })}
            />
            <div className={styles["settings-field"]}>
              <span className={styles["settings-label"]} aria-hidden>
                {t("post.settings.label")}
              </span>
              <SelfLabelsSelect
                id={`thread-segment-${index}-self-label`}
                value={segment.selfLabel}
                onChange={selfLabel => update({ selfLabel })}
                disabled={disabled}
              />
            </div>
          </SettingsDialog>

          {isActive && creatorMode && specialOpen && (
            <SpecialTextPanel
              text={segment.text}
              onChange={text => update({ text })}
              editorRef={editorRef}
              disabled={disabled}
              onClose={() => setSpecialOpen(false)}
            />
          )}
          {isActive && formActions.panel}
          <ImagePicker
            ref={imagePickerRef}
            cardDisabled={linkCardDisabled}
            plainNote={plainNote}
            value={segment.imageEntry}
            onChange={entry => {
              if (entry && segment.ogpResult) {
                update({ imageEntry: entry, ogpResult: null })
                ogpFetch.clearOgpStatus()
                return
              }
              update({ imageEntry: entry })
            }}
            disabled={disabled || !!segment.videoEntry}
            previewContainerRef={imagePreviewContainerRef}
            mask={thumbnailMask}
            onMaskChange={handleMaskChange}
            onMaskPendingChange={image =>
              setMaskPending(prev => ({ ...prev, image }))
            }
          />
          <VideoPicker
            ref={videoPickerRef}
            cardDisabled={linkCardDisabled}
            plainNote={plainNote}
            value={segment.videoEntry}
            upload={uploadVideo}
            onChange={entry => update({ videoEntry: entry })}
            disabled={
              disabled ||
              !!segment.imageEntry ||
              !!segment.ogpResult ||
              scheduled
            }
            previewContainerRef={imagePreviewContainerRef}
            mask={thumbnailMask}
            onMaskChange={handleMaskChange}
            onMaskPendingChange={video =>
              setMaskPending(prev => ({ ...prev, video }))
            }
          />
          {/* スマホの新規投稿では、画面の下に固定する */}
          <div className={styles.footer} data-composer-footer>
            {isActive && formActions.notice}
            {mediaNotice && (
              <p role="status" className={styles["submit-reason"]}>
                {t(mediaNotice)}
              </p>
            )}
            {submitBlockedReason && !isMaskReason && (
              <p
                role="status"
                data-testid="video-submit-reason"
                className={styles["submit-reason"]}
              >
                {t(submitBlockedReason)}
              </p>
            )}
            <div
              ref={toolsRef}
              className={`${styles.tools} ${ui["toolbar"]} ${ui["toolbar-align"]} ${ui["toolbar-align-between"]}`}
            >
              <div className={styles["counter-row"]}>
                <div>
                  {(isActive && formActions.cancel) || (
                    // 1 文字目で「キャンセル」が出ても並びが変わらないよう、場所を空けておく
                    <span
                      aria-hidden
                      className={`${ui["base-button"]} ${ui["text-button"]} ${ui["ghost-button"]} ${ui["flush-start"]} ${styles["cancel-space"]}`}
                    >
                      {t("common.cancel")}
                    </span>
                  )}
                </div>
                <CharacterCounters
                  value={segment.text}
                  counters={textCounters}
                />
              </div>
              {isActive && formActions.quitPanel && (
                <div className={styles["quit-panel"]}>
                  {formActions.quitPanel}
                </div>
              )}
              <div
                className={`${ui["toolbar"]} ${ui["toolbar-align"]} ${ui["toolbar-align-left"]} ${ui["toolbar-wrap"]} ${ui["toolbar-auto-width"]} ${styles["tool-icons"]}`}
              >
                <MediaButton
                  ref={mediaInputRef}
                  count={segment.imageEntry?.originalBlobs.length ?? 0}
                  onSelect={addMedia}
                  videoBlocked={videoBlocked}
                  blocked={
                    segment.videoEntry
                      ? "video.picker.exclusiveWithVideo"
                      : null
                  }
                  disabled={disabled}
                />
                {creatorMode && (
                  <button
                    type="button"
                    className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]} ${styles["special-button"]}`}
                    aria-label={t("post.special.title")}
                    title={t("post.special.title")}
                    aria-expanded={specialOpen}
                    disabled={disabled}
                    onMouseDown={e => e.preventDefault()}
                    onClick={() => setSpecialOpen(open => !open)}
                  >
                    Aa
                  </button>
                )}
                {runAtPicker}
                <button
                  type="button"
                  className={`${ui["base-button"]} ${ui["ghost-button"]} ${ui["nontext-button"]} ${ui["md-button"]}`}
                  aria-label={t("post.segment.addToThread")}
                  title={t("post.segment.addToThread")}
                  disabled={disabled || !canAddSegment}
                  onClick={onAddSegment}
                >
                  <img
                    src={plusIcon.src}
                    width={18}
                    height={18}
                    style={{
                      width: "var(--size-icon-button)",
                      height: "var(--size-icon-button)",
                    }}
                    alt=""
                  />
                </button>
              </div>
              {isActive && formActions.submit}
            </div>
            {isActive && (
              <div className={styles["share-target"]}>
                {formActions.shareTarget(
                  <div
                    className={`${styles["narrow-only"]} ${styles["share-aside"]}`}
                  >
                    <CharacterCounters
                      value={segment.text}
                      counters={textCounters}
                    />
                  </div>,
                )}
              </div>
            )}
          </div>
        </div>

        <div hidden={isActive} className={styles.row}>
          {avatarCol}
          <div
            data-testid="segment-summary"
            className={styles.body}
            role="button"
            tabIndex={0}
            onClick={onActivate}
            onKeyDown={e => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault()
                onActivate()
              }
            }}
          >
            <div className={styles.summary}>
              {segment.imageEntry && (
                <img
                  className={styles["summary-thumbnail"]}
                  data-testid="segment-thumbnail"
                  src={segment.imageEntry.thumbnailPreview}
                  alt=""
                  aria-hidden
                />
              )}
              {segment.videoEntry && (
                <img
                  className={styles["summary-thumbnail"]}
                  data-testid="segment-thumbnail"
                  src={segment.videoEntry.thumbnailPreview}
                  alt=""
                  aria-hidden
                />
              )}
              <span className={styles["summary-main"]}>
                <span
                  className={`${styles["summary-text"]} ${!segment.text ? styles["summary-placeholder"] : ""}`}
                >
                  {segment.text
                    ? summarizeText(segment.text)
                    : t("post.segment.emptyText")}
                </span>
                {cardIndex === index && !linkCardDisabled && (
                  <span className={styles["card-tag"]} data-testid="card-tag">
                    {t("image.card.source")}
                  </span>
                )}
              </span>
              {canRemove && (
                <button
                  type="button"
                  className={`${ui["base-button"]} ${ui["text-button"]} ${ui["compact-button"]} ${ui["ghost-button"]} ${ui["ghost-red"]} ${ui["flush-end"]} ${styles["remove-button"]}`}
                  disabled={disabled}
                  aria-label={t("post.segment.removeAria")}
                  onClick={e => {
                    e.stopPropagation()
                    removeSelf()
                  }}
                >
                  {t("post.segment.remove")}
                </button>
              )}
            </div>
          </div>
        </div>
      </>
    </div>
  )
}

export default Component
