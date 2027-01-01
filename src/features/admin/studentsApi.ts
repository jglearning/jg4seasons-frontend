import { queryOptions } from '@tanstack/react-query'
import { api } from '../../api'
import { unwrap } from '../../api/errors'
import type { components } from '../../api/generated/schema'

// 관리자 학생 관리(03 §5.2)·학원 현황(§5.4), BE #27.
// 개인 코드 평문은 만들기·재발급 응답에만 온다(ADR-22). 그래서 이 응답들은 쿼리 캐시에 넣지 않고,
// useMutation도 쓰지 않는다(뮤테이션 캐시가 응답을 들고 있게 되기 때문) — 받은 화면의 지역 state에만 둔다

type Schemas = components['schemas']

export type AdminStudent = Schemas['StudentResponse']
export type StudentStatus = AdminStudent['status']
export type NewStudent = Schemas['StudentCreateItem']
export type PersonalCodeItem = Schemas['PersonalCodeItem']
export type Dashboard = Schemas['DashboardResponse']

/** 쿼리 키는 숫자 id만(학생 이름·코드를 넣지 않는다) */
export function studentsQuery(classId: number) {
  return queryOptions({
    queryKey: ['admin', 'classes', classId, 'students'],
    queryFn: () =>
      unwrap(api.GET('/api/v1/admin/classes/{id}/students', { params: { path: { id: classId } } })),
  })
}

export async function createStudents(
  classId: number,
  students: NewStudent[],
): Promise<PersonalCodeItem[]> {
  const result = await unwrap(
    api.POST('/api/v1/admin/classes/{id}/students', {
      params: { path: { id: classId } },
      body: { students },
    }),
  )
  return result.created
}

export async function regeneratePersonalCodes(
  classId: number,
  studentIds: number[],
): Promise<PersonalCodeItem[]> {
  const result = await unwrap(
    api.POST('/api/v1/admin/classes/{id}/students/personal-codes/regenerate', {
      params: { path: { id: classId } },
      body: { studentIds },
    }),
  )
  return result.items
}

/**
 * 한 명 재발급에 번호 지정(4.8, 백엔드 ADR 0050) — 여러 명 재발급(5.3)은 번호를 받지 않아 이 경로로만 정할 수 있다.
 * 관리자는 학원 안 어느 반이든, 교사는 담당 반 학생. 교사 화면(T-04)과 같은 경로를 여기서 따로 부른다(기능 폴더끼리 기대지 않게).
 * 평문은 이 응답에만 — 받은 화면의 지역 state에만 둔다
 */
export async function regenerateChosenPersonalCode(
  studentId: number,
  personalCode: string,
): Promise<string> {
  const result = await unwrap(
    api.POST('/api/v1/teacher/students/{studentId}/personal-code/regenerate', {
      params: { path: { studentId } },
      body: { personalCode },
    }),
  )
  return result.personalCode
}

/**
 * 반 카드 보기(5.2, BE #158 ADR 0054) — 재발급 없이 지금 번호. 조회마다 서버 감사 기록이 남는다.
 * 평문이라 queryOptions로 만들지 않는다(쿼리 캐시 금지) — 부르는 화면의 지역 state에만
 */
export async function classPersonalCodes(classId: number) {
  const result = await unwrap(
    api.GET('/api/v1/admin/classes/{id}/students/personal-codes', {
      params: { path: { id: classId } },
    }),
  )
  return result.items
}

export type StudentSearchItem = Schemas['StudentSearchItem']

/**
 * 학원 전체 이름 찾기(5.2) — 퇴원 포함, 이름 순, 최대 50명. class는 지금 반, 없으면(퇴원) null.
 * 찾는 말이 이름이라 queryOptions로 만들지 않는다(쿼리 키에 이름 금지) — 부르는 화면의 지역 state에만
 */
export async function searchStudents(name: string): Promise<StudentSearchItem[]> {
  const result = await unwrap(api.POST('/api/v1/admin/students/search', { body: { name } }))
  return result.items
}

/** 한 번에 오는 최대 수 — 이만큼 오면 더 있을 수 있다 */
export const STUDENT_SEARCH_LIMIT = 50

export type WithdrawnStudent = Schemas['WithdrawnStudentItem']

export const WITHDRAWN_PAGE_SIZE = 50

/**
 * 퇴원생 목록(BE #167 ADR 0057) — 관리자만(교사 403), 퇴원 최근 순. page는 0부터, 마지막 쪽을 넘기면 빈 items.
 * staleTime 0: 쪽을 옮길 때마다 다시 받는다 — 되살리면 뒤 쪽 학생이 앞으로 당겨져 남은 캐시가 어긋난다
 */
export function withdrawnQuery(page: number) {
  return queryOptions({
    queryKey: ['admin', 'students', 'withdrawn', page],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/admin/students/withdrawn', {
          params: { query: { page, size: WITHDRAWN_PAGE_SIZE } },
        }),
      ),
    staleTime: 0,
  })
}

export function setStudentStatus(id: number, status: StudentStatus) {
  return unwrap(
    api.PATCH('/api/v1/admin/students/{id}', { params: { path: { id } }, body: { status } }),
  )
}

export type StudentEdit = Pick<Schemas['StudentUpdateRequest'], 'name' | 'school' | 'grade'>

/**
 * 이름·학교·학년 고치기(5.2, ADM-06·TCH-11). 빠진 칸은 그대로, 학교·학년 ""은 지움 — 바뀐 칸만 넘긴다
 * (두 사람이 다른 칸을 같이 고칠 때 덮어쓰지 않게). 빈 본문은 서버가 400
 */
export function updateStudent(id: number, changes: StudentEdit) {
  return unwrap(
    api.PATCH('/api/v1/admin/students/{id}', { params: { path: { id } }, body: changes }),
  )
}

export function moveStudent(id: number, toClassId: number) {
  return unwrap(
    api.POST('/api/v1/admin/students/{id}/move', { params: { path: { id } }, body: { toClassId } }),
  )
}

export const dashboardQuery = queryOptions({
  queryKey: ['admin', 'dashboard'],
  queryFn: () => unwrap(api.GET('/api/v1/admin/dashboard')),
})
