import { delay, http, HttpResponse, type AnyHandler } from 'msw'
import type { components } from '../api/generated/schema'

// 운영자 학원·교재 사용권 관리 목(SYS-07, BE #48 7.1·7.2). 운영자(superadmin)만 — 그 밖은 403.
// 검증 규칙은 백엔드 7.2 설명과 같게(주소 모양·demo 금지·IANA 타임존·비밀번호 8자~72바이트, 겹침은 409)

type Schemas = components['schemas']
type Academy = Schemas['AcademyResponse']
type WordTestSettings = Schemas['WordTestSettingsResponse']

type Helpers = {
  problem: (
    request: Request,
    status: number,
    code: string,
    title: string,
    extra?: Record<string, unknown>,
  ) => Response
  readJson: (request: Request) => Promise<Record<string, unknown>>
  currentUser: () => { id: number; role: string } | null
}

export const SYSTEM_MOCK = {
  /** 이미 있는 학원 주소(409 ACADEMY_SLUG_TAKEN) */
  takenSlug: 'jey',
  /** 이미 있는 아이디(409 LOGIN_ID_TAKEN) — 목 관리자 */
  takenLoginId: 'admin01',
}

const INITIAL: Academy[] = [
  // 목 관리자(admin01)의 학원 — A-05 기본 목이 연계라 같게
  {
    id: 1,
    name: 'JEY 어학원',
    slug: 'jey',
    timezone: 'Asia/Seoul',
    licenseEnforced: true,
    status: 'active',
  },
  {
    id: 2,
    name: '한빛 영어학원',
    slug: 'hanbit-english',
    timezone: 'Asia/Seoul',
    licenseEnforced: false,
    status: 'active',
  },
]

type License = Schemas['LicenseItem']

/** 목의 "오늘"(학원 날짜) — A-05 목과 같은 날 */
export const MOCK_TODAY = '2026-12-19'

// 권 기준 데이터(백엔드 V2와 같은 17권) — 순서가 곧 레벨·권 순
const LEVEL_CODES = ['L1', 'L2', 'L3', 'L4', 'K']
const SEASONS = ['겨울', '봄', '여름', '가을']
const BOOKS = LEVEL_CODES.flatMap((level) =>
  (level === 'K' ? ['새봄'] : SEASONS).map((season, i) => ({
    code: `${level}-B${i + 1}`,
    label: `Book ${i + 1}`,
    season,
  })),
)

const INITIAL_LICENSES: Record<number, License[]> = {
  1: [
    {
      book: BOOKS[4]!, // L2-B1
      startDate: '2026-12-01',
      endDate: '2027-02-28',
      status: 'active',
      daysLeft: 72,
      seats: 20,
      usedSeats: 18,
    },
    {
      book: BOOKS[8]!, // L3-B1
      startDate: '2026-12-01',
      endDate: '2027-02-28',
      status: 'active',
      daysLeft: 72,
      seats: 20,
      usedSeats: 22,
    },
  ],
}

type TalkStudent = Schemas['TalkStudentItem']

// O-04 학생별 프리토킹(BE #97) — 재원생, 반 이름 → 이름 순, 반 없는 학생은 맨 뒤(서버 순서 그대로 둔다)
const BLUE_A = { id: 11, name: '블루 A' }
const GREEN_B = { id: 12, name: '그린 B' }
const INITIAL_TALK: Record<number, TalkStudent[]> = {
  1: [
    { id: 101, name: '김하늘', class: GREEN_B, talkEnabled: false },
    { id: 102, name: '정민지', class: GREEN_B, talkEnabled: true },
    { id: 103, name: '최유나', class: GREEN_B, talkEnabled: false },
    { id: 104, name: '박서준', class: BLUE_A, talkEnabled: false },
    { id: 105, name: '이도윤', class: BLUE_A, talkEnabled: true },
    { id: 106, name: '한지호', class: null, talkEnabled: true },
  ],
  2: [],
}

