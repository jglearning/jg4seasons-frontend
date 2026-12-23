import { queryOptions } from '@tanstack/react-query'
import { api } from '../../api'
import { unwrap } from '../../api/errors'
import type { components } from '../../api/generated/schema'

// 관리자 반 관리(03 §5.1, BE #14)·교사 관리(§5.3, BE #12). 관리자만, POST·PATCH는 X-CSRF(API 클라이언트가 붙임).
// 만들기·수정은 일부러 useMutation을 쓰지 않는다 — 뮤테이션 캐시가 요청 값(교사 비밀번호)을 들고 있게 되기 때문이다(로그인과 같은 이유)

type Schemas = components['schemas']

// ── 반 ──

export const classesQuery = queryOptions({
  queryKey: ['admin', 'classes'],
  queryFn: () => unwrap(api.GET('/api/v1/admin/classes')),
})

export function classQuery(id: number) {
  return queryOptions({
    queryKey: ['admin', 'classes', id],
    queryFn: () => unwrap(api.GET('/api/v1/admin/classes/{id}', { params: { path: { id } } })),
  })
}

export type ClassCreate = Schemas['ClassCreateRequest']
export type ClassUpdate = Schemas['ClassUpdateRequest']

export function createClass(body: ClassCreate) {
  return unwrap(api.POST('/api/v1/admin/classes', { body }))
}

export function updateClass(id: number, body: ClassUpdate) {
  return unwrap(api.PATCH('/api/v1/admin/classes/{id}', { params: { path: { id } }, body }))
}

export function regenerateAccessCode(id: number) {
  return unwrap(
    api.POST('/api/v1/admin/classes/{id}/access-code/regenerate', { params: { path: { id } } }),
  )
}

export type ClassWeekdays = Schemas['ClassWeekdaysRequest']

/**
 * 수업 요일 변경(BE #182). 서버가 기준 날짜(`fromDate`)부터의 수업 행을 새 요일로 다시 놓는다.
 * 응답은 반 정보뿐 — 바뀐 진도표는 그 반의 교사 쿼리를 무효화해 다시 받는다
 */
export function changeWeekdays(id: number, body: ClassWeekdays) {
  return unwrap(api.PUT('/api/v1/admin/classes/{id}/weekdays', { params: { path: { id } }, body }))
}

export type AdminClass = Awaited<ReturnType<typeof createClass>>
export type ClassStatus = AdminClass['status']

// ── 고르기 목록(BE #165) — 교사·관리자 모두, 학원 전체 ──
// 교사에게 classesQuery는 담당 반만 오므로, 다른 반으로 옮기기·담당 교사 고르기는 이 목록으로

/** 학원의 진행 중 반(학생 이동 대상) */
export const classOptionsQuery = queryOptions({
  queryKey: ['admin', 'classes', 'options'],
  queryFn: () => unwrap(api.GET('/api/v1/admin/classes/options')),
})

/** 활성 교사·관리자(담당 교사 고르기) */
export const teacherOptionsQuery = queryOptions({
  queryKey: ['admin', 'teachers', 'options'],
  queryFn: () => unwrap(api.GET('/api/v1/admin/teachers/options')),
})

// ── 권의 회차 목록(BE #178) — 시작 회차 고르기. 교사·관리자 모두, 사용권과 무관 ──
// 키를 ['admin'] 밖에 둔다 — 반을 만들면 ['admin']을 통째로 무효화하는데 콘텐츠는 다시 받을 이유가 없다.
// 화면에 머무는 동안 다시 받지 않는다(staleTime 없음 = 끝없이 신선)

export function bookLessonsQuery(bookCode: string) {
  return queryOptions({
    queryKey: ['content', 'books', bookCode, 'lessons'],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/content/books/{bookCode}/lessons', { params: { path: { bookCode } } }),
      ),
    staleTime: Infinity,
    enabled: bookCode !== '',
  })
}

export type BookLesson = Schemas['BookLessonItem']

// ── 교재 사용권(7.5, BE #48) — 보기만. 바꾸기는 운영자(O-03) ──

export const licensesQuery = queryOptions({
  queryKey: ['admin', 'licenses'],
  queryFn: () => unwrap(api.GET('/api/v1/admin/licenses')),
})

export type AdminLicense = Schemas['AcademyLicenseItem']

// ── 교사 ──

export const teachersQuery = queryOptions({
  queryKey: ['admin', 'teachers'],
  queryFn: () => unwrap(api.GET('/api/v1/admin/teachers')),
})

export type TeacherCreate = Schemas['TeacherCreateRequest']
export type TeacherUpdate = Schemas['TeacherUpdateRequest']

export function createTeacher(body: TeacherCreate) {
  return unwrap(api.POST('/api/v1/admin/teachers', { body }))
}

export function updateTeacher(id: number, body: TeacherUpdate) {
  return unwrap(api.PATCH('/api/v1/admin/teachers/{id}', { params: { path: { id } }, body }))
}

export type AdminTeacher = Awaited<ReturnType<typeof createTeacher>>

/** 새 반에 넣을 수 있는 교사 = 활성 교사·관리자(서버 규칙) — A-01 반 만들기·A-05 새 반 */
export function activeTeacherOptions(items: readonly AdminTeacher[] | undefined) {
  return (items ?? [])
    .filter((t) => t.status === 'active')
    .map((t) => ({ value: t.id, label: t.name }))
}
