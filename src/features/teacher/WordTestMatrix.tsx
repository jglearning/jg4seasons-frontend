import { Link } from 'react-router'
import { SECTION_LABEL } from '../../shared/wordTestHub'
import { StatusPill } from '../../shared/ui/StatusPill'
import { Table, type Column } from '../../shared/ui/Table'
import { SessionHeader } from './SessionHeader'
import type { MatrixStudent } from './teacherApi'
import styles from './Teacher.module.css'
import type { TeacherWordTestSection, WordTestMatrix } from './wordTestApi'
import { wordTestCellLook } from './wordTestFormat'

// T-03 단어시험 탭 표(#229) — 학생 × 회차, 칸에는 고른 영역의 마지막 제출 하나.
// 칸 모양·행 높이·머리글·지금 회차 강조·이름 열 고정은 듣기 표와 같다(shared Table).
// 점수·상태·시험 있음(hasTest)·열림(opened)은 서버 값 그대로(format wordTestCellLook)

/** 제출 상세로 넘기는 링크 state — 상세의 "← … 단어시험 현황"이 같은 탭·영역·묶음으로 돌아온다 */
export type WordTestBackState = { wordTestBack: { to: string; classTitle: string } }

export function WordTestMatrixTable({
  classId,
  classTitle,
  data,
  section,
  backTo,
}: {
  classId: number
  /** 반 이름 — 상세의 뒤로 문구 */
  classTitle: string
  data: WordTestMatrix
  section: TeacherWordTestSection
  /** 지금 매트릭스 주소(보기·영역·묶음 쿼리 포함) */
  backTo: string
}) {
  const back: WordTestBackState = { wordTestBack: { to: backTo, classTitle } }
  const sectionName = `${section} ${SECTION_LABEL[section]}`
  const columns: Column<MatrixStudent>[] = [
    {
      key: 'student',
      header: '학생',
      cell: (s) => (
        <Link to={`/teacher/classes/${classId}/students/${s.id}`} className={styles.studentName}>
          {s.name}
        </Link>
      ),
    },
    ...data.sessions.map((session): Column<MatrixStudent> => ({
      key: `seq-${session.seq}`,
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
        const submission = data.cells[String(student.id)]?.[session.lesson.code]
        const look = wordTestCellLook(session, submission)
        const srLabel = `${student.name} ${session.lesson.title} ${sectionName} ${look.label}`
        const to =
          submission === undefined
            ? undefined
            : `/teacher/classes/${classId}/word-tests/${submission.id}`
        if (look.kind === 'score' && to !== undefined) {
          return (
            <Link to={to} state={back} className={styles.scoreLink}>
              <span aria-hidden>{look.text}</span>
              <span className={styles.srOnly}>{srLabel}</span>
            </Link>
          )
        }
        if (look.kind === 'pill' && to !== undefined) {
          return (
            <Link to={to} state={back} className={styles.pillLink}>
              <StatusPill status={look.look.status} shape="cell" srLabel={srLabel}>
                {look.look.text}
              </StatusPill>
            </Link>
          )
        }
        return (
          <StatusPill
            status={look.kind === 'none' ? 'open' : 'locked'}
            shape="cell"
            srLabel={srLabel}
          >
            {look.kind === 'none' ? '—' : null}
          </StatusPill>
        )
      },
    })),
  ]

  return (
    <Table
      caption={`학생별 회차 단어 채점 ${sectionName} 결과`}
      columns={columns}
      rows={data.students}
      rowKey={(s) => s.id}
      empty="학생이 없습니다"
    />
  )
}

// 범례 — 단어시험 칸. 색 없이도 읽히게 모양과 글자를 같이 보인다.
// 채점 중·실패는 AI 채점 제출에만 있어 표에 AI 제출이 있을 때만(지금 학원은 스스로 채점)
export function WordTestLegend({ data }: { data: WordTestMatrix }) {
  const anyMode = (mode: string) =>
    Object.values(data.cells).some((row) => Object.values(row).some((s) => s.gradingMode === mode))
  const anyAi = anyMode('ai')
  // 정답만 보기(#252)는 그 제출이 있을 때만
  const anyView = anyMode('view')
  return (
    <ul className={styles.legend} aria-label="칸 모양 설명">
      <li>
        <span className={styles.scoreSample}>44/48</span>
        점수(누르면 제출 상세)
      </li>
      {anyView && (
        <li>
          <StatusPill status="completed" shape="cell">
            제출함
          </StatusPill>
          정답만 보기 제출(학생이 책에 채점, 점수 없음)
        </li>
      )}
      <li>
        <StatusPill status="in_progress" shape="cell">
          표시 대기
        </StatusPill>
        학생이 틀린 번호를 아직 표시하지 않음
      </li>
      {anyAi && (
        <>
          <li>
            <StatusPill status="in_progress" shape="cell">
              채점 중
            </StatusPill>
            AI 채점 중
          </li>
          <li>
            <StatusPill status="overdue" shape="cell">
              실패
            </StatusPill>
            사진을 읽지 못함
          </li>
        </>
      )}
      <li>
        <StatusPill status="open" shape="cell">
          —
        </StatusPill>
        안 냄
      </li>
      <li>
        <StatusPill status="locked" shape="cell">
          {null}
        </StatusPill>
        수업 전·이 영역 문항 없음
      </li>
    </ul>
  )
}
