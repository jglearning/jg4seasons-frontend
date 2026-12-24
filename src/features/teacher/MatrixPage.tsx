import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, TriangleAlert } from 'lucide-react'
import { useEffect, useState, type CSSProperties } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { ApiError } from '../../api/errors'
import { errorMessage } from '../../shared/errorMessage'
import { SECTION_LABEL, SECTIONS } from '../../shared/wordTestHub'
import { levelProps } from '../../shared/level'
import { setPreviewSession } from '../../shared/previewSession'
import { useSubmit } from '../../shared/useSubmit'
import { Button, ButtonLink } from '../../shared/ui/Button'
import { LevelChip } from '../../shared/ui/LevelChip'
import { ModeTabs } from '../../shared/ui/ModeTabs'
import { StatusPill } from '../../shared/ui/StatusPill'
import { Table, type Column } from '../../shared/ui/Table'
import { shortDate } from '../../shared/dates'
import { cellLook, GROUP_SIZE, matrixGroups } from './format'
import { SessionHeader } from './SessionHeader'
import {
  enterPreview,
  matrixQuery,
  sessionsQuery,
  teacherClassesQuery,
  type Matrix,
  type MatrixStudent,
  type SeqRange,
} from './teacherApi'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import styles from './Teacher.module.css'
import { classWordTestMatrixQuery, type TeacherWordTestSection } from './wordTestApi'
import { WordTestLegend, WordTestMatrixTable } from './WordTestMatrix'

// T-03 반 청취 현황(03 §4.2). 학생 × 회차 표, 8회차 묶음(겨울 1·2·3)씩.
// 칸 상태(완료·진행·미시작·밀림·수업 전)는 서버 값을 모양으로만 바꾼다(format.ts cellLook).
// 머리글 요약(반 이름·레벨·계절·지금 회차 수)은 반 목록(4.1) 응답을 쓴다 — 4.2의 class에는 계절·인원 수가 없다.
// 묶음 = 진도표 seq 8개. 묶음 수와 탭의 이름·회차 범위는 진도표(4.5)로 정한다(format.ts matrixGroups)
function groupRange(group: number): SeqRange {
  return { fromSeq: (group - 1) * GROUP_SIZE + 1, toSeq: group * GROUP_SIZE }
}

type View = 'listening' | 'wordTest'

const VIEW_OPTIONS: { id: View; label: string }[] = [
  { id: 'listening', label: '듣기' },
  { id: 'wordTest', label: '단어 채점' },
]

/** 처음 영역은 B(철자 쓰기 — 1단계부터 있던 영역, 12/12 동섭) */
const DEFAULT_SECTION: TeacherWordTestSection = 'B'

/** 주소 쿼리(?view=wordTest&section=B&group=1) — 제출 상세에서 돌아왔을 때 같은 탭·영역·묶음(#229). 이상한 값은 기본값 */
function readParams(params: URLSearchParams) {
  const group = Number(params.get('group'))
  const section = params.get('section')
  return {
    view: (params.get('view') === 'wordTest' ? 'wordTest' : 'listening') as View,
    section: (SECTIONS as readonly string[]).includes(section ?? '')
      ? (section as TeacherWordTestSection)
      : DEFAULT_SECTION,
    // 없으면 범위 없이 요청(서버가 지금 회차가 든 묶음을 고른다)
    group: Number.isInteger(group) && group > 0 ? group : undefined,
  }
}

const is404 = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status === 404

