import { useQuery } from '@tanstack/react-query'
import { Copy, House, List, PenLine } from 'lucide-react'
import { BottomBar, type BottomTab } from '../../shared/ui/BottomBar'
import type { StudentHome } from './studentApi'
import { testLessonsQuery } from './wordtest/wordTestApi'
import { COPY as WORD_TEST_COPY } from './wordtest/wordTestCopy'

// 학생 하단 탭: 홈 · 회차(밀린 수 배지 — 서버 stats, STU-01) · 단어(오늘 회차 단어 S-06) · 시험(단어시험 목록, #185).
// 시험 탭은 단어시험 회차 목록(W-1과 같은 쿼리)을 받았을 때만 — 학원 기능 꺼짐·허용 반 밖(404 FEATURE_DISABLED)·
// 오류·받는 중이면 세 칸(#227). 목록이 비어도 탭은 보인다(W-1이 빈 상태 안내).
// 홈을 아직 못 받았거나 단어가 없으면 단어 탭은 누를 수 없다
export function StudentTabs({ home }: { home: StudentHome | undefined }) {
  // 꺼진 학원은 404가 정상 — 화면을 옮겨 탭이 다시 붙을 때마다 404를 다시 받지 않는다(켜면 새로 들어올 때 보인다)
  const tests = useQuery({ ...testLessonsQuery, retryOnMount: false })
  const overdue = home?.stats.overdueLessons ?? 0
  const wordsCode = home?.words?.lessonCode
  const words: BottomTab =
    wordsCode === undefined
      ? { label: '단어', icon: Copy, unavailable: '오늘 단어 없음' }
      : { label: '단어', icon: Copy, to: `/lessons/${wordsCode}/words` }
  return (
    <BottomBar
      tabs={[
        { label: '홈', icon: House, to: '/', end: true },
        {
          label: '회차',
          icon: List,
          to: '/lessons',
          end: true,
          badge: { count: overdue, label: `밀린 수업 ${overdue}개` },
        },
        words,
        ...(tests.isSuccess
          ? [{ label: WORD_TEST_COPY.tab, icon: PenLine, to: '/word-tests', end: true }]
          : []),
      ]}
    />
  )
}