// O-05 학원 단어시험 설정(#231, BE #143). 반은 id 순.
// 1: 켜짐·스스로 채점·반 2개, 2: 학원 전체(classIds null — SQL로 넣은 값), 새로 만든 학원은 꺼짐
const INITIAL_WORD_TEST: Record<number, WordTestSettings> = {
  1: {
    enabled: true,
    grading: 'self',
    classIds: [12, 13],
    classes: [
      { id: 11, name: '블루 A', status: 'active', studentCount: 2 },
      { id: 12, name: '그린 B', status: 'active', studentCount: 3 },
      { id: 13, name: '민트 C', status: 'active', studentCount: 7 },
      { id: 14, name: '그린 가을반', status: 'finished', studentCount: 0 },
    ],
  },
  2: {
    enabled: true,
    grading: 'ai',
    classIds: null,
    classes: [
      { id: 21, name: '블랙 1', status: 'active', studentCount: 8 },
      { id: 22, name: '네이비 2', status: 'active', studentCount: 5 },
    ],
  },
}

let academies: Academy[] = []
let licenses: Record<number, License[]> = {}
let talkStudents: Record<number, TalkStudent[]> = {}
let wordTest: Record<number, WordTestSettings> = {}
let adminLoginIds: string[] = []
let nextId = 3

export function resetSystemMock() {
  academies = INITIAL.map((a) => ({ ...a }))
  licenses = Object.fromEntries(
    Object.entries(INITIAL_LICENSES).map(([id, rows]) => [id, rows.map((r) => ({ ...r }))]),
  )
  talkStudents = Object.fromEntries(
    Object.entries(INITIAL_TALK).map(([id, rows]) => [id, rows.map((r) => ({ ...r }))]),
  )
  wordTest = Object.fromEntries(
    Object.entries(INITIAL_WORD_TEST).map(([id, s]) => [
      id,
      { ...s, classIds: s.classIds && [...s.classIds], classes: s.classes.map((c) => ({ ...c })) },
    ]),
  )
  adminLoginIds = [SYSTEM_MOCK.takenLoginId, 'teacher01', 'super01']
  nextId = 3
}
resetSystemMock()

const DAY = 24 * 60 * 60 * 1000
const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY

/** 백엔드 7.3·7.4 규칙: 시작 전·사용 중·끝남, 남은 일수는 마지막 날이 1. 직영은 늘 active·null */
function licenseState(academy: Academy, startDate: string, endDate: string) {
  if (!academy.licenseEnforced) return { status: 'active' as const, daysLeft: null }
  const today = toDay(MOCK_TODAY)
  if (today < toDay(startDate)) return { status: 'before_start' as const, daysLeft: null }
  if (today > toDay(endDate)) return { status: 'expired' as const, daysLeft: null }
  return { status: 'active' as const, daysLeft: toDay(endDate) - today + 1 }
}

const bookOrder = (code: string) => BOOKS.findIndex((b) => b.code === code)

/** 테스트에서 목록을 비울 때 */
export function clearMockAcademies() {
  academies = []
}

const SLUG = /^[a-z0-9][a-z0-9-]{1,29}$/

