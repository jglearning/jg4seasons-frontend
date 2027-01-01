import { delay, http, HttpResponse, type AnyHandler } from 'msw'
import type { components } from '../api/generated/schema'

// 관리자 반·교사 관리 목(03 §5.1·§5.3, BE #12·#14). 서버 규칙 중 화면 확인에 필요한 것만 흉내 낸다:
// 관리자만(403), 칸 검사(400 VALIDATION errors[]), 아이디 겹침(409), 자기 비활성화(409), 가입 코드 재발급

type Schemas = components['schemas']
type Teacher = Schemas['TeacherResponse']
type Class = Schemas['ClassResponse']

type Helpers = {
  problem: (
    request: Request,
    status: number,
    code: string,
    title: string,
    extra?: Record<string, unknown>,
  ) => Response
  readJson: (request: Request) => Promise<Record<string, unknown>>
  /** 지금 로그인한 사람(목 세션) */
  currentUser: () => { id: number; role: string } | null
}

const LEVEL_SEASON: Record<string, { level: string; season: Class['season'] }> = {}
for (const level of ['L1', 'L2', 'L3', 'L4']) {
  ;(['겨울', '봄', '여름', '가을'] as const).forEach((season, i) => {
    LEVEL_SEASON[`${level}-B${i + 1}`] = { level, season }
  })
}
LEVEL_SEASON['K-B1'] = { level: 'K', season: '새봄' }

/**
 * 시작 회차(BE #173): 없거나 null이면 1. 정수가 아니거나 1~권의 회차 수(블랙 28, 그 밖 24) 밖이면 서버 문구.
 * 실제 서버는 7.0도 400이지만 JSON을 읽은 뒤에는 7과 구분할 수 없어 목은 받는다
 */
function startLessonOf(value: unknown, bookCode: string): number | string {
  if (value === undefined || value === null) return 1
  const max = bookCode === 'K-B1' ? 28 : 24
  return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max
    ? value
    : `시작 회차는 1~${max} 사이예요`
}

/**
 * 권의 회차 목록(BE #178). 블랙(`K-B1`)은 28회 — Day 6개마다 보충 회차가 끼어 7·14·21·28번째가 보충 1~4,
 * 그래서 8번째가 Day 7. 그 밖의 권은 24회, 순서 번호 = Day 번호
 */
export function mockBookLessons(bookCode: string): Schemas['BookLessonItem'][] {
  const pad = (n: number) => String(n).padStart(2, '0')
  if (bookCode !== 'K-B1')
    return Array.from({ length: 24 }, (_, i) => ({
      number: i + 1,
      code: `${bookCode}-${pad(i + 1)}`,
      title: `Reading Day ${i + 1}`,
      type: 'regular' as const,
    }))
  return Array.from({ length: 28 }, (_, i) => {
    const number = i + 1
    const supplement = number / 7
    if (Number.isInteger(supplement))
      return {
        number,
        code: `K-B1-S${supplement}`,
        title: `보충 ${supplement}`,
        type: 'supplement' as const,
      }
    const day = number - Math.floor(number / 7)
    return {
      number,
      code: `K-B1-${pad(day)}`,
      title: `Reading Day ${day}`,
      type: 'regular' as const,
    }
  })
}

// 레벨 이름·색(백엔드 시드 V2__reference_data와 같은 값)
const LEVELS: Record<string, Class['level']> = {
  L1: { code: 'L1', nameKo: '민트', colorHex: '#0F8A74' },
  L2: { code: 'L2', nameKo: '그린', colorHex: '#1F7A4F' },
  L3: { code: 'L3', nameKo: '블루', colorHex: '#2563EB' },
  L4: { code: 'L4', nameKo: '네이비', colorHex: '#1E3A8A' },
  K: { code: 'K', nameKo: '블랙', colorHex: '#111827' },
}

let teachers: Teacher[] = []
let classes: Class[] = []
let nextId = 100
let codeSeq = 0

export const ADMIN_MOCK = {
  /** 목 세션의 관리자 id(handlers.ts STAFF.admin01과 같게) */
  adminId: 11,
  teacherId: 21,
  classId: 12,
  takenLoginId: 'teacher01',
}

// 교재 사용권(7.5, BE #48) — 기본은 연계 학원(화면을 보기 쉽게: 사용 중·한도 넘음·시작 전·끝남 한 줄씩).
// 직영·지정 전은 테스트에서 setMockLicenses로
type LicenseList = Schemas['LicenseListResponse']
const LINKED_LICENSES: LicenseList = {
  licenseEnforced: true,
  today: '2026-12-19',
  items: [
    {
      book: { code: 'L1-B1', label: 'Book 1', season: '겨울' },
      startDate: '2026-09-01',
      endDate: '2026-11-30',
      status: 'expired',
      daysLeft: null,
      seats: 20,
      usedSeats: 3,
    },
    {
      book: { code: 'L2-B1', label: 'Book 1', season: '겨울' },
      startDate: '2026-12-01',
      endDate: '2027-02-28',
      status: 'active',
      daysLeft: 72,
      seats: 20,
      usedSeats: 18,
    },
    {
      book: { code: 'L2-B2', label: 'Book 2', season: '봄' },
      startDate: '2027-03-01',
      endDate: '2027-05-31',
      status: 'before_start',
      daysLeft: null,
      seats: 20,
      usedSeats: 0,
    },
    {
      book: { code: 'L3-B1', label: 'Book 1', season: '겨울' },
      startDate: '2026-12-01',
      endDate: '2027-02-28',
      status: 'active',
      daysLeft: 72,
      seats: 20,
      usedSeats: 22,
    },
  ],
}
let licenses: LicenseList = LINKED_LICENSES

export const MOCK_LICENSES = {
  linked: LINKED_LICENSES,
  direct: { licenseEnforced: false, today: '2026-12-19', items: [] } as LicenseList,
  linkedEmpty: { licenseEnforced: true, today: '2026-12-19', items: [] } as LicenseList,
}

/** 테스트에서 사용권 응답을 바꿀 때(resetAdminMock이 연계로 되돌린다) */
export function setMockLicenses(next: LicenseList) {
  licenses = next
}

