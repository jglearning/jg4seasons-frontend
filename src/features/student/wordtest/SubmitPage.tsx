import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ScanText, TriangleAlert } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { ApiError, isPermanentError } from '../../../api/errors'
import { lessonLevelCode } from '../../../shared/lessonLabel'
import { loadStateOf, useServerErrorLog } from '../../../shared/loadState'
import { Button, ButtonLink } from '../../../shared/ui/Button'
import { Card } from '../../../shared/ui/Card'
import { NumberCircle } from '../../../shared/ui/NumberCircle'
import { StatusPanel } from '../../../shared/ui/StatusPanel'
import { StudentLayout } from '../../../shared/ui/StudentLayout'
import { hubQuery, SECTION_LABEL, wordTestHubPath } from '../../../shared/wordTestHub'
import { LoadView } from './LoadView'
import { MarkView } from './MarkView'
import { resizeImage } from './resizeImage'
import { ResultView } from './ResultView'
import { SelfResultView } from './SelfResultView'
import { ViewAnswersView } from './ViewAnswersView'
import {
  answerKeyQuery,
  isSettled,
  latestQuery,
  newSubmissionId,
  sectionFromPath,
  SendPhotoError,
  sendPhoto,
  submissionQuery,
  type SendStep,
  type WordTestSection,
  type WordTestStatus,
  type WordTestSubmission,
} from './wordTestApi'
import styles from './WordTest.module.css'
import { COPY, POLL_MS, SLOW_MS } from './wordTestCopy'

// 단어시험 영역 화면(#171 → #219 W-3 → #220 W-4·W-5) — 허브에서 고른 영역(주소 `…/word-test/b`) 하나를
// 찍어 올리고, 그 뒤는 서버 status로 가른다(주소는 그대로):
//   confirming(스스로 채점 표시 대기) → 정답 보기·틀린 번호 표시(MarkView, W-4)
//   submitted(정답만 보기, #252) → 정답만(ViewAnswersView)
//   graded + 스스로 채점 → 결과(SelfResultView, W-5) / graded + AI 채점 → AI 결과(ResultView, #173)
//   pending·grading(AI 채점) → 2초마다 조회, failed → 다시 찍기
// 다시 들어오면 그 영역의 최근 제출(latest)로 이어 간다

export function SubmitPage() {
  const params = useParams()
  const code = params.code ?? ''
  const section = sectionFromPath(params.section)
  // 모르는 영역 글자는 허브로(주소를 손으로 고친 경우)
  if (section === null) return <Navigate to={wordTestHubPath(code)} replace />
  return (
    <StudentLayout levelCode={lessonLevelCode(code)}>
      <div className={styles.screen}>
        <SubmitBody key={`${code}:${section}`} code={code} section={section} />
      </div>
    </StudentLayout>
  )
}

/** 머리 줄 제목 — 지금 보이는 단계(찍기 / 정답 표시 / 결과) */
type Stage = 'capture' | 'mark' | 'result'

function stageTitle(stage: Stage, section: WordTestSection) {
  const label = SECTION_LABEL[section]
  if (stage === 'mark') return COPY.markTitle(label)
  if (stage === 'result') return COPY.resultTitle(label)
  return COPY.submitTitle(label)
}

// 머리 줄: 뒤로 + 제목 + 회차 코드(S-06 머리와 같은 모양, 탭 바 없음)
function Head({ code, title }: { code: string; title: string }) {
  const navigate = useNavigate()
  const location = useLocation()
  // 앱 안에서 왔으면 한 칸 뒤로, 주소로 바로 열었으면 홈(진입 자리)으로
  function goBack() {
    if (location.key !== 'default') void navigate(-1)
    else void navigate('/')
  }
  return (
    <header className={styles.header}>
      <button type="button" className={styles.iconButton} aria-label="뒤로" onClick={goBack}>
        <ChevronLeft size={24} strokeWidth={2} aria-hidden />
      </button>
      <div className={styles.headText}>
        <h1 className={styles.title}>{title}</h1>
        <p className={styles.sub}>{code}</p>
      </div>
    </header>
  )
}

