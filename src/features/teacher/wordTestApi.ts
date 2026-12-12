import { queryOptions } from '@tanstack/react-query'
import { api } from '../../api'
import { unwrap } from '../../api/errors'
import type { components } from '../../api/generated/schema'

// 교사 단어시험 결과 조회(#175, 1단계 시연용) — 반·회차의 학생별 최근 제출과 제출 상세. 조회만(정정 없음).
// 타입은 생성 타입(`BE #75`). 이름은 화면·테스트가 쓰던 그대로 별칭으로 둔다.
// 교사 문항은 unclear에도 answer가 온다(학생 응답은 null — "확인 필요" 판단용).

type Schemas = components['schemas']
export type TeacherWordTestList = Schemas['TeacherWordTestList']
export type TeacherWordTestSummary = Schemas['TeacherWordTestSummary']
export type TeacherWordTestDetail = Schemas['TeacherWordTestDetail']
export type TeacherWordTestItem = Schemas['TeacherWordTestItem']
export type TeacherWordTestSection = TeacherWordTestDetail['section']
export type TeacherWordTestStatus = TeacherWordTestDetail['status']
export type TeacherWordTestResult = TeacherWordTestItem['result']

export type TeacherGradingMode = TeacherWordTestDetail['gradingMode']

// 쿼리 키는 숫자 id와 회차 코드(교재 회차 식별자 — 개인 정보 아님)만.
// 목록은 영역 하나씩(#221 — T-05 묶음이 A~D를 각각 부른다, 문항 없는 영역은 404 NOT_FOUND)
export function classWordTestsQuery(
  classId: number,
  lessonCode: string,
  section: TeacherWordTestSection,
) {
  return queryOptions({
    queryKey: ['teacher', 'classes', classId, 'wordTests', lessonCode, section],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/teacher/classes/{classId}/word-tests', {
          params: { path: { classId }, query: { lessonCode, section } },
        }),
      ),
  })
}

// ── T-03 단어시험 탭(#229) — 반 단위 매트릭스(`BE #141`) ──
// 칸은 그 학생·회차·영역의 마지막 제출, 제출이 없으면 회차 키 없음. summary는 늘 오고 null일 수 있다

export type WordTestMatrix = Schemas['TeacherWordTestMatrix']
export type WordTestMatrixSession = Schemas['WordTestMatrixSession']

/** 범위가 없으면 서버 기본(지금 회차가 든 8개 묶음) — 듣기 매트릭스와 같은 뜻 */
export function classWordTestMatrixQuery(
  classId: number,
  section: TeacherWordTestSection,
  range: { fromSeq: number; toSeq: number } | undefined,
) {
  return queryOptions({
    queryKey: [
      'teacher',
      'classes',
      classId,
      'wordTestMatrix',
      section,
      range === undefined ? 'current' : `${range.fromSeq}-${range.toSeq}`,
    ],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/teacher/classes/{classId}/word-tests/matrix', {
          params: { path: { classId }, query: { section, ...range } },
        }),
      ),
  })
}

export function wordTestDetailQuery(id: number) {
  return queryOptions({
    queryKey: ['teacher', 'wordTests', id],
    queryFn: () => unwrap(api.GET('/api/v1/teacher/word-tests/{id}', { params: { path: { id } } })),
  })
}