export function resetAdminMock() {
  nextId = 100
  codeSeq = 0
  licenses = LINKED_LICENSES
  teachers = [
    {
      id: 11,
      name: '박원장',
      loginId: 'admin',
      role: 'admin',
      status: 'active',
      classIds: [],
      lastLoginAt: '2026-11-06T09:20:00Z',
    },
    {
      id: 21,
      name: '이선생',
      loginId: 'teacher01',
      role: 'teacher',
      status: 'active',
      classIds: [12],
      lastLoginAt: '2026-11-05T23:05:00Z',
    },
    {
      id: 22,
      name: '최선생',
      loginId: 'teacher02',
      role: 'teacher',
      status: 'inactive',
      classIds: [],
      lastLoginAt: null,
    },
  ]
  classes = [
    {
      id: 12,
      name: '겨울 그린 A반',
      bookCode: 'L2-B1',
      levelCode: 'L2',
      level: LEVELS.L2,
      season: '겨울',
      startDate: '2026-12-10',
      startLessonNumber: 1,
      weekdays: [2, 4, 6],
      accessCode: 'G7KM2XP4',
      codeIssuedAt: '2026-11-01T01:00:00Z',
      allowFutureLessons: false,
      status: 'active',
      teachers: [{ id: 21, name: '이선생' }],
      studentCount: 18,
    },
    {
      id: 13,
      name: '겨울 그린 B반',
      bookCode: 'L2-B1',
      levelCode: 'L2',
      level: LEVELS.L2,
      season: '겨울',
      startDate: '2026-12-11',
      startLessonNumber: 1,
      weekdays: [1, 3, 5],
      accessCode: 'H4PN8RT2',
      codeIssuedAt: '2026-11-01T01:00:00Z',
      allowFutureLessons: false,
      status: 'active',
      teachers: [],
      studentCount: 0,
    },
  ]
  resetStudentMock()
}

// ── 학생 명단(03 §5.2, BE #27) ──
// 개인 코드는 서버처럼 평문을 보관하지 않는다(겹침 검사용 집합만). 평문은 만들기·재발급 응답에만

type Student = Schemas['StudentResponse']
/** classId null = 지금 반 없음(퇴원하면 서버가 소속을 모두 끝낸다 — 되살려도 반은 그대로 없음) */
type StudentRow = Student & { classId: number | null }

let students: StudentRow[] = []
// 퇴원 시각·퇴원시킨 사람(BE #167 ADR 0057). 퇴원생인데 없으면 시각·사람을 모르는 옛 퇴원생(둘 다 null)
const withdrawals = new Map<number, { at: string; byId: number }>()
let usedCodes = new Set<string>()
let codeCursor = 0
// 반 카드 다시 보기(BE #158 ADR 0054) — 서버는 암호문을 두고 복호화한다. 목은 학생 id → 지금 번호. 없으면 null(다시 볼 수 없음)
const viewCodes = new Map<number, string>()

const ROSTER_12 = [
  ['김민준', 'A중', '중1'],
  ['이서연', 'A중', '중1'],
  ['박지호', 'B중', '중1'],
  ['최하은', 'A중', '중2'],
  ['정도윤', 'B중', '중1'],
  ['강수아', null, null],
  ['조예준', 'A중', '중1'],
  ['윤지우', 'C중', '중1'],
  ['장시우', 'A중', '중2'],
  ['임하린', 'B중', '중1'],
  ['한주원', 'A중', '중1'],
  ['오서윤', 'C중', '중2'],
  ['서지안', 'A중', '중1'],
  ['신유준', 'B중', '중1'],
  ['권채원', 'A중', '중1'],
  ['황은우', 'C중', '중1'],
  ['안다은', 'A중', '중2'],
  ['송건우', 'B중', '중1'],
] as const

export const STUDENT_MOCK = {
  /** 명단 첫 학생(학생 목 세션 김민준과 같은 id) */
  firstId: 301,
  /** 이미 퇴원한 학생(지금 반 없음) */
  inactiveName: '문하준',
  /** 퇴원 시각·퇴원시킨 사람을 모르는 옛 퇴원생 */
  unknownWithdrawnName: '백승호',
  /** 재원이지만 지금 반이 없는 학생(되살린 뒤 반에 넣지 않은 상태) */
  noClassName: '문서아',
  /** 이 이름으로 만들면 서버가 400 VALIDATION(칸 오류)을 낸다 */
  invalidName: '오류',
  /** 학원에서 이미 쓰는 개인 코드(학생 목 세션의 코드) — 지정하면 409 PERSONAL_CODE_TAKEN */
  takenCode: '3817',
  /** 반 카드 보기에서 번호를 다시 볼 수 없는 학생(personalCode null). 강수아는 코드가 없어서 null */
  cardMissingName: '이서연',
  /** 반 카드 보기에서 명단 첫 학생(김민준)의 번호 */
  firstCardCode: '1000',
}

export function resetStudentMock() {
  codeCursor = 0
  usedCodes = new Set(['3817'])
  // 다시 볼 번호는 1000번대(재발급 목 번호 5092 + 37k와 겹치지 않게). 이서연(1번)·강수아(5번)는 없음
  viewCodes.clear()
  ROSTER_12.forEach((_, i) => {
    if (i === 1 || i === 5) return
    const code = String(1000 + i * 53)
    viewCodes.set(STUDENT_MOCK.firstId + i, code)
    usedCodes.add(code)
  })
  students = ROSTER_12.map(([name, school, grade], i) => ({
    id: STUDENT_MOCK.firstId + i,
    classId: 12,
    name,
    school,
    grade,
    status: 'active' as const,
    // 강수아(5번)는 개인 코드가 없는 학생(BE #27 codeIssuedAt null)
    codeIssuedAt: i === 5 ? null : '2026-11-02T01:00:00Z',
    lastLoginAt: i % 3 === 2 ? null : '2026-11-06T09:00:00Z',
  }))
  students.push(
    {
      id: 330,
      classId: null,
      name: STUDENT_MOCK.inactiveName,
      school: 'A중',
      grade: '중1',
      status: 'inactive',
      codeIssuedAt: '2026-11-02T01:00:00Z',
      lastLoginAt: null,
    },
    {
      id: 332,
      classId: null,
      name: STUDENT_MOCK.unknownWithdrawnName,
      school: null,
      grade: null,
      status: 'inactive',
      codeIssuedAt: null,
      lastLoginAt: null,
    },
    {
      id: 331,
      classId: null,
      name: STUDENT_MOCK.noClassName,
      school: 'B중',
      grade: '중2',
      status: 'active',
      codeIssuedAt: '2026-11-02T01:00:00Z',
      lastLoginAt: null,
    },
  )
  withdrawals.clear()
  withdrawals.set(330, { at: '2026-12-15T15:30:00Z', byId: ADMIN_MOCK.teacherId })
  syncStudentCounts()
}

/** 반의 학생 수 = 그 반의 활성 학생 */
function syncStudentCounts() {
  for (const c of classes) {
    c.studentCount = students.filter((s) => s.classId === c.id && s.status === 'active').length
  }
}

