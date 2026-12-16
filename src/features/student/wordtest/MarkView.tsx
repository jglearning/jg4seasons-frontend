import { useMutation, useQuery } from '@tanstack/react-query'
import { Check, CircleAlert, Maximize2, X } from 'lucide-react'
import { useState } from 'react'
import { useBlocker } from 'react-router'
import { ApiError } from '../../../api/errors'
import { Button } from '../../../shared/ui/Button'
import { ConfirmSheet } from '../../../shared/ui/ConfirmSheet'
import { NumberCircle } from '../../../shared/ui/NumberCircle'
import { PhotoViewer } from '../../../shared/ui/PhotoViewer'
import { LoadView } from './LoadView'
import {
  answerKeyQuery,
  saveSelfMarks,
  type AnswerItem,
  type WordTestSection,
  type WordTestSubmission,
} from './wordTestApi'
import styles from './WordTest.module.css'
import { COPY } from './wordTestCopy'

// 정답 보기·틀린 번호 표시(#220, 와이어프레임 W-4 ①~⑦) — 스스로 채점(BE #124) 제출의 정답을 보고
// 학생이 틀린 번호만 누른다. 처음엔 모두 맞음, 줄 전체가 버튼(aria-pressed)이고 다시 누르면 풀린다.
// 표시는 이 화면 상태에만 둔다(기기에 저장하지 않음 — 학습 기록 storage 금지). 그래서 틀림이 하나라도 있을 때
// 떠나려 하면(화면 뒤로·브라우저·안드로이드 뒤로) 확인 시트. 점수는 저장 응답 뒤 서버 값만 보인다(W-5)

type Props = {
  section: WordTestSection
  submissionId: number
  /** 표시 고치기(W-5 → W-4)면 서버가 저장한 틀린 번호, 처음이면 빈 목록 */
  initialWrong: readonly number[]
  onSaved: (submission: WordTestSubmission) => void
}

/**
 * 사진 보기 주소는 5분 서명(BE #132) — 화면에 머무는 동안 만료 전에 새 주소를 받는다(#225).
 * 정답만 보기 화면(ViewAnswersView, #252)도 같은 간격
 */
export const PHOTO_URL_REFRESH_MS = 4 * 60_000

export function MarkView(props: Props) {
  const answerKey = useQuery({
    ...answerKeyQuery(props.submissionId),
    refetchInterval: (query) => (query.state.data?.imageUrl ? PHOTO_URL_REFRESH_MS : false),
  })
  if (answerKey.data === undefined) return <LoadView query={answerKey} />
  // 다시 받아도 표시(wrong)는 Marking의 useState 초깃값이라 그대로다
  return (
    <Marking
      {...props}
      items={answerKey.data.items}
      imageUrl={answerKey.data.imageUrl}
      reloadImage={async () => (await answerKey.refetch()).data?.imageUrl ?? null}
    />
  )
}

function Marking({
  section,
  submissionId,
  initialWrong,
  onSaved,
  items,
  imageUrl,
  reloadImage,
}: Props & {
  items: AnswerItem[]
  imageUrl: string | null
  reloadImage: () => Promise<string | null>
}) {
  const [wrong, setWrong] = useState<ReadonlySet<number>>(() => new Set(initialWrong))
  const [confirmAll, setConfirmAll] = useState(false)
  const [failed, setFailed] = useState(false)
  const save = useMutation({
    mutationFn: (wrongNos: number[]) => saveSelfMarks(submissionId, wrongNos),
    onSuccess: (submission) => onSaved(submission),
    onError: (error) => {
      setFailed(true)
      // 서버 로그와 맞춰 볼 수 있게 상태·code·requestId만(표시한 번호는 남기지 않는다)
      console.error('[wordtest] self-marks failed', {
        status: error instanceof ApiError ? error.status : undefined,
        code: error instanceof ApiError ? error.code : undefined,
        requestId: error instanceof ApiError ? error.requestId : undefined,
      })
    },
  })

  // 틀림 표시가 있으면 이 화면을 떠나는 이동(같은 주소 안 갈래는 제외)을 붙잡는다 — 저장하는 동안·저장 뒤는 놓는다
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      wrong.size > 0 &&
      !save.isPending &&
      !save.isSuccess &&
      currentLocation.pathname !== nextLocation.pathname,
  )

  function toggle(no: number) {
    if (save.isPending) return
    setFailed(false)
    setWrong((current) => {
      const next = new Set(current)
      if (next.has(no)) next.delete(no)
      else next.add(no)
      return next
    })
  }

  function submit(confirmed = false) {
    if (save.isPending) return
    if (wrong.size === 0 && !confirmed) {
      setConfirmAll(true)
      return
    }
    setConfirmAll(false)
    setFailed(false)
    save.mutate([...wrong].sort((a, b) => a - b))
  }

  return (
    <>
      <p className={styles.markGuide}>{COPY.markGuide}</p>
      {section === 'A' && <p className={styles.markNote}>{COPY.markSameMeaning}</p>}
      {imageUrl !== null && <MyPhoto src={imageUrl} reload={reloadImage} />}
      <ul className={styles.markList}>
        {items.map((item) => {
          const isWrong = wrong.has(item.no)
          return (
            <li key={item.no}>
              <button
                type="button"
                className={styles.markRow}
                data-wrong={isWrong || undefined}
                aria-pressed={isWrong}
                aria-label={`${item.no}번 ${item.answer}, ${isWrong ? COPY.markWrong : COPY.markRight}`}
                onClick={() => toggle(item.no)}
              >
                <NumberCircle state={isWrong ? 'overdue' : 'open'} size={36} fontSize={15}>
                  {item.no}
                </NumberCircle>
                <AnswerLines section={section} item={item} />
                <span className={styles.markState} aria-hidden>
                  {isWrong && <X size={18} strokeWidth={2.6} className={styles.markX} />}
                  {isWrong ? COPY.markWrong : COPY.markRight}
                </span>
              </button>
            </li>
          )
        })}
      </ul>

      {/* 아래 고정 — 오류 줄 + 저장. 실패해도 표시는 그대로, 다시 누를 수 있다(W-4 ⑤) */}
      <div className={styles.markBar}>
        <p className={styles.saveError} role="alert">
          {failed && (
            <>
              <CircleAlert
                size={18}
                strokeWidth={2.4}
                className={styles.saveErrorIcon}
                aria-hidden
              />
              {COPY.saveFailed}
            </>
          )}
        </p>
        <Button block onClick={() => submit()} aria-disabled={save.isPending || undefined}>
          {save.isPending ? COPY.saving : COPY.save(wrong.size)}
        </Button>
      </div>

      <ConfirmSheet
        open={confirmAll}
        title={COPY.confirmAllTitle}
        detail={COPY.confirmAllDetail}
        primary={{ label: COPY.confirmAllSave, onClick: () => submit(true) }}
        secondary={{ label: COPY.confirmAllBack, onClick: () => setConfirmAll(false) }}
        onDismiss={() => setConfirmAll(false)}
      />
      <ConfirmSheet
        open={blocker.state === 'blocked'}
        title={COPY.leaveTitle}
        detail={COPY.leaveDetail}
        primary={{ label: COPY.leaveStay, onClick: () => blocker.reset?.() }}
        secondary={{ label: COPY.leaveGo, onClick: () => blocker.proceed?.() }}
        onDismiss={() => blocker.reset?.()}
      />
    </>
  )
}