export function MatrixPage() {
  const classId = Number(useParams().id)
  const [searchParams, setSearchParams] = useSearchParams()
  const { view: askedView, section, group } = readParams(searchParams)
  // 학생 화면 미리보기 확인 칸(TCH-10) — 누르기 전에 교사 로그인이 끝난다는 것을 먼저 보인다
  const [preview, setPreview] = useState<PreviewMode | undefined>(undefined)
  const classes = useQuery(teacherClassesQuery)
  const range = group === undefined ? undefined : groupRange(group)
  // 단어시험 표는 듣기 보기에서도 미리 받는다 — 학원이 단어시험을 쓰는지(404 FEATURE_DISABLED면 전환을 숨김)를
  // 이 응답으로만 안다(#227 학생 탭과 같은 기준). 받아 두면 전환이 바로 그려진다
  const wordTest = useQuery(classWordTestMatrixQuery(classId, section, range))
  // 404(꺼짐·허용 반 아님·API 없음)면 전환 없이 듣기만. 응답 전에도 전환을 숨겨 보였다 사라지지 않게
  const wordTestOff = is404(wordTest.error)
  const showViews = wordTest.isSuccess || (wordTest.isError && !wordTestOff)
  const view: View = askedView === 'wordTest' && !wordTestOff ? 'wordTest' : 'listening'
  const matrix = useQuery({
    ...matrixQuery(classId, range),
    enabled: view === 'listening',
  })
  const sessions = useQuery(sessionsQuery(classId))
  const klass = classes.data?.items.find((c) => c.id === classId)
  // 진도표가 오기 전에는 탭을 그리지 않는다 — 기본 3개를 먼저 보였다가 줄어들지 않게. 못 받았으면 기본 3개
  const groups = sessions.isPending ? [] : matrixGroups(sessions.data?.items)

  const setParam = (key: 'view' | 'section' | 'group', value: string | undefined) =>
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev)
        if (value === undefined) next.delete(key)
        else next.set(key, value)
        return next
      },
      // 탭은 방문 기록을 쌓지 않는다 — 뒤로가기는 반 목록으로
      { replace: true },
    )

  // 단어시험을 쓰지 않는 학원인데 주소에 view=wordTest가 남아 있으면 듣기로(주소에서도 지움)
  useEffect(() => {
    if (askedView === 'wordTest' && wordTestOff) setParam('view', undefined)
    // setParam은 매번 새 함수 — 조건 값만 본다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askedView, wordTestOff])

  // 기능 꺼짐이 아닌 404(API 없음 등)로 숨겼으면 원인을 볼 수 있게 code·requestId만 기록(이름 없음)
  const hiddenBy = is404(wordTest.error) ? wordTest.error : undefined
  useEffect(() => {
    if (hiddenBy !== undefined && hiddenBy.code !== 'FEATURE_DISABLED') {
      console.warn('[wordtest] teacher matrix 404 — hidden', {
        code: hiddenBy.code,
        requestId: hiddenBy.requestId,
      })
    }
  }, [hiddenBy])

  // 지금 보이는 묶음 = 응답의 첫 회차가 든 묶음(서버 기본 범위를 그대로 표시)
  const shown = view === 'wordTest' ? wordTest.data : matrix.data
  const firstSeq = shown?.sessions[0]?.seq
  const shownGroup =
    group ?? (firstSeq === undefined ? undefined : Math.ceil(firstSeq / GROUP_SIZE))
  const title = view === 'wordTest' ? '단어 채점 현황' : '청취 현황'
  const summary = view === 'wordTest' ? wordTest.data?.summary : undefined

  // 담당이 아니거나 없는 반이면 목록에 없다 → 머리글은 비우고, 매트릭스 응답(403·404) 문구를 보인다
  return (
    <div {...levelProps(klass?.level.colorHex)}>
      <Link to="/teacher" className={styles.back}>
        ← 반 목록
      </Link>
      <div className={styles.head}>
        <div>
          <div className={styles.titleRow}>
            <h1 className={styles.title}>{klass ? `${klass.name} ${title}` : title}</h1>
            {klass && (
              <LevelChip>
                {klass.level.nameKo} · {klass.book.season}
              </LevelChip>
            )}
          </div>
          {klass && <p className={styles.sub}>학생 {klass.studentCount}명</p>}
        </div>
        <div className={styles.headActions}>
          {klass && (
            <>
              {/* 확인 칸을 여는 버튼 — 확인 칸 안의 같은 이름 버튼(보내기)과 구분되게 펼침 상태를 알린다 */}
              <Button
                variant="secondary"
                size="teacher"
                aria-expanded={preview === 'enter'}
                aria-controls={preview === 'enter' ? PREVIEW_CONFIRM_ID : undefined}
                onClick={() => setPreview('enter')}
              >
                학생 화면으로 보기
              </Button>
              <Button
                variant="secondary"
                size="teacher"
                aria-expanded={preview === 'reset'}
                aria-controls={preview === 'reset' ? PREVIEW_CONFIRM_ID : undefined}
                onClick={() => setPreview('reset')}
              >
                새 학생으로 보기
              </Button>
            </>
          )}
          <ButtonLink
            to={`/teacher/classes/${classId}/sessions`}
            variant="secondary"
            size="teacher"
          >
            진도표
          </ButtonLink>
        </div>
      </div>

      {klass && preview !== undefined && (
        <PreviewConfirm
          key={preview}
          classId={classId}
          mode={preview}
          onCancel={() => setPreview(undefined)}
        />
      )}

      {/* 단어시험을 쓰는 반만(응답 전·404면 없음). 칸은 서버 값만 — 영역 평균·낮은 점수 강조 없음 */}
      {showViews && (
        <div className={styles.viewTabs}>
          <ModeTabs
            label="보기"
            options={VIEW_OPTIONS}
            selected={view}
            onSelect={(v) => setParam('view', v === 'wordTest' ? v : undefined)}
          />
        </div>
      )}

      {klass?.current && (
        <ul className={styles.summary} aria-label="지금 회차 요약">
          <li>
            현재 {klass.current.lesson.title} · {shortDate(klass.current.scheduledDate)}
          </li>
          {view === 'listening' ? (
            <>
              <li>
                완료 {klass.current.completed} / {klass.studentCount}
              </li>
              <li>진행 중 {klass.current.inProgress}</li>
              <li>미시작 {klass.current.notStarted}</li>
              {klass.overdueStudents > 0 && (
                <li className={styles.summaryDanger}>
                  <TriangleAlert size={16} strokeWidth={2} aria-hidden />
                  밀린 학생 {klass.overdueStudents}명
                </li>
              )}
            </>
          ) : (
            // 서버 summary가 null이면(지금 회차가 범위 밖·개강 전·시험 없음) 칩 없음. 클라이언트에서 세지 않는다
            summary && (
              <>
                <li>
                  {section} 낸 학생 {summary.submitted} / {klass.studentCount}
                </li>
                <li>표시 대기 {summary.confirming}</li>
              </>
            )
          )}
        </ul>
      )}

      {/* 탭 이름(겨울 1)은 진도표 회차의 서버 묶음 이름(BE #179). 담당 반이 아니면(목록에 없음) 탭 없음 */}
      {klass && (
        <div className={styles.tabRow}>
          {/* 진도표가 오기 전에도 자리는 잡아 둔다 — 탭이 뒤늦게 생기며 표를 밀지 않게 */}
          {/* 탭이 4개 이상이면(휴강 후 밀기·28회차 권) 탭 수만큼 넓힌다 — 3개 이하는 그대로 */}
          <div
            className={groups.length > 3 ? `${styles.groups} ${styles.manyGroups}` : styles.groups}
            style={{ '--tab-count': groups.length } as CSSProperties}
          >
            {groups.length > 0 && (
              <ModeTabs
                label="회차 묶음"
                options={groups}
                selected={shownGroup ?? 0}
                onSelect={(g) => setParam('group', String(g))}
              />
            )}
          </div>
          {view === 'wordTest' && (
            <div className={styles.groups}>
              <ModeTabs
                label="단어 채점 영역"
                options={SECTIONS.map((s) => ({ id: s, label: s, sub: SECTION_LABEL[s] }))}
                selected={section}
                onSelect={(s) => setParam('section', s)}
              />
            </div>
          )}
        </div>
      )}

      {view === 'wordTest' ? (
        <>
          {wordTest.data ? (
            <WordTestMatrixTable
              classId={classId}
              classTitle={klass?.name ?? ''}
              data={wordTest.data}
              section={section}
              backTo={`/teacher/classes/${classId}?${new URLSearchParams({
                view: 'wordTest',
                section,
                ...(shownGroup === undefined ? {} : { group: String(shownGroup) }),
              }).toString()}`}
            />
          ) : (
            <StaffLoadState query={wordTest} />
          )}
          {/* 범례는 표가 있을 때만 — 불러오는 중·오류 안내 아래에 남기지 않는다(#240) */}
          {wordTest.data && <WordTestLegend data={wordTest.data} />}
        </>
      ) : (
        <>
          {matrix.data ? (
            <MatrixTable classId={classId} data={matrix.data} />
          ) : (
            <StaffLoadState query={matrix} />
          )}
          {matrix.data && <Legend />}
        </>
      )}
    </div>
  )
}

type PreviewMode = 'enter' | 'reset'

const PREVIEW_CONFIRM_ID = 'preview-confirm'

const PREVIEW_COPY: Record<PreviewMode, { label: string; text: string; submit: string }> = {
  enter: {
    label: '학생 화면으로 보기 확인',
    text: '이 반의 미리보기 학생으로 학생 화면을 엶(교사 화면·집계에는 나오지 않음)',
    submit: '학생 화면 열기',
  },
  reset: {
    label: '새 학생으로 보기 확인',
    text: '기록이 빈 새 미리보기 학생으로 바꾼 뒤 학생 화면을 엶(지금까지의 미리보기 기록 없이 시작)',
    submit: '새 학생으로 보기',
  },
}

/**
 * 미리보기 학생으로 들어가기·새 학생으로 보기(TCH-10, BE #115). 확인창 대신 화면 안에서 한 번 더 누른다(A-01 재발급과 같음).
 * 성공하면 학생 쿠키가 교사 쿠키를 덮어쓰므로 교사 데이터(쿼리 캐시)를 비우고 학생 홈으로 간다 —
 * /me 캐시에 교사가 남아 있으면 학생 영역 가드가 교사 화면으로 되돌린다
 */
function PreviewConfirm({
  classId,
  mode,
  onCancel,
}: {
  classId: number
  mode: PreviewMode
  onCancel: () => void
}) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const submit = useSubmit()
  const copy = PREVIEW_COPY[mode]

  async function open() {
    // 성공하면 바로 학생 화면으로 넘어간다 — 그 사이 다시 눌러도 보내지 않게 잠금 유지(#114)
    const result = await submit.run(() => enterPreview(classId, mode), { lockOnSuccess: true })
    if (result === undefined) return
    setPreviewSession(true)
    queryClient.clear()
    void navigate('/', { replace: true })
  }

  return (
    <div
      id={PREVIEW_CONFIRM_ID}
      className={styles.previewConfirm}
      role="group"
      aria-label={copy.label}
    >
      <p className={styles.previewText}>
        <span>{copy.text}</span>
        <span>이 기기의 교사 로그인은 끝남 — 교사 화면으로 돌아올 때 다시 로그인</span>
      </p>
      <div className={styles.actions}>
        <Button size="teacher" onClick={() => void open()} disabled={submit.pending}>
          {submit.pending ? '여는 중' : copy.submit}
        </Button>
        <Button variant="secondary" size="teacher" onClick={onCancel} disabled={submit.pending}>
          취소
        </Button>
      </div>
      {submit.error !== null && (
        <p className={styles.formError} role="alert">
          {errorMessage(submit.error)}
        </p>
      )}
    </div>
  )
}