/** 학원 안에서 겹치지 않는 4자리 */
function newPersonalCode(): string {
  let code: string
  do {
    codeCursor += 1
    code = String((5092 + codeCursor * 37) % 10000).padStart(4, '0')
  } while (usedCodes.has(code))
  usedCodes.add(code)
  return code
}

/** 발급한 번호를 다시 보기용으로 기억한다(서버는 암호문 저장) */
function remember(studentId: number, code: string): string {
  viewCodes.set(studentId, code)
  return code
}

/** 반 카드 조회(관리자 5.2·교사 4.11) — 지금 이 반 학생만, 이름 순 → 같으면 id 순 */
export function mockPersonalCodeCards(classId: number): Schemas['PersonalCodeCardItem'][] {
  return students
    .filter((s) => s.classId === classId && s.status === 'active')
    .sort((a, b) => (a.name === b.name ? a.id - b.id : a.name < b.name ? -1 : 1))
    .map((s) => ({ id: s.id, name: s.name, personalCode: viewCodes.get(s.id) ?? null }))
}

/** 응답에는 반 id가 없다 */
function studentView(row: StudentRow): Student {
  const student: Partial<StudentRow> = { ...row }
  delete student.classId
  return student as Student
}

/** 교사 목(teacherData)이 읽는 운영 중인 반 — 관리자 화면에서 바꾼 것이 교사 화면에도 보이게 */
export function mockActiveClasses(): readonly Class[] {
  return classes.filter((c) => c.status === 'active')
}

/** 교사 목이 읽는 반의 재원 학생(id 순) */
export function mockActiveStudents(classId: number) {
  return students
    .filter((s) => s.classId === classId && s.status === 'active')
    .sort((a, b) => a.id - b.id)
    .map(({ id, name, school, grade }) => ({ id, name, school, grade }))
}

/** 교사 목이 읽는 학생 한 명(반 id·마지막 로그인 포함). 없으면 undefined */
export function mockStudent(studentId: number) {
  const row = students.find((s) => s.id === studentId)
  return row === undefined ? undefined : { ...row }
}

/** 지정 개인 코드(ADR 0050)의 판정 — 숫자 4자리 문자열만, 학원에서 한 번이라도 쓴 번호(퇴원생·자기 번호 포함)는 taken */
export function mockChosenCode(code: string): 'invalid' | 'taken' | 'ok' {
  if (!/^[0-9]{4}$/.test(code)) return 'invalid'
  return usedCodes.has(code) ? 'taken' : 'ok'
}

/**
 * 교사 목의 개인 코드 재발급(4.8) — 관리자 재발급과 같은 코드 규칙(학원 안에서 겹치지 않음).
 * chosen이 있으면 그 번호(판정은 부르는 쪽이 mockChosenCode로 먼저)
 */
export function mockRegeneratePersonalCode(studentId: number, chosen?: string): string | undefined {
  const row = students.find((s) => s.id === studentId)
  if (row === undefined) return undefined
  row.codeIssuedAt = '2026-12-19T11:00:00Z'
  if (chosen === undefined) return remember(studentId, newPersonalCode())
  usedCodes.add(chosen)
  return remember(studentId, chosen)
}

// 학생 선언 뒤에 불러야 한다(resetStudentMock이 위 let을 쓴다)
resetAdminMock()

/** 반의 담당 교사와 교사의 담당 반을 서로 맞춘다 */
function syncTeachersOfClasses() {
  for (const c of classes) {
    c.teachers = teachers
      .filter((t) => t.classIds.includes(c.id))
      .map((t) => ({ id: t.id, name: t.name }))
      .sort((a, b) => a.id - b.id)
  }
}

function newAccessCode(): string {
  codeSeq += 1
  return `N${String(codeSeq).padStart(3, '0')}K7QX`.slice(0, 8)
}

const ids = (value: unknown) =>
  Array.isArray(value) ? value.filter((v): v is number => typeof v === 'number') : []

// ── 명단 가져오기(BE #67, ADR 0036) ──
// 형식 위반(개수·이름 길이·반 고르기)은 400 VALIDATION, 그 밖은 check 200 목록. 만들기는 같은 검사의 첫 오류 하나를
// 고정 문구로 돌려준다. dev:mock에서 실패·지연을 보려면 화면 주소에 ?roster=400|500|offline|slow

export const ROSTER_MOCK = {
  /** 비활성 교사(새 반 교사로 고르면 NOT_FOUND) */
  inactiveTeacherId: 22,
  /** 사용 기간이 끝난 권(LICENSE_INACTIVE) */
  expiredBook: 'L1-B1',
  slowMs: 4500,
}

const ROSTER_RECHECK = '명단을 다시 검사해 주세요'
const ROSTER_STATUS: Record<string, number> = {
  VALIDATION: 400,
  NOT_FOUND: 404,
  CLASS_NOT_ACTIVE: 409,
  LICENSE_INACTIVE: 403,
  LICENSE_SEATS_FULL: 409,
}

type Issue = Schemas['RosterImportIssue']
type RosterItem = { existingClassId?: unknown; newClass?: unknown; students?: unknown }

function rosterScenario(): string {
  if (typeof location === 'undefined') return ''
  return new URLSearchParams(location.search).get('roster') ?? ''
}

const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')
const rosterItems = (body: Record<string, unknown>): RosterItem[] =>
  Array.isArray(body.classes) ? (body.classes as RosterItem[]) : []
const rosterStudents = (item: RosterItem): Record<string, unknown>[] =>
  Array.isArray(item.students) ? (item.students as Record<string, unknown>[]) : []