type Sent = { id: number; status: WordTestStatus }

function SubmitBody({ code, section }: { code: string; section: WordTestSection }) {
  const queryClient = useQueryClient()
  const latest = useQuery(latestQuery(code, section))
  // 이 화면에서 방금 낸 제출. 있으면 latest보다 먼저
  const [sent, setSent] = useState<Sent | null>(null)
  // 실패 화면 "다시 찍기"·결과 화면 "다시 풀고 올리기"·"사진 다시 찍기" → 찍기 화면
  const [retaking, setRetaking] = useState(false)
  // 결과(W-5) "표시 고치기" → 정답 표시(W-4)
  const [fixing, setFixing] = useState(false)

  const seed = sent === null ? latest.data : undefined
  const id = sent?.id ?? seed?.id ?? null
  // 이미 끝난 최근 제출은 다시 부르지 않는다
  const watching = id !== null && !(seed !== undefined && seed !== null && isSettled(seed.status))
  const poll = useQuery({
    ...submissionQuery(id ?? 0),
    enabled: watching,
    refetchInterval: (query) => {
      const status = query.state.data?.status
      if (status !== undefined && isSettled(status)) return false
      if (isPermanentError(query.state.error)) return false
      return POLL_MS
    },
  })

  // 조회한 제출(채점 중이든 끝났든 서버 값 그대로)은 최근 제출 캐시에도 — 홈 진입 줄과 다시 들어왔을 때
  // 옛 제출 대신 이 제출을 보인다(다시 풀고 올린 뒤 옛 결과가 보이던 문제, #173 리뷰)
  const polled = poll.data
  useEffect(() => {
    if (polled !== undefined) queryClient.setQueryData(latestQuery(code, section).queryKey, polled)
  }, [polled, queryClient, code, section])

  // 일시 오류(5xx·끊김)는 2초 조회가 계속 다시 시도하므로 기록만, 다시 해도 같은 오류(4xx)면 아래에서 안내로
  const pollState = loadStateOf(poll)
  useServerErrorLog(pollState, poll.error)

  /** 허브의 영역 상태가 바뀌었다 — 허브로 돌아가면 다시 받는다 */
  function staleHub() {
    void queryClient.invalidateQueries({ queryKey: hubQuery(code).queryKey, refetchType: 'none' })
  }

  function startRetake() {
    setSent(null)
    setFixing(false)
    setRetaking(true)
  }

  const head = (stage: Stage) => <Head code={code} title={stageTitle(stage, section)} />

  if (retaking || (sent === null && latest.data === null)) {
    return (
      <>
        {head('capture')}
        <CaptureView
          code={code}
          section={section}
          onSent={(result) => {
            // 조회 응답이 오기 전에 떠나도 옛 결과를 새것으로 믿지 않게 — 다음에 쓸 때 다시 받는다
            void queryClient.invalidateQueries({
              queryKey: latestQuery(code, section).queryKey,
              refetchType: 'none',
            })
            staleHub()
            setSent(result)
            setFixing(false)
            setRetaking(false)
          }}
        />
      </>
    )
  }
  if (sent === null && latest.data === undefined) {
    return (
      <>
        {head('capture')}
        <LoadView query={latest} />
      </>
    )
  }
  // 제출 조회가 다시 해도 같은 오류(지워진 제출 404 등)면 "채점 중"에 갇히지 않게 서버 문구 + 홈으로
  if (poll.data === undefined && poll.isError && isPermanentError(poll.error)) {
    return (
      <>
        {head('capture')}
        <LoadView query={poll} />
      </>
    )
  }

  const submission = poll.data ?? (sent === null ? latest.data : undefined) ?? undefined
  const status = submission?.status ?? sent?.status ?? 'pending'

  // 정답 표시(W-4): 스스로 채점 제출이 표시 대기이거나, 결과에서 "표시 고치기"
  if (id !== null && (status === 'confirming' || (fixing && status === 'graded'))) {
    const initialWrong = fixing
      ? (submission?.items ?? []).filter((item) => item.result === 'wrong').map((item) => item.no)
      : []
    return (
      <>
        {head('mark')}
        <MarkView
          key={`${id}:${fixing}`}
          section={section}
          submissionId={id}
          initialWrong={initialWrong}
          onSaved={(saved) => {
            // 저장 뒤 서버가 돌려준 제출(graded, 표시 items)로 바꾼다 — 결과(W-5)는 이 값으로
            queryClient.setQueryData(submissionQuery(saved.id).queryKey, saved)
            queryClient.setQueryData(latestQuery(code, section).queryKey, saved)
            staleHub()
            setFixing(false)
          }}
        />
      </>
    )
  }

  // 정답만 보기(#252): submitted는 view 제출에서만 온다(학생 응답에 gradingMode가 없어 status로 가른다)
  if (id !== null && status === 'submitted') {
    return (
      <>
        {head('mark')}
        <ViewAnswersView code={code} section={section} submissionId={id} onRetake={startRetake} />
      </>
    )
  }

  if (status === 'graded' && submission !== undefined && submission.score !== null) {
    return (
      <>
        {head('result')}
        <GradedView
          submission={{ ...submission, score: submission.score }}
          code={code}
          onFix={() => setFixing(true)}
          onRetake={startRetake}
        />
      </>
    )
  }

  return (
    <>
      {head('capture')}
      <StatusView status={status} onRetake={startRetake} />
    </>
  )
}