function MatrixTable({ classId, data }: { classId: number; data: Matrix }) {
  const columns: Column<MatrixStudent>[] = [
    {
      key: 'student',
      header: '학생',
      // 이름 → T-04 학생 상세
      cell: (s) => (
        <Link to={`/teacher/classes/${classId}/students/${s.id}`} className={styles.studentName}>
          {s.name}
        </Link>
      ),
    },
    ...data.sessions.map((session): Column<MatrixStudent> => ({
      key: `seq-${session.seq}`,
      // 회차 머리글 → T-05 회차 상세. 휴강 행은 열로 오지 않는다(BE #28)
      header: (
        <Link
          to={`/teacher/classes/${classId}/lessons/${session.lesson.code}`}
          className={styles.headLink}
        >
          <SessionHeader session={session} />
        </Link>
      ),
      center: true,
      current: session.isCurrent,
      cell: (student) => {
        const look = cellLook(session, data.cells[String(student.id)]?.[session.lesson.code])
        return (
          <StatusPill
            status={look.status}
            shape="cell"
            srLabel={`${student.name} ${session.lesson.title} ${look.label}`}
          >
            {look.status === 'completed' ? <Check size={14} strokeWidth={3} /> : look.text}
          </StatusPill>
        )
      },
    })),
  ]

  return (
    <Table
      caption="학생별 회차 청취 현황"
      columns={columns}
      rows={data.students}
      rowKey={(s) => s.id}
      empty="학생이 없습니다"
    />
  )
}

// 범례 — 색 없이도 읽히게 모양과 글자를 같이 보인다
function Legend() {
  return (
    <ul className={styles.legend} aria-label="칸 모양 설명">
      <li>
        <StatusPill status="completed" shape="cell">
          <Check size={14} strokeWidth={3} aria-hidden />
        </StatusPill>
        완료
      </li>
      <li>
        <StatusPill status="in_progress" shape="cell">
          3/6
        </StatusPill>
        진행 중(필수 지문)
      </li>
      <li>
        <StatusPill status="open" shape="cell">
          —
        </StatusPill>
        미시작
      </li>
      <li>
        <StatusPill status="overdue" shape="cell">
          밀림
        </StatusPill>
        다음 수업 전까지 못 끝냄
      </li>
      <li>
        <StatusPill status="locked" shape="cell">
          {null}
        </StatusPill>
        수업 전
      </li>
    </ul>
  )
}