/**
 * 내가 올린 사진(W-4 M2) — 가로 가득·높이 200 잘림 + 크게 보기.
 * 못 불러오면 정답 조회를 한 번 다시 받아 새 주소로 바꾸고(만료), 그래도 안 되면 보관 기간 안내(지운 사진, #225)
 */
export function MyPhoto({ src, reload }: { src: string; reload: () => Promise<string | null> }) {
  const [open, setOpen] = useState(false)
  const [retried, setRetried] = useState(false)
  const [expired, setExpired] = useState(false)

  async function handleError() {
    if (retried) {
      setExpired(true)
      return
    }
    setRetried(true)
    const next = await reload()
    // 새 주소가 없거나 같은 주소면 img가 다시 불러오지 않으니 여기서 끝낸다
    if (next === null || next === src) setExpired(true)
  }

  if (expired) return <p className={styles.markNote}>{COPY.photoExpired}</p>
  return (
    <>
      <button
        type="button"
        className={styles.myPhoto}
        aria-label={`${COPY.myPhoto} ${COPY.zoom}`}
        onClick={() => setOpen(true)}
      >
        <img src={src} alt="" className={styles.myPhotoImg} onError={() => void handleError()} />
        <span className={styles.zoomChip} aria-hidden>
          <Maximize2 size={16} strokeWidth={2.4} />
          {COPY.zoom}
        </span>
      </button>
      <PhotoViewer
        open={open}
        src={src}
        alt={COPY.myPhoto}
        hint={COPY.zoomHint}
        onClose={() => setOpen(false)}
      />
    </>
  )
}

/**
 * 정답과 회색 보조 글(W-4 M3) — B는 문제(우리말 뜻), D는 힌트, A·C는 정답만.
 * A는 정답에 없는 다른 정답이 있으면 아래에 "다른 정답 …". 결과(W-5)의 틀린 번호 줄도 같은 모양
 */
export function AnswerLines({ section, item }: { section: WordTestSection; item: AnswerItem }) {
  const sub = section === 'B' ? item.prompt : section === 'D' ? item.hint : null
  const english = section !== 'A'
  const extra = section === 'A' ? extraAccepted(item) : []
  return (
    <span className={styles.answerLines}>
      <span className={styles.answerText} lang={english ? 'en' : undefined}>
        {item.answer}
      </span>
      {sub !== null && sub !== '' && <span className={styles.answerSub}>{sub}</span>}
      {extra.length > 0 && <span className={styles.answerSub}>{COPY.markAccepted(extra)}</span>}
    </span>
  )
}

/**
 * 정답 글에 이미 보이는 말을 뺀 다른 정답(#225). 실제 A 문항의 accepted는 정답을 쉼표로 나눈 조각이라
 * ("권위, 당국" → 권위·당국) 그대로 보이면 같은 말이 되풀이된다
 */
function extraAccepted(item: Pick<AnswerItem, 'answer' | 'accepted'>): string[] {
  const shown = new Set(item.answer.split(',').map((part) => part.trim()))
  return item.accepted.filter((text) => !shown.has(text.trim()))
}

/** 모두 맞음 표시(W-5 R7) — 결과 화면에서 */
export function AllCorrectLine() {
  return (
    <p className={styles.allCorrectLine}>
      <Check size={20} strokeWidth={2.6} className={styles.correctIcon} aria-hidden />
      {COPY.allCorrect}
    </p>
  )
}
