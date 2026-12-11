import { queryOptions } from '@tanstack/react-query'
import type { Client } from 'openapi-fetch'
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

// ── T-03 단어시험 탭(#229) — 반 단위 매트릭스 ──
// 임시: 백엔드 요청서(12/12, `GET …/word-tests/matrix`) 꼴로 손으로 선언하고 앱 api를 캐스팅한다(#171과 같은 방식 —
// refresh 합치기가 인스턴스 하나 안에서만 되므로 두 번째 클라이언트를 만들지 않는다).
// 백엔드 머지 뒤 api:sync 생성 타입으로 바꾸고 이 절의 타입 선언은 지운다

type MatrixResponse = Schemas['MatrixResponse']

/** 회차 열 — 매트릭스 회차 + 이 회차에 고른 영역 문항이 있는지 */
export type WordTestMatrixSession = Schemas['MatrixSession'] & { hasTest: boolean }

/** 학생 × 회차 칸 = 그 학생·회차·영역의 마지막 제출. 제출이 없으면 키 없음 */
export type WordTestMatrix = Omit<MatrixResponse, 'sessions' | 'cells'> & {
  sessions: WordTestMatrixSession[]
  cells: Record<string, Record<string, TeacherWordTestSummary>>
  /** 지금 회차의 이 영역 낸 학생 수·표시 대기 수(서버가 줄 때만 — 선택) */
  summary?: { submitted: number; confirming: number } | null
}

type PendingPaths = {
  '/api/v1/teacher/classes/{classId}/word-tests/matrix': {
    parameters: { query?: never; header?: never; path?: never; cookie?: never }
    get: {
      parameters: {
        query: { section: TeacherWordTestSection; fromSeq?: number; toSeq?: number }
        header?: never
        path: { classId: number }
        cookie?: never
      }
      requestBody?: never
      responses: {
        200: { headers: Record<string, unknown>; content: { 'application/json': WordTestMatrix } }
      }
    }
    put?: never
    post?: never
    delete?: never
    options?: never
    head?: never
    patch?: never
    trace?: never
  }
}

const pendingApi = api as unknown as Client<PendingPaths>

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
        pendingApi.GET('/api/v1/teacher/classes/{classId}/word-tests/matrix', {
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