function checkRosterBody(
  body: Record<string, unknown>,
): { format: Array<{ field: string; message: string }> } | Schemas['RosterImportCheckResponse'] {
  const items = rosterItems(body)
  const format: Array<{ field: string; message: string }> = []
  if (items.length === 0 || items.length > 30)
    format.push({ field: 'classes', message: '반은 1~30개' })
  let total = 0
  items.forEach((item, i) => {
    const list = rosterStudents(item)
    total += list.length
    if ((item.existingClassId === undefined) === (item.newClass === undefined))
      format.push({ field: `classes[${i}]`, message: '기존 반과 새 반 중 하나만 골라 주세요' })
    if (list.length === 0 || list.length > 50)
      format.push({ field: `classes[${i}].students`, message: '학생은 반마다 1~50명' })
    list.forEach((s, j) => {
      const name = text(s.name)
      if (name === '' || name.length > 30)
        format.push({ field: `classes[${i}].students[${j}].name`, message: '이름이 비어 있음' })
    })
  })
  if (total > 500) format.push({ field: 'classes', message: '학생은 한 번에 500명까지' })
  if (format.length > 0) return { format }

  const errors: Issue[] = []
  const warnings: Issue[] = []
  const seen = new Map<string, string>()
  const newNames = new Set<string>()
  items.forEach((item, i) => {
    let className = ''
    if (item.existingClassId !== undefined) {
      const found = classes.find((c) => c.id === item.existingClassId)
      if (!found) {
        errors.push({
          code: 'NOT_FOUND',
          field: `classes[${i}].existingClassId`,
          message: '반을 찾을 수 없어요',
        })
      } else if (found.status !== 'active') {
        errors.push({
          code: 'CLASS_NOT_ACTIVE',
          field: `classes[${i}].existingClassId`,
          message: '운영 중인 반이 아니에요',
        })
      }
      className = found?.name ?? ''
    } else {
      const nc = (item.newClass ?? {}) as Record<string, unknown>
      className = text(nc.name)
      const at = (part: string) => `classes[${i}].newClass.${part}`
      if (className === '' || className.length > 50)
        errors.push({ code: 'VALIDATION', field: at('name'), message: '반 이름은 1~50자' })
      const bookCode = text(nc.bookCode)
      if (!LEVEL_SEASON[bookCode]) {
        errors.push({ code: 'VALIDATION', field: at('bookCode'), message: '없는 권이에요' })
      } else if (licenses.licenseEnforced && bookCode === ROSTER_MOCK.expiredBook) {
        errors.push({
          code: 'LICENSE_INACTIVE',
          field: at('bookCode'),
          message: '이 권은 사용 기간이 아니에요',
        })
      }
      const start = startLessonOf(nc.startLessonNumber, bookCode)
      if (LEVEL_SEASON[bookCode] && typeof start === 'string')
        errors.push({ code: 'VALIDATION', field: at('startLessonNumber'), message: start })
      if (ids(nc.weekdays).length === 0)
        errors.push({
          code: 'VALIDATION',
          field: at('weekdays'),
          message: '수업 요일을 하나 이상 골라 주세요',
        })
      const teacherOk = ids(nc.teacherIds).every((id) =>
        teachers.some((t) => t.id === id && t.status === 'active'),
      )
      if (!teacherOk)
        errors.push({ code: 'NOT_FOUND', field: at('teacherIds'), message: '활성 교사가 아니에요' })
      const key = className.replace(/\s+/g, '').toLowerCase()
      if (
        classes.some(
          (c) => c.status === 'active' && c.name.replace(/\s+/g, '').toLowerCase() === key,
        )
      ) {
        warnings.push({
          code: 'SAME_NAME_CLASS',
          field: `classes[${i}]`,
          message: `같은 이름의 반 '${className}'이 이미 있어요(진행 중)`,
        })
      } else if (newNames.has(key)) {
        warnings.push({
          code: 'SAME_NAME_CLASS',
          field: `classes[${i}]`,
          message: `이 명단에 반 '${className}'이 두 번 있어요`,
        })
      }
      newNames.add(key)
    }
    rosterStudents(item).forEach((s, j) => {
      const name = text(s.name)
      const field = `classes[${i}].students[${j}].name`
      const person = [name, text(s.school), text(s.grade)].join('|')
      const before = seen.get(person)
      if (before !== undefined) {
        errors.push({
          code: 'VALIDATION',
          field,
          message: `${name}이(가) ${before}과(와) ${className}에 모두 있어요. 한 반만 남겨 주세요`,
        })
      }
      seen.set(person, className)
      const same = students.find(
        (st) => st.status === 'active' && st.name.toLowerCase() === name.toLowerCase(),
      )
      if (same) {
        const sameClass = classes.find((c) => c.id === same.classId)?.name ?? ''
        warnings.push({
          code: 'SAME_NAME_STUDENT',
          field,
          message: `같은 이름의 학생 '${name}'이 이미 있어요(${sameClass})`,
        })
      }
    })
  })
  return { errors, warnings }
}

function createRosterFromBody(body: Record<string, unknown>): Schemas['RosterImportResponse'] {
  let createdClasses = 0
  let createdStudents = 0
  const result = rosterItems(body).map((item) => {
    let klass = classes.find((c) => c.id === item.existingClassId)
    const created = klass === undefined
    if (klass === undefined) {
      const nc = (item.newClass ?? {}) as Record<string, unknown>
      const bookCode = text(nc.bookCode)
      const book = LEVEL_SEASON[bookCode] ?? { level: 'L2', season: '겨울' as const }
      klass = {
        id: nextId++,
        name: text(nc.name),
        bookCode,
        levelCode: book.level,
        level: LEVELS[book.level],
        season: book.season,
        startDate: text(nc.startDate),
        startLessonNumber: Number(startLessonOf(nc.startLessonNumber, bookCode)) || 1,
        weekdays: ids(nc.weekdays).sort((a, b) => a - b),
        accessCode: newAccessCode(),
        codeIssuedAt: '2026-11-24T10:00:00Z',
        allowFutureLessons: false,
        status: 'active',
        teachers: [],
        studentCount: 0,
      }
      classes.push(klass)
      for (const id of ids(nc.teacherIds)) {
        const teacher = teachers.find((t) => t.id === id)
        if (teacher) teacher.classIds = [...teacher.classIds, klass.id].sort((a, b) => a - b)
      }
      createdClasses += 1
    }
    const classId = klass.id
    const made = rosterStudents(item).map((s) => {
      const row: StudentRow = {
        id: nextId++,
        classId,
        name: text(s.name),
        school: text(s.school) || null,
        grade: text(s.grade) || null,
        status: 'active',
        codeIssuedAt: '2026-11-24T10:00:00Z',
        lastLoginAt: null,
      }
      students.push(row)
      createdStudents += 1
      return { id: row.id, name: row.name, personalCode: remember(row.id, newPersonalCode()) }
    })
    return {
      classId,
      created,
      name: klass.name,
      accessCode: klass.accessCode,
      levelCode: klass.levelCode,
      level: klass.level,
      season: klass.season,
      students: made,
    }
  })
  syncTeachersOfClasses()
  syncStudentCounts()
  return { classes: result, createdClasses, createdStudents }
}