/**
 * 채점 끝난 제출 — 스스로 채점이면 W-5, AI 채점이면 #173 결과. 학생 제출 응답에는 채점 방식이 없어
 * 허브의 그 영역 gradingMode로 가른다. 허브가 아직 없거나 못 받으면 정답 조회를 해 보고,
 * 409 NOT_SELF_GRADING(스스로 채점 제출이 아님)이면 AI 결과로
 */
function GradedView({
  submission,
  code,
  onFix,
  onRetake,
}: {
  submission: WordTestSubmission & { score: number }
  code: string
  onFix: () => void
  onRetake: () => void
}) {
  const hub = useQuery(hubQuery(code))
  const mode = hub.data?.sections.find((s) => s.section === submission.section)?.gradingMode
  const answerKey = useQuery({ ...answerKeyQuery(submission.id), enabled: mode !== 'ai' })
  const notSelf = answerKey.error instanceof ApiError && answerKey.error.code === 'NOT_SELF_GRADING'

  if (mode === 'ai' || notSelf) {
    return <ResultView submission={submission} code={code} onRetry={onRetake} />
  }
  if (answerKey.data === undefined) return <LoadView query={answerKey} />
  return (
    <SelfResultView
      submission={submission}
      items={answerKey.data.items}
      code={code}
      onFix={onFix}
      onRetake={onRetake}
    />
  )
}

const KNOWN_STATUS = [
  'pending',
  'grading',
  'confirming',
  'graded',
  'rejected',
  'failed',
  'submitted',
] as const satisfies readonly WordTestStatus[]

/**
 * 결과·정답 표시가 아닌 status — 채점 중, 실패, 그리고 조회를 멈춘 대기.
 * rejected(2단계)와 점수 없는 graded(계약 밖)는 확인 대기 화면, 모르는 값은 방식을 짐작하지 않는
 * 중립 화면(옛 앱이 새로 생긴 값을 받은 경우, #252) — 둘 다 홈으로 나갈 길이 있다
 */
