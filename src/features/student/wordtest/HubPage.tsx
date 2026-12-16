import { useQuery } from '@tanstack/react-query'
import { Check, ChevronLeft } from 'lucide-react'
import { useLocation, useNavigate, useParams } from 'react-router'
import { lessonLevelCode } from '../../../shared/lessonLabel'
import { ButtonLink } from '../../../shared/ui/Button'
import { NumberCircle, type NumberCircleState } from '../../../shared/ui/NumberCircle'
import { StudentLayout } from '../../../shared/ui/StudentLayout'
import {
  hubProgress,
  hubQuery,
  openSections,
  SECTION_LABEL,
  type WordTestHubSection,
  type WordTestHubState,
} from '../../../shared/wordTestHub'
import { LoadState } from '../LoadState'
import { sectionPath, testLessonsQuery } from './wordTestApi'
import styles from './WordTest.module.css'
import { COPY } from './wordTestCopy'

// W-2 단어시험 회차 허브(#219, 12/11 확정 그림) — 회차의 영역 A~D 한 줄씩, 상태와 버튼 하나.
// 상태·점수는 서버 허브(BE #128) 값 그대로. 문항 없는 영역(unavailable)은 줄째 숨긴다.
// 주 버튼은 하나: 표시 대기(awaiting_mark) 줄, 없으면 맨 앞 아직 안 낸(not_started) 줄. 나머지는 보조 버튼.
// 표시 대기 줄은 진한 테두리 + 고리 동그라미로 "지금 할 일"을 보인다(색만이 아니라 테두리 두께·고리·버튼 모양)

export function HubPage() {
  const code = useParams().code ?? ''
  const hub = useQuery(hubQuery(code))
  // 회차 이름은 회차 목록(BE #128)에서 — 허브 응답에는 이름이 없다. 못 받으면 이름 없이 그린다
  const lessons = useQuery(testLessonsQuery)
  const title = lessons.data?.items.find((l) => l.lessonCode === code)?.title

  return (
    <StudentLayout levelCode={lessonLevelCode(code)}>
      <div className={styles.hub}>
        <HubHead code={code} title={title} />
        {hub.data === undefined ? (
          <LoadState query={hub} homeLink />
        ) : (
          <HubBody code={code} sections={hub.data.sections} />
        )}
      </div>
    </StudentLayout>
  )
}

// 머리 줄 56: 뒤로 + "Reading Day 5 단어시험" + 회차 코드
function HubHead({ code, title }: { code: string; title: string | undefined }) {
  const navigate = useNavigate()
  const location = useLocation()
  // 앱 안에서 왔으면 들어온 곳으로, 주소로 바로 열었으면 홈으로
  function goBack() {
    if (location.key !== 'default') void navigate(-1)
    else void navigate('/')
  }
  return (
    <header className={styles.hubHead}>
      <button type="button" className={styles.iconButton} aria-label="뒤로" onClick={goBack}>
        <ChevronLeft size={24} strokeWidth={2} aria-hidden />
      </button>
      <div className={styles.headText}>
        <h1 className={styles.hubTitle}>
          {title === undefined ? COPY.hubTitle : `${title} ${COPY.hubTitle}`}
        </h1>
        <p className={styles.hubCode}>{code}</p>
      </div>
    </header>
  )
}

function HubBody({ code, sections }: { code: string; sections: WordTestHubSection[] }) {
  const open = openSections({ sections })
  if (open.length === 0) {
    return (
      <section className={styles.listEmpty} aria-label={COPY.hubEmpty}>
        <p className={styles.listEmptyTitle}>{COPY.hubEmpty}</p>
      </section>
    )
  }
  const { total, done } = hubProgress({ sections })
  const lead =
    open.find((s) => s.state === 'awaiting_mark') ?? open.find((s) => s.state === 'not_started')
  return (
    <div className={styles.hubBody}>
      {done === total && (
        <p className={styles.hubAllDone}>
          <Check size={20} strokeWidth={2.5} aria-hidden className={styles.correctIcon} />
          {COPY.hubAllDone}
        </p>
      )}
      <p className={styles.hubProgress}>{COPY.hubProgress(total, done)}</p>
      <ul className={styles.hubList}>
        {open.map((s) => (
          <li key={s.section}>
            <SectionRow code={code} section={s} lead={s === lead} />
          </li>
        ))}
      </ul>
    </div>
  )
}

// 계약 밖 state(옛 앱이 새로 생긴 값을 받은 경우, #252)는 표에 없다 — 원은 open, 글은 hubUnknown, 버튼 없음
const CIRCLE: Record<WordTestHubState, NumberCircleState> = {
  not_started: 'open',
  awaiting_mark: 'current',
  done: 'done',
  grading: 'open',
  retake: 'open',
  // 정답만 보기 제출(#252)은 채점 없이 끝 — 완료와 같은 원
  submitted: 'done',
  unavailable: 'lockedSoft',
}

function SectionRow({
  code,
  section: s,
  lead,
}: {
  code: string
  section: WordTestHubSection
  /** 이 화면의 주 버튼 줄 */
  lead: boolean
}) {
  const label = SECTION_LABEL[s.section]
  const action = actionOf(s.state)
  const headingId = `hub-${s.section}`
  return (
    <section
      className={styles.hubRow}
      data-state={s.state}
      data-lead={lead || undefined}
      aria-labelledby={headingId}
    >
      <div className={styles.hubRowHead}>
        <NumberCircle state={circleOf(s.state)} size={44} fontSize={18}>
          {s.section}
        </NumberCircle>
        <div className={styles.hubRowText}>
          <h2 id={headingId} className={styles.hubRowName}>
            {label}
          </h2>
          <p className={styles.hubRowState}>{stateText(s.state)}</p>
        </div>
        {s.state === 'done' && s.score !== null && s.total !== null && (
          <p className={styles.hubScore}>
            <span className={styles.srOnly}>점수 </span>
            {s.score} / {s.total}
          </p>
        )}
      </div>
      {action !== null && (
        <ButtonLink
          to={sectionPath(code, s.section)}
          variant={lead ? 'primary' : 'secondary'}
          block
          className={lead ? undefined : styles.hubAction}
          aria-label={`${label} ${action}`}
        >
          {action}
        </ButtonLink>
      )}
    </section>
  )
}

function actionOf(state: WordTestHubState): string | null {
  switch (state) {
    case 'not_started':
      return COPY.hubTake
    case 'awaiting_mark':
      return COPY.hubMark
    case 'done':
      return COPY.openResult
    case 'retake':
      return COPY.retake
    case 'submitted':
      return COPY.hubView
    case 'grading':
    case 'unavailable':
    default:
      return null
  }
}

function circleOf(state: WordTestHubState): NumberCircleState {
  return (CIRCLE as Partial<Record<string, NumberCircleState>>)[state] ?? 'open'
}

function stateText(state: WordTestHubState): string {
  return (COPY.hubState as Partial<Record<string, string>>)[state] ?? COPY.hubUnknown
}
