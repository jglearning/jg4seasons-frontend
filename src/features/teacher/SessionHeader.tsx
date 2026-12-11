import { lessonDayLabel } from '../../shared/lessonLabel'
import { monthDay } from './format'
import type { MatrixSession } from './teacherApi'
import styles from './Teacher.module.css'

// T-03 회차 머리글(듣기·단어시험 표 공용, #229에서 MatrixPage 밖으로).
// 머리글은 수업 순번(seq)이 아니라 교재 회차 번호(Day n) — 칸이 회차 기준이라, 휴강으로 수업이 밀려도
// 머리글과 칸 내용이 어긋나지 않는다(11/7 동섭 승인). 날짜는 그 회차를 수업하는 날
export function SessionHeader({ session }: { session: MatrixSession }) {
  return (
    <span className={styles.sessionHead}>
      <span>{lessonDayLabel(session.lesson.code)}</span>{' '}
      <span className={styles.sessionDate}>{monthDay(session.scheduledDate)}</span>
      {session.isCurrent && <span className={styles.srOnly}> 지금 회차</span>}
    </span>
  )
}