function StatusView({ status, onRetake }: { status: WordTestStatus; onRetake: () => void }) {
  // 계약에 없는 status는 화면은 대기로 받고 원인을 알 수 있게 기록만(status 글자는 개인정보가 아니다)
  useEffect(() => {
    if (!(KNOWN_STATUS as readonly string[]).includes(status))
      console.warn('[wordtest] unknown status', status)
  }, [status])

  switch (status) {
    case 'pending':
    case 'grading':
      return <WaitingView />
    case 'failed':
      return <FailedView onRetake={onRetake} />
    case 'rejected': // 2단계: 다시 찍기 안내 화면
    case 'confirming': // 위에서 정답 표시로 간다 — 제출 id가 없을 때만 여기
    case 'graded':
      return <HeldView title={COPY.held} detail={COPY.heldDetail} />
    case 'submitted': // 위에서 정답만 보기로 간다 — 제출 id가 없을 때만 여기
    default:
      return <HeldView title={COPY.unknown} detail={COPY.unknownDetail} />
  }
}

/**
 * 조회를 멈춘 대기 — 지금은 오지 않는 상태의 안전장치. 다시 들어오면 최근 제출을 받아 이어 간다
 * (최근 제출 캐시는 30초 staleTime — 그 안이면 캐시 그대로)
 */
function HeldView({ title, detail }: { title: string; detail: string }) {
  return (
    <>
      <div className={styles.center}>
        <StatusPanel icon={ScanText} tone="muted" role="status" title={title} detail={detail} />
      </div>
      <div className={styles.actions}>
        <ButtonLink to="/" variant="secondary" block>
          {COPY.home}
        </ButtonLink>
      </div>
    </>
  )
}

function CaptureView({
  code,
  section,
  onSent,
}: {
  code: string
  section: WordTestSection
  onSent: (result: Sent) => void
}) {
  const input = useRef<HTMLInputElement>(null)
  // 줄인 사진과 그 미리보기 주소, 제출 멱등 키(같은 사진으로 다시 시도하면 같은 값)
  const [photo, setPhoto] = useState<{ blob: Blob; url: string; clientId: string } | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: sendPhoto,
    onSuccess: (result) => onSent(result),
    onError: (err) => {
      setError(sendErrorText(err))
      logSendError(err)
    },
  })

  // 미리보기 주소는 사진이 바뀌거나 화면을 떠날 때 풀어 준다
  useEffect(() => {
    if (photo === null) return
    return () => URL.revokeObjectURL(photo.url)
  }, [photo])

  const busy = preparing || send.isPending

  // 잠금은 disabled 대신 aria-disabled + 누름 무시 — disabled는 누른 버튼에서 포커스를 빼 버린다(S-06 WordsLoadState와 같음)
  function openCamera() {
    if (busy) return
    input.current?.click()
  }

  async function onPick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    // 같은 파일을 다시 골라도 change가 오게 비운다
    event.target.value = ''
    if (file === undefined) return
    setError(null)
    setPreparing(true)
    try {
      const blob = await resizeImage(file)
      setPhoto({ blob, url: URL.createObjectURL(blob), clientId: newSubmissionId() })
    } catch (err) {
      // 실기기에서 원인(HEIC 해독 실패·캔버스 한도 등)을 가르려고 이름과 메시지만 남긴다 —
      // resizeImage의 메시지는 코드에 고정된 글이라 사진·개인 정보가 없다
      console.error('[wordtest] photo prepare failed', {
        name: err instanceof Error ? err.name : typeof err,
        message: err instanceof Error ? err.message : undefined,
      })
      setError(COPY.badImage)
    } finally {
      setPreparing(false)
    }
  }

  function submit() {
    if (photo === null || busy) return
    setError(null)
    send.mutate({
      lessonCode: code,
      section,
      photo: photo.blob,
      clientSubmissionId: photo.clientId,
    })
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        className={styles.fileInput}
        tabIndex={-1}
        aria-hidden
        onChange={(event) => void onPick(event)}
        data-testid="photo-input"
      />
      <div className={styles.content}>
        {photo === null ? (
          <Card className={styles.guide} aria-label="찍는 방법">
            <ol className={styles.guideList}>
              {COPY.guide(section).map((line, i) => (
                <li key={line} className={styles.guideItem}>
                  <NumberCircle state="open" size={28} fontSize={14}>
                    {i + 1}
                  </NumberCircle>
                  {line}
                </li>
              ))}
            </ol>
          </Card>
        ) : (
          <img src={photo.url} alt="찍은 답안지" className={styles.preview} />
        )}
      </div>
      {/* 오류 줄 자리는 늘 둔다 — 글이 생길 때 읽어 주고, 버튼이 밀리지 않게 */}
      <p className={styles.error} role="alert">
        {error}
      </p>
      {/* 사진 용도 안내(W-3 S3) — 고르기 전·뒤 같은 자리 */}
      <p className={styles.photoUse}>{COPY.photoUse}</p>
      <div className={styles.actions}>
        {photo === null ? (
          <Button block onClick={openCamera} aria-disabled={busy || undefined}>
            {COPY.take}
          </Button>
        ) : (
          // 주 버튼 위, 다시 찍기 아래로 쌓는다(W-3 S4 — "올리고 정답 보기"가 반쪽 폭에서 두 줄이 됨)
          <>
            <Button block onClick={submit} aria-disabled={busy || undefined}>
              {COPY.send}
            </Button>
            <Button
              variant="secondary"
              block
              onClick={openCamera}
              aria-disabled={busy || undefined}
            >
              {COPY.retake}
            </Button>
          </>
        )}
      </div>
    </>
  )
}