export function adminHandlers({ problem, readJson, currentUser }: Helpers): AnyHandler[] {
  const adminOnly = (request: Request) => {
    const user = currentUser()
    if (!user) return problem(request, 401, 'UNAUTHORIZED', '다시 로그인해 주세요')
    // 운영자(superadmin)도 403 — 학원이 없어 학원 화면 API를 쓰지 않는다(BE #48)
    if (user.role !== 'admin') return problem(request, 403, 'FORBIDDEN', '권한이 없습니다')
    return undefined
  }
  // 반·학생 관리 경로는 교사에게도 열린다(BE #165, ADR 0056) — 교사는 담당 반만, 그 밖의 반·학생은 404
  type Scope = { role: 'admin' } | { role: 'teacher'; classIds: number[] }
  const manageScope = (request: Request): Scope | Response => {
    const user = currentUser()
    if (!user) return problem(request, 401, 'UNAUTHORIZED', '다시 로그인해 주세요')
    if (user.role === 'admin') return { role: 'admin' }
    if (user.role !== 'teacher') return problem(request, 403, 'FORBIDDEN', '권한이 없습니다')
    return { role: 'teacher', classIds: teachers.find((t) => t.id === user.id)?.classIds ?? [] }
  }
  /** 관리자는 학원 전체(반 없는 학생 포함), 교사는 담당 반에 지금 있는 것만 */
  const inScope = (scope: Scope, classId: number | null) =>
    scope.role === 'admin' || (classId !== null && scope.classIds.includes(classId))
  /** 평문 개인 코드가 나가는 경로(등록·카드·여러 명 재발급) — 교사는 진행 중 담당 반만 */
  const codesAllowed = (scope: Scope, klass: Class) =>
    scope.role === 'admin' || klass.status === 'active'
  const notFoundClass = (request: Request) =>
    problem(request, 404, 'NOT_FOUND', '반을 찾을 수 없어요')
  const notFoundStudent = (request: Request) =>
    problem(request, 404, 'NOT_FOUND', '학생을 찾을 수 없어요')
  const validation = (request: Request, errors: Array<{ field: string; message: string }>) =>
    problem(request, 400, 'VALIDATION', '입력값을 확인해 주세요', { errors })

  return [
    // 7.5 교재 사용권(관리자만, 보기만)
    http.get('*/api/v1/admin/licenses', async ({ request }) => {
      await delay()
      return adminOnly(request) ?? HttpResponse.json(licenses)
    }),

    // 고르기 목록(BE #165) — 교사·관리자 모두, 학원 전체
    http.get('*/api/v1/admin/teachers/options', async ({ request }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const items = teachers
        .filter((t) => t.status === 'active')
        .map((t) => ({ id: t.id, name: t.name }))
      return HttpResponse.json<Schemas['TeacherOptionsResponse']>({ items })
    }),

    // 권의 회차 목록(BE #178) — 교사·관리자만, 사용권은 보지 않는다. 권 코드는 대소문자 무관
    http.get('*/api/v1/content/books/:bookCode/lessons', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const bookCode = String(params.bookCode).toUpperCase()
      if (LEVEL_SEASON[bookCode] === undefined)
        return problem(request, 404, 'NOT_FOUND', '권을 찾을 수 없어요')
      const items = mockBookLessons(bookCode)
      return HttpResponse.json<Schemas['BookLessonListResponse']>({ items, total: items.length })
    }),

    http.get('*/api/v1/admin/classes/options', async ({ request }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const items = classes
        .filter((c) => c.status === 'active')
        .map((c) => ({ id: c.id, name: c.name, level: c.level, season: c.season }))
      return HttpResponse.json<Schemas['ClassOptionsResponse']>({ items })
    }),

    http.get('*/api/v1/admin/teachers', async ({ request }) => {
      await delay()
      return (
        adminOnly(request) ??
        HttpResponse.json<Schemas['TeacherListResponse']>({
          items: teachers,
          total: teachers.length,
        })
      )
    }),

    http.post('*/api/v1/admin/teachers', async ({ request }) => {
      const denied = adminOnly(request)
      if (denied) return denied
      const body = await readJson(request)
      const name = String(body.name ?? '').trim()
      const loginId = String(body.loginId ?? '')
        .trim()
        .toLowerCase()
      const password = String(body.password ?? '')
      const errors = []
      if (name === '') errors.push({ field: 'name', message: '이름을 입력해 주세요' })
      if (!/^[a-z0-9._-]{3,30}$/.test(loginId))
        errors.push({ field: 'loginId', message: '아이디는 영문·숫자·. _ - 3~30자' })
      if (password.length < 8) errors.push({ field: 'password', message: '비밀번호는 8자 이상' })
      if (errors.length > 0) return validation(request, errors)
      if (teachers.some((t) => t.loginId === loginId))
        return problem(request, 409, 'LOGIN_ID_TAKEN', '이미 사용 중인 아이디예요')
      const teacher: Teacher = {
        id: nextId++,
        name,
        loginId,
        role: body.role === 'admin' ? 'admin' : 'teacher',
        status: 'active',
        classIds: ids(body.classIds).sort((a, b) => a - b),
        lastLoginAt: null,
      }
      teachers.push(teacher)
      syncTeachersOfClasses()
      return HttpResponse.json(teacher, { status: 201 })
    }),

    http.patch('*/api/v1/admin/teachers/:id', async ({ request, params }) => {
      const denied = adminOnly(request)
      if (denied) return denied
      const teacher = teachers.find((t) => t.id === Number(params.id))
      if (!teacher) return problem(request, 404, 'NOT_FOUND', '교사를 찾을 수 없어요')
      const body = await readJson(request)
      if (body.status === 'inactive' && teacher.id === currentUser()?.id)
        return problem(request, 409, 'SELF_CHANGE_NOT_ALLOWED', '자기 계정은 비활성화할 수 없어요')
      if (typeof body.password === 'string' && body.password.length < 8)
        return validation(request, [{ field: 'password', message: '비밀번호는 8자 이상' }])
      if (typeof body.name === 'string') teacher.name = body.name.trim()
      if (body.status === 'active' || body.status === 'inactive') teacher.status = body.status
      if (Array.isArray(body.classIds)) teacher.classIds = ids(body.classIds).sort((a, b) => a - b)
      syncTeachersOfClasses()
      return HttpResponse.json(teacher)
    }),

    http.get('*/api/v1/admin/classes', async ({ request }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      // 교사는 담당 반만(끝난 반 포함)
      const items = classes.filter((c) => inScope(scope, c.id))
      return HttpResponse.json<Schemas['ClassListResponse']>({ items, total: items.length })
    }),

    // 반 순서 저장(BE #180) — 관리자만. 배열 순서가 곧 화면 순서(교사 반 목록·반 관리가 같이 따른다).
    // 보낸 반을 순서대로 앞에, 빠진 반은 그 뒤에 기존 순서대로. 없는 반이 섞이면 404(아무것도 안 바뀜)
    http.put('*/api/v1/admin/classes/order', async ({ request }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      if (scope.role !== 'admin') return problem(request, 403, 'FORBIDDEN', '권한이 없습니다')
      const body = await readJson(request)
      const order = ids(body.classIds)
      if (order.length === 0 || new Set(order).size !== order.length)
        return validation(request, [{ field: 'classIds', message: '반을 한 번씩만 보내 주세요' }])
      if (order.some((id) => !classes.some((c) => c.id === id))) return notFoundClass(request)
      const sent = order.map((id) => classes.find((c) => c.id === id) as Class)
      classes = [...sent, ...classes.filter((c) => !order.includes(c.id))]
      return new HttpResponse(null, { status: 204 })
    }),

    http.get('*/api/v1/admin/classes/:id', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const found = classes.find((c) => c.id === Number(params.id) && inScope(scope, c.id))
      return found
        ? HttpResponse.json(found)
        : problem(request, 404, 'NOT_FOUND', '반을 찾을 수 없어요')
    }),

    http.post('*/api/v1/admin/classes', async ({ request }) => {
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const body = await readJson(request)
      const name = String(body.name ?? '').trim()
      const book = LEVEL_SEASON[String(body.bookCode ?? '')]
      const weekdays = ids(body.weekdays)
      const errors = []
      if (name === '' || name.length > 50)
        errors.push({ field: 'name', message: '반 이름은 1~50자' })
      if (!book) errors.push({ field: 'bookCode', message: '없는 권이에요' })
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.startDate ?? '')))
        errors.push({ field: 'startDate', message: '개강일을 입력해 주세요' })
      if (weekdays.length === 0)
        errors.push({ field: 'weekdays', message: '수업 요일을 하나 이상 골라 주세요' })
      const start = startLessonOf(body.startLessonNumber, String(body.bookCode ?? ''))
      if (book && typeof start === 'string')
        errors.push({ field: 'startLessonNumber', message: start })
      if (errors.length > 0 || !book || typeof start === 'string')
        return validation(request, errors)
      const created: Class = {
        id: nextId++,
        name,
        bookCode: String(body.bookCode),
        levelCode: book.level,
        level: LEVELS[book.level],
        season: book.season,
        startDate: String(body.startDate),
        startLessonNumber: start,
        weekdays: [...weekdays].sort((a, b) => a - b),
        accessCode: newAccessCode(),
        codeIssuedAt: '2026-11-06T10:00:00Z',
        allowFutureLessons: false,
        status: 'active',
        teachers: [],
        studentCount: 0,
      }
      classes.push(created)
      // 교사가 만든 반은 요청에 없어도 자기를 담당으로(BE #165)
      const self = scope.role === 'teacher' ? [currentUser()?.id ?? 0] : []
      for (const id of new Set([...ids(body.teacherIds), ...self])) {
        const teacher = teachers.find((t) => t.id === id)
        if (teacher) teacher.classIds = [...teacher.classIds, created.id].sort((a, b) => a - b)
      }
      syncTeachersOfClasses()
      return HttpResponse.json(created, { status: 201 })
    }),

    http.patch('*/api/v1/admin/classes/:id', async ({ request, params }) => {
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const found = classes.find((c) => c.id === Number(params.id) && inScope(scope, c.id))
      if (!found) return notFoundClass(request)
      const body = await readJson(request)
      if (typeof body.name === 'string') {
        const name = body.name.trim()
        if (name === '')
          return validation(request, [{ field: 'name', message: '반 이름은 1~50자' }])
        found.name = name
      }
      if (body.status === 'active' || body.status === 'finished' || body.status === 'archived')
        found.status = body.status
      if (typeof body.allowFutureLessons === 'boolean')
        found.allowFutureLessons = body.allowFutureLessons
      if (Array.isArray(body.teacherIds)) {
        const next = ids(body.teacherIds)
        for (const teacher of teachers) {
          const has = teacher.classIds.includes(found.id)
          if (next.includes(teacher.id) && !has)
            teacher.classIds = [...teacher.classIds, found.id].sort((a, b) => a - b)
          if (!next.includes(teacher.id) && has)
            teacher.classIds = teacher.classIds.filter((id) => id !== found.id)
        }
      }
      syncTeachersOfClasses()
      return HttpResponse.json(found)
    }),

    // 수업 요일 변경(BE #182). 목은 요일 값만 바꾼다 — 진도표를 다시 놓는 것은 서버 일이고 교사 목의 진도표는 따로 있다
    http.put('*/api/v1/admin/classes/:id/weekdays', async ({ request, params }) => {
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const found = classes.find((c) => c.id === Number(params.id) && inScope(scope, c.id))
      if (!found) return notFoundClass(request)
      const body = await readJson(request)
      const weekdays = ids(body.weekdays)
      const fromDate = String(body.fromDate ?? '')
      if (weekdays.length === 0)
        return validation(request, [
          { field: 'weekdays', message: '수업 요일을 하나 이상 골라 주세요' },
        ])
      const outOfRange = weekdays.findIndex((d) => !Number.isInteger(d) || d < 1 || d > 7)
      if (outOfRange !== -1)
        return validation(request, [
          { field: `weekdays[${outOfRange}]`, message: '요일은 1(월)~7(일)' },
        ])
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate))
        return validation(request, [{ field: 'fromDate', message: '기준 날짜를 입력해 주세요' }])
      if (fromDate < found.startDate)
        return validation(request, [
          {
            field: 'fromDate',
            message: `기준 날짜는 반 시작일(${found.startDate})보다 앞일 수 없어요`,
          },
        ])
      found.weekdays = [...new Set(weekdays)].sort((a, b) => a - b)
      return HttpResponse.json(found)
    }),

    http.post('*/api/v1/admin/classes/:id/access-code/regenerate', async ({ request, params }) => {
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const found = classes.find((c) => c.id === Number(params.id) && inScope(scope, c.id))
      if (!found) return notFoundClass(request)
      found.accessCode = newAccessCode()
      found.codeIssuedAt = '2026-11-06T11:30:00Z'
      return HttpResponse.json<Schemas['AccessCodeResponse']>({
        accessCode: found.accessCode,
        codeIssuedAt: found.codeIssuedAt,
      })
    }),

    // ── 학생(§5.2) ──

    http.get('*/api/v1/admin/classes/:id/students', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const classId = Number(params.id)
      if (!classes.some((c) => c.id === classId && inScope(scope, c.id)))
        return notFoundClass(request)
      // 서버(BE #30)와 같게: 지금 이 반 학생만(퇴원생 빠짐), 이름 순 → 같으면 id 순
      const items = students
        .filter((s) => s.classId === classId && s.status === 'active')
        .sort((a, b) => (a.name === b.name ? a.id - b.id : a.name < b.name ? -1 : 1))
        .map(studentView)
      return HttpResponse.json<Schemas['StudentListResponse']>({
        items,
        total: items.length,
      })
    }),

    http.post('*/api/v1/admin/classes/:id/students', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const classId = Number(params.id)
      const target = classes.find((c) => c.id === classId && inScope(scope, c.id))
      if (!target || !codesAllowed(scope, target)) return notFoundClass(request)
      const body = await readJson(request)
      const list = Array.isArray(body.students) ? (body.students as Record<string, unknown>[]) : []
      if (list.length === 0 || list.length > 50)
        return validation(request, [{ field: 'students', message: '학생은 1~50명' }])
      // 지정 개인 코드(ADR 0050): 없거나 ""이면 무작위. 오류 순서는 서버와 같게 400(형식·같은 요청 중복) → 409
      const chosen = list.map((item) =>
        typeof item.personalCode === 'string' && item.personalCode !== ''
          ? item.personalCode
          : undefined,
      )
      const errors: Array<{ field: string; message: string }> = []
      list.forEach((item, i) => {
        const name = String(item.name ?? '').trim()
        if (name === '' || name.length > 30 || name === STUDENT_MOCK.invalidName)
          errors.push({ field: `students[${i}].name`, message: '이름은 1~30자' })
        const code = chosen[i]
        if (code === undefined) return
        if (mockChosenCode(code) === 'invalid')
          errors.push({ field: `students[${i}].personalCode`, message: '숫자 4자리' })
        else if (chosen.indexOf(code) < i)
          errors.push({
            field: `students[${i}].personalCode`,
            message: '같은 번호가 이 목록에 있습니다',
          })
      })
      if (errors.length > 0) return validation(request, errors)
      const taken = chosen.flatMap((code, i) =>
        code !== undefined && mockChosenCode(code) === 'taken' ? [i] : [],
      )
      if (taken.length > 0)
        return problem(request, 409, 'PERSONAL_CODE_TAKEN', '이미 쓰는 개인 코드예요', {
          indexes: taken,
        })
      const created = list.map((item, i) => {
        const student: StudentRow = {
          id: nextId++,
          classId,
          name: String(item.name).trim(),
          school: typeof item.school === 'string' && item.school.trim() ? item.school.trim() : null,
          grade: typeof item.grade === 'string' && item.grade.trim() ? item.grade.trim() : null,
          status: 'active',
          codeIssuedAt: '2026-11-07T02:00:00Z',
          lastLoginAt: null,
        }
        students.push(student)
        const code = chosen[i]
        if (code !== undefined) usedCodes.add(code)
        return {
          id: student.id,
          name: student.name,
          personalCode: remember(student.id, code ?? newPersonalCode()),
        }
      })
      syncStudentCounts()
      return HttpResponse.json<Schemas['StudentCreatedResponse']>({ created }, { status: 201 })
    }),

    http.post(
      '*/api/v1/admin/classes/:id/students/personal-codes/regenerate',
      async ({ request, params }) => {
        await delay()
        const scope = manageScope(request)
        if (scope instanceof Response) return scope
        const classId = Number(params.id)
        const target = classes.find((c) => c.id === classId && inScope(scope, c.id))
        if (!target || !codesAllowed(scope, target)) return notFoundClass(request)
        const body = await readJson(request)
        const wanted = ids(body.studentIds)
        const targets = students.filter((s) => s.classId === classId && wanted.includes(s.id))
        if (wanted.length === 0 || targets.length !== wanted.length)
          return validation(request, [{ field: 'studentIds', message: '이 반 학생을 골라 주세요' }])
        const items = targets.map((s) => {
          s.codeIssuedAt = '2026-11-07T03:00:00Z'
          return { id: s.id, name: s.name, personalCode: remember(s.id, newPersonalCode()) }
        })
        return HttpResponse.json<Schemas['PersonalCodesResponse']>({ items })
      },
    ),

    // 반 카드 보기(5.2, BE #158) — 학원 안 반이면 상태 무관. 응답은 no-store
    http.get('*/api/v1/admin/classes/:id/students/personal-codes', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const classId = Number(params.id)
      const target = classes.find((c) => c.id === classId && inScope(scope, c.id))
      if (!target || !codesAllowed(scope, target)) return notFoundClass(request)
      return HttpResponse.json<Schemas['PersonalCodeCardsResponse']>(
        { items: mockPersonalCodeCards(classId) },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }),

    http.patch('*/api/v1/admin/students/:id', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const student = students.find((s) => s.id === Number(params.id))
      if (!student || !inScope(scope, student.classId)) return notFoundStudent(request)
      const body = await readJson(request)
      // 되살리기는 관리자만(교사 404)
      if (scope.role === 'teacher' && body.status === 'active' && student.status !== 'active')
        return notFoundStudent(request)
      // 빠진 칸은 그대로, 학교·학년 ""은 지움. 이름은 앞뒤 공백을 지우고 1~30자(공백만은 거부). 빈 본문은 400
      const has = (key: string) => typeof body[key] === 'string'
      if (!has('name') && !has('school') && !has('grade') && !has('status'))
        return problem(request, 400, 'VALIDATION', '바꿀 값을 보내 주세요')
      const errors: Array<{ field: string; message: string }> = []
      if (has('name') && (text(body.name) === '' || text(body.name) === STUDENT_MOCK.invalidName))
        errors.push({ field: 'name', message: '이름을 입력해 주세요' })
      else if (text(body.name).length > 30) errors.push({ field: 'name', message: '이름은 1~30자' })
      if (text(body.school).length > 50)
        errors.push({ field: 'school', message: '학교는 50자 이하' })
      if (text(body.grade).length > 10) errors.push({ field: 'grade', message: '학년은 10자 이하' })
      if (errors.length > 0) return validation(request, errors)
      if (has('name')) student.name = text(body.name)
      if (has('school')) student.school = text(body.school) || null
      if (has('grade')) student.grade = text(body.grade) || null
      // 퇴원하면 반 소속을 모두 끝낸다. 되살리기는 상태만(반은 이동으로 — 백엔드 결정 G·L)
      // 이미 퇴원이면 처음 시각·사람을 그대로 둔다(ADR 0057)
      if (body.status === 'inactive' && student.status === 'active') {
        student.classId = null
        withdrawals.set(student.id, {
          at: `${new Date().toISOString().slice(0, 19)}Z`,
          byId: currentUser()?.id ?? 0,
        })
      }
      if (body.status === 'active') withdrawals.delete(student.id)
      if (body.status === 'active' || body.status === 'inactive') student.status = body.status
      syncStudentCounts()
      return HttpResponse.json(studentView(student))
    }),

    // 퇴원생 목록(BE #167) — 관리자만, 퇴원 최근 순, 같은 시각은 id 역순, 시각 모름은 맨 뒤
    http.get('*/api/v1/admin/students/withdrawn', async ({ request }) => {
      await delay()
      const denied = adminOnly(request)
      if (denied) return denied
      const query = new URL(request.url).searchParams
      const page = Number(query.get('page') ?? 0)
      const size = Number(query.get('size') ?? 50)
      const all = students
        .filter((s) => s.status === 'inactive')
        .map((s): Schemas['WithdrawnStudentItem'] => {
          const record = withdrawals.get(s.id)
          const actor = teachers.find((t) => t.id === record?.byId)
          return {
            id: s.id,
            name: s.name,
            school: s.school,
            grade: s.grade,
            withdrawnAt: record?.at ?? null,
            withdrawnBy: actor ? { id: actor.id, name: actor.name } : null,
          }
        })
        .sort((a, b) => {
          if (a.withdrawnAt === b.withdrawnAt) return b.id - a.id
          return (a.withdrawnAt ?? '') < (b.withdrawnAt ?? '') ? 1 : -1
        })
      return HttpResponse.json<Schemas['WithdrawnStudentsResponse']>({
        total: all.length,
        items: all.slice(page * size, (page + 1) * size),
      })
    }),

    // 학원 전체 이름 찾기(5.2, 결정 E) — 퇴원 포함, 이름 순, 최대 50명. class = 지금 반, 없으면 null
    http.post('*/api/v1/admin/students/search', async ({ request }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const body = await readJson(request)
      const name = typeof body.name === 'string' ? body.name.trim() : ''
      if (name === '' || name.length > 30)
        return validation(request, [{ field: 'name', message: '이름은 1~30자' }])
      const items = students
        // 교사는 담당 반의 지금 소속만(퇴원·다른 반 학생은 안 보임, ADR 0056)
        .filter((s) => s.name.includes(name))
        .filter(
          (s) => scope.role === 'admin' || (s.status === 'active' && inScope(scope, s.classId)),
        )
        .sort((a, b) => (a.name === b.name ? a.id - b.id : a.name < b.name ? -1 : 1))
        .slice(0, 50)
        .map((s): Schemas['StudentSearchItem'] => {
          const klass = classes.find((c) => c.id === s.classId)
          return {
            id: s.id,
            name: s.name,
            school: s.school,
            grade: s.grade,
            status: s.status,
            class: klass ? { id: klass.id, name: klass.name } : null,
          }
        })
      return HttpResponse.json<Schemas['StudentSearchResponse']>({ items })
    }),

    http.post('*/api/v1/admin/students/:id/move', async ({ request, params }) => {
      await delay()
      const scope = manageScope(request)
      if (scope instanceof Response) return scope
      const student = students.find((s) => s.id === Number(params.id))
      // 담당 아닌 학생 404가 퇴원 409보다 먼저(상태를 드러내지 않음). 옮길 반은 학원 전체
      if (!student || !inScope(scope, student.classId)) return notFoundStudent(request)
      if (student.status !== 'active')
        return problem(request, 409, 'STUDENT_INACTIVE', '퇴원한 학생은 먼저 되살려 주세요')
      const body = await readJson(request)
      const target = classes.find((c) => c.id === body.toClassId)
      if (!target) return problem(request, 404, 'NOT_FOUND', '반을 찾을 수 없어요')
      if (target.status !== 'active')
        return problem(request, 409, 'CLASS_NOT_ACTIVE', '진행 중인 반이 아니에요')
      if (target.id === student.classId)
        return problem(request, 409, 'ALREADY_IN_CLASS', '이미 그 반에 있어요')
      student.classId = target.id
      syncStudentCounts()
      return HttpResponse.json(studentView(student))
    }),

    // ── 명단 가져오기(BE #67) ──

    http.post('*/api/v1/admin/roster-imports/check', async ({ request }) => {
      await delay()
      const denied = adminOnly(request)
      if (denied) return denied
      if (rosterScenario() === '400') {
        return validation(request, [{ field: 'classes', message: '반은 1~30개' }])
      }
      const checked = checkRosterBody(await readJson(request))
      if ('format' in checked) return validation(request, checked.format)
      return HttpResponse.json<Schemas['RosterImportCheckResponse']>(checked)
    }),

    http.post('*/api/v1/admin/roster-imports', async ({ request }) => {
      const scenario = rosterScenario()
      await delay(scenario === 'slow' ? ROSTER_MOCK.slowMs : undefined)
      const denied = adminOnly(request)
      if (denied) return denied
      if (scenario === 'offline') return HttpResponse.error()
      if (scenario === '500') return problem(request, 500, 'INTERNAL', '잠시 후 다시 시도해 주세요')
      const body = await readJson(request)
      const checked = checkRosterBody(body)
      const first = 'format' in checked ? checked.format[0] : checked.errors[0]
      if (first) {
        // 서버와 같게: 첫 오류 하나, 문구는 고정(이름 없음) + errors[0].field
        const code = 'format' in checked ? 'VALIDATION' : (checked.errors[0]?.code ?? 'VALIDATION')
        return problem(request, ROSTER_STATUS[code] ?? 400, code, ROSTER_RECHECK, {
          errors: [{ field: first.field, message: ROSTER_RECHECK }],
        })
      }
      return HttpResponse.json<Schemas['RosterImportResponse']>(createRosterFromBody(body), {
        status: 201,
      })
    }),

    // ── 학원 현황(§5.4) ──

    http.get('*/api/v1/admin/dashboard', async ({ request }) => {
      await delay()
      const denied = adminOnly(request)
      if (denied) return denied
      return HttpResponse.json<Schemas['DashboardResponse']>({
        classes: classes
          .filter((c) => c.status === 'active')
          .map((c) => ({
            id: c.id,
            name: c.name,
            current:
              c.id === 12
                ? {
                    seq: 5,
                    lesson: { code: 'L2-B1-05', title: 'Reading Day 5' },
                    scheduledDate: '2026-12-19',
                  }
                : null,
            completedRate: c.id === 12 ? 0.64 : 0,
          })),
        activeStudentsToday: 12,
      })
    }),
  ]
}
