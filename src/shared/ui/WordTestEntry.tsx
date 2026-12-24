import { useQuery } from '@tanstack/react-query'
import { Camera } from 'lucide-react'
import { hubProgress, hubQuery, wordTestHubPath } from '../wordTestHub'
import { ActionRow } from './ActionRow'
import styles from './WordTestEntry.module.css'

// 단어 채점(코드 이름 WordTest) 진입 줄(#173 → #219) — 홈 "오늘 단어" 아래. 누르면 회차 허브(W-2).
// S-05 회차 화면에서는 뺐다(#293)
// 허브 조회가 성공하고 문항 있는 영역이 하나라도 있을 때만 보인다 — 불러오는 중·기능 꺼짐(404 FEATURE_DISABLED,
// 허용 반 밖 학생 포함)·시험지 없음(404)·사용 기간 아님(403)·잠김(423)·5xx·끊김은 모두 숨긴다(오류 안내를 띄우지 않음).
// 배포 전 운영은 code 없는 404를 주므로 코드로 가르지 않는다
export function WordTestEntry({ lessonCode }: { lessonCode: string }) {
  const hub = useQuery(hubQuery(lessonCode))
  if (!hub.isSuccess) return null
  const { total, done } = hubProgress(hub.data)
  if (total === 0) return null
  return (
    <ActionRow
      to={wordTestHubPath(lessonCode)}
      icon={<Camera size={24} strokeWidth={2} className={styles.icon} />}
      title="단어 채점"
      detail={done === total ? '이 회차 채점을 다 했어요' : `${total}영역 중 ${done}영역 완료`}
    />
  )
}
