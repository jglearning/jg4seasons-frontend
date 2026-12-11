import { skipToken, useQuery, type UseQueryResult } from '@tanstack/react-query'
import { homeQuery, lessonsQuery, type LessonState } from '../studentApi'
import { testLessonsQuery } from './wordTestApi'

// 단어시험 목록(W-1, #185 → #219)의 데이터 — 학생 회차(진도표 묶음·오늘 표시 그대로)에
// 단어시험 회차 목록(GET /word-tests/lessons, BE #128 — 열린 회차 중 문항이 있는 회차)을 겹친다.
// 영역 상태·점수는 목록에 없다(12/11 결정 ①) — 회차마다 허브를 부르지 않고, 허브 화면에서 본다

export type WordTestLesson = {
  code: string
  title: string
  /** 서버 회차 상태(오늘 고리 표시용 — 판정하지 않는다) */
  state: LessonState
  /** 단어시험 회차 목록에 있음 = 누를 수 있음 */
  hasTest: boolean
}

export type WordTestGroup = { module: number; label: string; lessons: WordTestLesson[] }

export type WordTestList =
  /** 받는 중·못 받음 — 화면은 이 쿼리로 안내(LoadState) */
  | { state: 'waiting'; query: UseQueryResult<unknown> }
  | { state: 'ready'; groups: WordTestGroup[]; testCount: number }

export function useWordTestList(): WordTestList {
  const home = useQuery(homeQuery)
  const classId = home.data?.class.id
  const lessons = useQuery(
    classId === undefined
      ? { queryKey: ['student', 'lessons', 'none'], queryFn: skipToken }
      : lessonsQuery(classId),
  )
  const tests = useQuery(testLessonsQuery)

  if (home.data === undefined) return { state: 'waiting', query: home }
  if (lessons.data === undefined) return { state: 'waiting', query: lessons }
  if (tests.data === undefined) return { state: 'waiting', query: tests }

  const withTest = new Set(tests.data.items.map((item) => item.lessonCode))
  const groups = lessons.data.groups.map((group) => ({
    module: group.module,
    label: group.label,
    lessons: group.lessons.map((lesson) => ({
      code: lesson.code,
      title: lesson.title,
      state: lesson.state,
      hasTest: withTest.has(lesson.code),
    })),
  }))
  const testCount = groups.reduce((n, g) => n + g.lessons.filter((l) => l.hasTest).length, 0)
  return { state: 'ready', groups, testCount }
}