function validTimezone(value: string): boolean {
  // 오프셋(+09:00)은 IANA 이름이 아니다 — 최근 런타임의 Intl은 받아 주므로 따로 막는다
  if (/^[+-]/.test(value)) return false
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

const str = (value: unknown) => (typeof value === 'string' ? value : '')

export function systemHandlers({ problem, readJson, currentUser }: Helpers): AnyHandler[] {
  const systemOnly = (request: Request) => {
    const user = currentUser()
    if (!user) return problem(request, 401, 'UNAUTHORIZED', '다시 로그인해 주세요')
    if (user.role !== 'superadmin') return problem(request, 403, 'FORBIDDEN', '권한이 없습니다')
    return undefined
  }

  return [
    // 7.1 학원 목록(id 순)
    http.get('*/api/v1/system/academies', async ({ request }) => {
      await delay()
      return (
        systemOnly(request) ??
        HttpResponse.json<Schemas['AcademyListResponse']>({
          items: [...academies].sort((a, b) => a.id - b.id),
        })
      )
    }),

    // 7.2 학원 만들기(201) — 409면 아무것도 만들지 않는다
    http.post('*/api/v1/system/academies', async ({ request }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const body = await readJson(request)
      const admin =
        typeof body.admin === 'object' && body.admin !== null
          ? (body.admin as Record<string, unknown>)
          : {}
      const name = str(body.name).trim()
      const slug = str(body.slug).trim()
      const timezone = body.timezone == null ? 'Asia/Seoul' : str(body.timezone)
      const loginId = str(admin.loginId).trim().toLowerCase()
      const adminName = str(admin.name).trim()
      const password = str(admin.password)

      const errors: Array<{ field: string; message: string }> = []
      if (name === '' || name.length > 50)
        errors.push({ field: 'name', message: '1~50자로 입력해 주세요' })
      if (!SLUG.test(slug) || slug === 'demo')
        errors.push({ field: 'slug', message: '소문자·숫자·- 2~30자, 영숫자로 시작해 주세요' })
      if (!validTimezone(timezone))
        errors.push({ field: 'timezone', message: 'IANA 타임존 이름이 아닙니다' })
      if (typeof body.licenseEnforced !== 'boolean')
        errors.push({ field: 'licenseEnforced', message: '사용권 적용을 골라 주세요' })
      if (!/^[a-z0-9._-]{3,30}$/.test(loginId))
        errors.push({ field: 'admin.loginId', message: '영문·숫자·. _ - 3~30자로 입력해 주세요' })
      if (adminName === '' || adminName.length > 30)
        errors.push({ field: 'admin.name', message: '1~30자로 입력해 주세요' })
      if (password.length < 8 || new TextEncoder().encode(password).length > 72)
        errors.push({ field: 'admin.password', message: '8자 이상, 72바이트 이하로 입력해 주세요' })
      if (errors.length > 0) {
        return problem(request, 400, 'VALIDATION', '입력값을 확인해 주세요', { errors })
      }
      if (academies.some((a) => a.slug === slug)) {
        return problem(request, 409, 'ACADEMY_SLUG_TAKEN', '이미 쓰는 학원 주소예요')
      }
      if (adminLoginIds.includes(loginId)) {
        return problem(request, 409, 'LOGIN_ID_TAKEN', '이미 사용 중인 아이디입니다')
      }

      const academy: Academy = {
        id: nextId++,
        name,
        slug,
        timezone,
        licenseEnforced: body.licenseEnforced as boolean,
        status: 'active',
      }
      academies.push(academy)
      licenses[academy.id] = []
      wordTest[academy.id] = { enabled: false, grading: 'self', classIds: null, classes: [] }
      adminLoginIds.push(loginId)
      return HttpResponse.json<Schemas['AcademyCreatedResponse']>(
        { ...academy, admin: { id: 1000 + academy.id, loginId, name: adminName } },
        { status: 201 },
      )
    }),

    // 7.3 학원 상세·사용권 현황(사용권 줄은 레벨·권 순)
    http.get('*/api/v1/system/academies/:id', async ({ request, params }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const academy = academies.find((a) => a.id === Number(params.id))
      if (!academy) return problem(request, 404, 'NOT_FOUND', '학원을 찾을 수 없습니다')
      return HttpResponse.json<Schemas['AcademyDetailResponse']>({
        academy,
        today: MOCK_TODAY,
        licenses: [...(licenses[academy.id] ?? [])].sort(
          (a, b) => bookOrder(a.book.code) - bookOrder(b.book.code),
        ),
      })
    }),

    // O-05 학원 단어시험 설정 조회
    http.get('*/api/v1/system/academies/:id/word-test', async ({ request, params }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const settings = wordTest[Number(params.id)]
      if (!settings) return problem(request, 404, 'NOT_FOUND', '학원을 찾을 수 없습니다')
      return HttpResponse.json<WordTestSettings>(settings)
    }),

    // O-05 저장(BE #143 SystemWordTestService.set과 같은 순서) — classIds는 null 불가.
    // 켜면서 빈 목록 400 → 그 학원 반이 아닌 id 404 → 지금 목록에 없던 반을 새로 넣는데 운영 중이 아니면 400.
    // 이미 든 종강 반은 남겨도 된다. 응답은 저장 뒤 설정(classIds 오름차순)
    http.put('*/api/v1/system/academies/:id/word-test', async ({ request, params }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const settings = wordTest[Number(params.id)]
      if (!settings) return problem(request, 404, 'NOT_FOUND', '학원을 찾을 수 없습니다')
      const { enabled, grading, classIds } = await readJson(request)
      if (
        typeof enabled !== 'boolean' ||
        (grading !== 'self' && grading !== 'ai' && grading !== 'view') ||
        !Array.isArray(classIds) ||
        classIds.some((v) => !Number.isInteger(v) || (v as number) <= 0)
      )
        return problem(request, 400, 'VALIDATION', '입력값을 확인해 주세요')
      const ids = [...new Set(classIds as number[])].sort((a, b) => a - b)
      const invalid = (message: string) =>
        problem(request, 400, 'VALIDATION', '입력값을 확인해 주세요', {
          detail: message,
          errors: [{ field: 'classIds', message }],
        })
      if (enabled && ids.length === 0) return invalid('단어시험을 쓸 반을 하나 이상 골라 주세요')
      const byId = new Map(settings.classes.map((c) => [c.id, c]))
      if (ids.some((v) => !byId.has(v))) {
        return problem(request, 404, 'NOT_FOUND', '반을 찾을 수 없어요')
      }
      const kept = settings.classIds ?? []
      if (ids.some((v) => !kept.includes(v) && byId.get(v)?.status !== 'active')) {
        return invalid('진행 중인 반만 새로 고를 수 있어요')
      }
      settings.enabled = enabled
      settings.grading = grading
      settings.classIds = ids
      return HttpResponse.json<WordTestSettings>(settings)
    }),

    // O-04 학생별 프리토킹 목록
    http.get('*/api/v1/system/academies/:id/talk/students', async ({ request, params }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const rows = talkStudents[Number(params.id)]
      if (!rows) return problem(request, 404, 'NOT_FOUND', '학원을 찾을 수 없습니다')
      return HttpResponse.json<Schemas['TalkStudentListResponse']>({ items: rows })
    }),

    // O-04 켜기·끄기 — 1~500명, 같은 id는 한 번, 재원생이 아닌 id가 하나라도 있으면 404이고 아무것도 안 바뀜.
    // 응답은 요청한 학생만(목록 순서)
    http.put('*/api/v1/system/academies/:id/talk/students', async ({ request, params }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const rows = talkStudents[Number(params.id)]
      if (!rows) return problem(request, 404, 'NOT_FOUND', '학원을 찾을 수 없습니다')
      const body = await readJson(request)
      const ids = Array.isArray(body.studentIds) ? [...new Set(body.studentIds as unknown[])] : []
      if (ids.length < 1 || ids.length > 500) {
        return problem(request, 400, 'VALIDATION', '입력값을 확인해 주세요', {
          errors: [{ field: 'studentIds', message: '학생은 1~500명까지 고를 수 있어요' }],
        })
      }
      if (ids.some((id) => !rows.some((r) => r.id === id))) {
        return problem(request, 404, 'NOT_FOUND', '학생을 찾을 수 없습니다')
      }
      const enabled = body.enabled === true
      const changed = rows.filter((r) => ids.includes(r.id))
      changed.forEach((r) => (r.talkEnabled = enabled))
      return HttpResponse.json<Schemas['TalkStudentListResponse']>({ items: changed })
    }),

    // 7.4 사용권 지정·변경 — 없으면 만들고 있으면 고친다, 응답은 바뀐 줄 하나
    http.put('*/api/v1/system/academies/:id/licenses/:bookCode', async ({ request, params }) => {
      await delay()
      const denied = systemOnly(request)
      if (denied) return denied
      const academy = academies.find((a) => a.id === Number(params.id))
      const book = BOOKS.find((b) => b.code === params.bookCode)
      if (!academy || !book) {
        return problem(request, 404, 'NOT_FOUND', '학원 또는 교재를 찾을 수 없습니다')
      }
      const body = await readJson(request)
      const startDate = str(body.startDate)
      const endDate = str(body.endDate)
      const seats = body.seats
      const DATE = /^\d{4}-\d{2}-\d{2}$/
      const errors: Array<{ field: string; message: string }> = []
      if (!DATE.test(startDate))
        errors.push({ field: 'startDate', message: '날짜를 입력해 주세요' })
      if (!DATE.test(endDate)) errors.push({ field: 'endDate', message: '날짜를 입력해 주세요' })
      else if (DATE.test(startDate) && endDate < startDate)
        errors.push({ field: 'endDate', message: '종료일은 시작일과 같거나 뒤여야 합니다' })
      if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < 0 || seats > 10000)
        errors.push({ field: 'seats', message: '0~10000 사이로 입력해 주세요' })
      if (errors.length > 0) {
        return problem(request, 400, 'VALIDATION', '입력값을 확인해 주세요', { errors })
      }
      const rows = (licenses[academy.id] ??= [])
      const existing = rows.find((r) => r.book.code === book.code)
      const row: License = {
        book,
        startDate,
        endDate,
        seats: seats as number,
        usedSeats: existing?.usedSeats ?? 0,
        ...licenseState(academy, startDate, endDate),
      }
      if (existing) rows.splice(rows.indexOf(existing), 1, row)
      else rows.push(row)
      return HttpResponse.json<Schemas['LicenseItem']>(row)
    }),
  ]
}