/** sendPhoto가 붙인 실패 단계와 원래 오류 */
function unwrapSendError(error: unknown): { step?: SendStep; cause: unknown } {
  return error instanceof SendPhotoError
    ? { step: error.step, cause: error.cause }
    : { cause: error }
}

function sendErrorText(error: unknown): string {
  const { step, cause } = unwrapSendError(error)
  if (cause instanceof ApiError) {
    if (cause.code === 'INVALID_IMAGE') return COPY.badImage
    // 발급 한도(하루 50회)와 제출 한도(하루 3회)는 code가 같다(BE #137)
    if (cause.code === 'DAILY_LIMIT') return step === 'upload' ? COPY.uploadLimit : COPY.dailyLimit
  }
  return COPY.sendFailed
}

/** 서버 로그와 맞춰 볼 수 있게 단계·상태·code·requestId만(메시지·사진 정보는 남기지 않는다) */
function logSendError(error: unknown) {
  const { step, cause } = unwrapSendError(error)
  if (cause instanceof ApiError) {
    if (cause.code === 'INVALID_IMAGE' || cause.code === 'DAILY_LIMIT') return
    console.error('[wordtest] send failed', {
      step,
      status: cause.status,
      code: cause.code,
      requestId: cause.requestId,
    })
  } else {
    console.error('[wordtest] send failed', {
      step,
      name: cause instanceof Error ? cause.name : typeof cause,
    })
  }
}

function WaitingView() {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS)
    return () => clearTimeout(timer)
  }, [])
  return (
    <div className={`${styles.center} ${styles.waiting}`}>
      <StatusPanel
        icon={ScanText}
        tone="muted"
        role="status"
        title={COPY.grading}
        detail={slow ? COPY.gradingSlow : COPY.gradingDetail}
      />
    </div>
  )
}

function FailedView({ onRetake }: { onRetake: () => void }) {
  return (
    <>
      <div className={styles.center}>
        <StatusPanel
          icon={TriangleAlert}
          tone="bad"
          role="alert"
          title={COPY.failed}
          detail={COPY.failedDetail}
        />
      </div>
      <div className={styles.actions}>
        <Button variant="secondary" block onClick={onRetake}>
          {COPY.retake}
        </Button>
      </div>
    </>
  )
}
