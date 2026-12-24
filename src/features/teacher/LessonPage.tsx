import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { bookOrder } from '../../shared/bookNumber'
import { levelProps } from '../../shared/level'
import { StatusPill, type Status } from '../../shared/ui/StatusPill'
import { Table, type Column } from '../../shared/ui/Table'
import { shortDate } from '../../shared/dates'
import { groupByPassage, percent } from './format'
import {
  lessonDetailQuery,
  teacherClassesQuery,
  type LessonDetail,
  type LessonDetailRow,
} from './teacherApi'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import styles from './Teacher.module.css'
import { WordTestSection } from './WordTestSection'

// T-05 회차 상세(03 §4.4) — 수업 전에 빠르게 보는 학생 × 지문 표.
// 트랙은 지문 × 목소리 4개(BE #40)라 지문당 열 하나 — 칸은 서버 지문 요약 rows[].passages(BE #63, 목소리를 섞어
// 들은 것까지 합친 값): 완료 ✓, 들은 구간 %, 안 들음 —. 목소리별 byTrack으로 지문 완료를 판단하지 않는다.
// 목소리별 자세한 값은 학생 상세(T-04). 칸은 서버 completed·coverage 그대로
export function LessonPage() {
  const params = useParams()
  const classId = Number(params.id)
  const code = params.code ?? ''
  const classes = useQuery(teacherClassesQuery)
  const detail = useQuery(lessonDetailQuery(classId, code))
  const klass = classes.data?.items.find((c) => c.id === classId)

  return (
    <div {...levelProps(klass?.level.colorHex)}>
      <Link to={`/teacher/classes/${classId}`} className={styles.back}>
        ← {klass ? `${klass.name} 청취 현황` : '청취 현황'}
      </Link>
      {detail.data ? (
        <>
          <div className={styles.head}>
            <div>
              <h1 className={styles.title}>{detail.data.lesson.title}</h1>
              {/* 진도표에 이 회차가 휴강 행으로만 있으면 날짜가 null(BE #28) */}
              <p className={styles.sub}>
                {detail.data.lesson.scheduledDate === null
                  ? '수업일 없음'
                  : `${shortDate(detail.data.lesson.scheduledDate)} 수업`}{' '}
                · {detail.data.lesson.code}
              </p>
            </div>
          </div>
          <LessonTable classId={classId} data={detail.data} />
          <p className={styles.footnote}>필수 속도 파일만 보입니다. 다른 속도는 학생 상세에서</p>
          {/* 단어시험 결과 묶음(#175) — 학원 기능 꺼짐(404 FEATURE_DISABLED)이면 WordTestSection이 숨긴다(#227) */}
          <WordTestSection classId={classId} lessonCode={code} />
        </>
      ) : (
        <StaffLoadState query={detail} />
      )}
    </div>
  )
}

const STATUS = {
  completed: { status: 'completed', text: '완료' },
  in_progress: { status: 'in_progress', text: '진행 중' },
  not_started: { status: 'open', text: '미시작' },
} as const satisfies Record<LessonDetailRow['status'], { status: Status; text: string }>

function LessonTable({ classId, data }: { classId: number; data: LessonDetail }) {
  // 지문 열의 순서·숫자는 학생 S-05와 같은 규칙(#295) — 모든 제목이 `교재 n번`이면 교재 번호, 아니면 지문 번호.
  // 트랙에는 제목이 없어 첫 학생 줄의 지문 요약(BE #188)에서 no·title 짝을 얻는다(제목은 학생마다 같다).
  // 학생이 없는 반은 제목을 알 수 없어 지문 번호 그대로. 칸의 값을 찾는 열쇠는 계속 no
  const titles = new Map(data.rows[0]?.passages.map((p) => [p.no, p.title]))
  const { passages, numberOf } = bookOrder(
    groupByPassage(data.tracks.filter((t) => t.required)).map(({ passageNo }) => ({
      no: passageNo,
      title: titles.get(passageNo),
    })),
  )
  const columns: Column<LessonDetailRow>[] = [
    {
      key: 'student',
      header: '학생',
      cell: (r) => (
        <Link to={`/teacher/classes/${classId}/students/${r.student.id}`}>{r.student.name}</Link>
      ),
    },
    {
      key: 'status',
      header: '상태',
      // 4.4에는 필수 완료 수가 없어 상태 글자만
      cell: (r) => (
        <StatusPill status={STATUS[r.status].status}>{STATUS[r.status].text}</StatusPill>
      ),
    },
    ...passages.map(({ no }): Column<LessonDetailRow> => ({
      key: `passage-${no}`,
      header: `지문 ${numberOf(no)}`,
      center: true,
      cell: (r) => {
        // 서버 지문 요약(BE #63) — 목소리를 섞어 들은 것까지 합친 값. 완료를 coverage보다 우선(기준이 달라진 지문)
        const summary = r.passages.find((p) => p.no === no)
        const label = `${r.student.name} 지문 ${numberOf(no)}`
        if (summary?.completed === true)
          return (
            <StatusPill
              status="completed"
              shape="cell"
              srLabel={`${label} 완료 · ${percent(summary.coverage)}`}
            >
              <Check size={14} strokeWidth={3} />
            </StatusPill>
          )
        if (summary !== undefined && summary.coverage > 0)
          return (
            <StatusPill
              status="in_progress"
              shape="cell"
              srLabel={`${label} 들은 구간 ${percent(summary.coverage)}`}
            >
              {percent(summary.coverage)}
            </StatusPill>
          )
        return (
          <StatusPill status="open" shape="cell" srLabel={`${label} 안 들음`}>
            —
          </StatusPill>
        )
      },
    })),
  ]
  return (
    <Table
      caption={`${data.lesson.title} 학생별 지문 완료`}
      columns={columns}
      rows={data.rows}
      rowKey={(r) => r.student.id}
      empty="학생이 없습니다"
    />
  )
}
