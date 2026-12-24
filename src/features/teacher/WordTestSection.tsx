import { useQueries } from '@tanstack/react-query'
import { useEffect, useId } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../api/errors'
import { SECTION_LABEL, SECTIONS } from '../../shared/wordTestHub'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { StatusPill } from '../../shared/ui/StatusPill'
import { Table, type Column } from '../../shared/ui/Table'
import styles from './Teacher.module.css'
import {
  classWordTestsQuery,
  type TeacherWordTestList,
  type TeacherWordTestSection,
  type TeacherWordTestSummary,
} from './wordTestApi'
import { NOT_SUBMITTED, statusLook } from './wordTestFormat'

// T-05 회차 상세 아래 단어시험(#175 → #221) — 영역 A~D를 각각 불러 학생 줄 × 영역 칸 표 하나.
// 칸: 채점 끝 → 점수 링크, 그 밖의 제출 → 상태 알약 링크(스스로 채점 confirming은 "표시 대기"), 제출 없음 → "미제출".
// 점수·상태·채점 방식은 서버 값 그대로.
// 404: 영역 하나가 404(문항 없는 영역 NOT_FOUND)면 그 칸만 빼고 제목 옆에 안내. 네 영역 모두 404이거나 기능 꺼짐
// (FEATURE_DISABLED)이면 묶음을 통째로 숨겨 기존 T-05 그대로(#177 — API가 아직 운영에 없을 때의 code 없는 404 포함).
// 그 밖의 오류(5xx·끊김)는 한 영역이라도 묶음 전체에 안내와 다시 시도(일부 칸만 비면 "미제출"과 헷갈린다)

type Summary = TeacherWordTestSummary
type Row = {
  studentId: number
  name: string
  cells: Partial<Record<TeacherWordTestSection, Summary | null>>
}

const is404 = (error: unknown): error is ApiError =>
  error instanceof ApiError && error.status === 404

export function WordTestSection({ classId, lessonCode }: { classId: number; lessonCode: string }) {
  const headingId = useId()
  const queries = useQueries({
    queries: SECTIONS.map((section) => classWordTestsQuery(classId, lessonCode, section)),
  })
  const disabled = queries.some((q) => is404(q.error) && q.error.code === 'FEATURE_DISABLED')
  const allMissing = queries.every((q) => is404(q.error))
  const failed = queries.find((q) => q.isError && !is404(q.error))
  const firstMissing = queries.find((q) => is404(q.error))?.error as ApiError | undefined

  // 기능 꺼짐이 아닌데 네 영역이 모두 404면 숨기되 원인을 볼 수 있게 상태·code·requestId만 기록(메시지·이름 없음)
  const hiddenUnexpectedly = allMissing && !disabled
  useEffect(() => {
    if (hiddenUnexpectedly && firstMissing !== undefined) {
      console.warn('[wordtest] teacher list 404 — hidden', {
        code: firstMissing.code,
        requestId: firstMissing.requestId,
      })
    }
  }, [hiddenUnexpectedly, firstMissing])

  if (disabled || allMissing) return null

  const loaded = queries.every((q) => q.data !== undefined || is404(q.error))
  const present = SECTIONS.flatMap((section, i) => {
    const data = queries[i].data
    return data === undefined ? [] : [{ section, data }]
  })
  const missing = SECTIONS.filter((_, i) => is404(queries[i].error))

  return (
    <section className={styles.wordTest} aria-labelledby={headingId}>
      <h2 className={styles.sectionTitle}>
        <span id={headingId}>단어 채점</span>
        {loaded && missing.length > 0 && (
          <span className={styles.wordTestMissing}>
            {missing.map((s) => `${s} ${SECTION_LABEL[s]}`).join(' · ')}: 이 회차 문항 없음
          </span>
        )}
      </h2>
      {failed !== undefined ? (
        <StaffLoadState
          query={{
            isError: true,
            error: failed.error,
            fetchStatus: failed.fetchStatus,
            refetch: () =>
              queries.filter((q) => q.isError && !is404(q.error)).map((q) => q.refetch()),
          }}
        />
      ) : loaded ? (
        <WordTestTable classId={classId} sections={present} />
      ) : (
        <StaffLoadState query={queries.find((q) => q.data === undefined && !q.isError)!} />
      )}
    </section>
  )
}

function WordTestTable({
  classId,
  sections,
}: {
  classId: number
  sections: { section: TeacherWordTestSection; data: TeacherWordTestList }[]
}) {
  // 학생 순서는 서버가 준 첫 영역 목록 그대로, 영역마다 학생 id로 맞춘다
  const rows: Row[] = sections[0].data.students.map((s) => ({
    studentId: s.studentId,
    name: s.name,
    cells: {},
  }))
  const byId = new Map(rows.map((r) => [r.studentId, r]))
  for (const { section, data } of sections) {
    for (const s of data.students) {
      const row = byId.get(s.studentId)
      if (row !== undefined) row.cells[section] = s.submission
    }
  }
  const anyMode = (mode: string) =>
    sections.some(({ data }) => data.students.some((s) => s.submission?.gradingMode === mode))
  const anySelf = anyMode('self')
  const anyView = anyMode('view')

  const columns: Column<Row>[] = [
    {
      key: 'student',
      header: '학생',
      cell: (r) => <Link to={`/teacher/classes/${classId}/students/${r.studentId}`}>{r.name}</Link>,
    },
    ...sections.map(({ section }): Column<Row> => ({
      key: section,
      header: `${section} ${SECTION_LABEL[section]}`,
      numeric: true,
      cell: (r) => <Cell classId={classId} submission={r.cells[section] ?? null} />,
    })),
  ]
  return (
    <>
      <Table
        caption="학생별 단어 채점 영역 결과"
        columns={columns}
        rows={rows}
        rowKey={(r) => r.studentId}
        empty="학생이 없습니다"
      />
      {anySelf && (
        <p className={`${styles.muted} ${styles.wordTestNote}`}>
          점수는 학생이 정답을 보고 스스로 표시한 것. 점수·알약을 누르면 제출 상세
        </p>
      )}
      {anyView && (
        <p className={`${styles.muted} ${styles.wordTestNote}`}>
          제출함은 정답만 보기 제출. 학생이 책에 채점해 점수 없음, 알약을 누르면 답안지 사진
        </p>
      )}
    </>
  )
}

function Cell({ classId, submission }: { classId: number; submission: Summary | null }) {
  if (submission === null) {
    return <StatusPill status={NOT_SUBMITTED.status}>{NOT_SUBMITTED.text}</StatusPill>
  }
  const to = `/teacher/classes/${classId}/word-tests/${submission.id}`
  if (submission.status === 'graded' && submission.score !== null) {
    return (
      <Link to={to}>
        {submission.score} / {submission.total}
      </Link>
    )
  }
  const look = statusLook(submission.status, submission.gradingMode)
  return (
    <Link to={to} className={styles.pillLink}>
      <StatusPill status={look.status}>{look.text}</StatusPill>
    </Link>
  )
}
