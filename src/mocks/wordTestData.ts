import { delay, http, HttpResponse, type AnyHandler } from 'msw'
import type {
  UploadTicket,
  WordTestItem,
  WordTestSection,
  WordTestSubmission,
} from '../features/student/wordtest/wordTestApi'
import type { components } from '../api/generated/schema'
import type { WordTestHub } from '../shared/wordTestHub'
import { mockActiveStudents, mockStudent } from './adminData'
import { LESSON_MOCK } from './lessonData'
import { buildLessons, STUDENT_MOCK } from './studentData'
import { buildWords } from './wordData'

// 단어시험 사진 채점 목(#171) — 백엔드와 합의한 계약(11/24) 그대로(아래 D-1~D-7은 그 계약의 절 번호).
// 백엔드 openapi.json이 생기면 그 타입으로.
// 업로드 주소는 같은 출처 /mock-upload/…(이 PUT도 목이 받는다). 제출 뒤 조회할 때마다 pending → grading → graded.
// 문항 수는 영역·레벨마다 다르다(B 철자 쓰기: 그린 47~48, 민트 34~35) — 민트(L1)는 35개, 그 밖은 48개.
// 단어는 wordData의 지어낸 단어를 돌려 쓴다(교재 시험지를 공개 저장소에 넣지 않는다)

type WordTestLessons = components['schemas']['WordTestLessons']
type AnswerKeyResponse = components['schemas']['AnswerKeyResponse']
type GradingMode = NonNullable<WordTestHub['sections'][number]['gradingMode']>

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

const DEFAULTS = {
  /** 하루 제출 한도(계약 D-7) */
  dailyLimit: 3,
  /** 하루 업로드 주소 발급 한도(BE #137) — 넘으면 D-1이 429 DAILY_LIMIT */
  uploadDailyLimit: 50,
  /** 조회 몇 번째부터 grading · graded인가(제출 직후 첫 조회 = 1). 테스트가 바꿔 쓴다 */
  gradingAtPoll: 1,
  gradedAtPoll: 3,
  /** 시험지가 없는 회차 — 최근 제출·허브가 404 NOT_FOUND, 회차 목록에서 빠진다 */
  noSheetCodes: ['L2-B1-02', 'K-B1-02'] as readonly string[],
  /** 학원 기능(features.wordTest·허용 반) — false면 학생 단어시험 요청이 모두 404 FEATURE_DISABLED(#227) */
  featureEnabled: true,
  /**
   * 학원 채점 방식(BE #124·#163): self면 제출이 202 confirming(다시 조회해도 그대로), ai면 pending → graded,
   * view면 202 submitted(정답만 보기 — 채점 없이 끝남)
   */
  gradingMode: 'self' as GradingMode,
  /** 회차별 문항 없는 영역 — 허브 unavailable, 최근 제출·제출 404(W-2 ② "D 문항 없음" 확인용) */
  missingSections: {
    'L2-B1-05': ['D'],
    'K-B1-05': ['D'],
  } as Record<string, readonly WordTestSection[]>,
}

export const WORD_TEST_MOCK = {
  ...DEFAULTS,
  totalByLevel: { mint: 35, other: 48 },
  /** B 밖 영역의 칸 수(민트 Class 1 예: A 29 · C 15 · D 19) */
  totalBySection: { A: 29, C: 15, D: 19 },
}

/** imageKey: 이 목에 올린 사진의 키(정답 조회 imageUrl로 다시 보여 준다), 예시 제출은 null(그린 답안지) */
type Stored = {
  submission: WordTestSubmission
  polls: number
  mode: GradingMode
  imageKey: string | null
}

let nextId = 318
const submissions = new Map<number, Stored>()
const byClientId = new Map<string, number>()
/** 올린 사진 — 키 → 바이트(브라우저 목이 정답 화면에서 그 사진을 다시 보여 준다. 메모리에만) */
const uploaded = new Map<string, ArrayBuffer>()
/** `${lessonCode}:${section}` → 최근 제출 id */
const latest = new Map<string, number>()
const dailyCount = new Map<string, number>()
/** 업로드 주소 발급 수(BE #137 — 학생별 하루, 목의 학생은 하나) */
let uploadCount = 0
/** 발급 때 받은 사진 크기(BE #139) — 키 → 바이트. 목 PUT이 본문 길이와 맞춰 본다(서명 길이 흉내) */
const signedSizes = new Map<string, number>()

/** 사진 크기 상한(BE #139 — 5MB) */
const MAX_UPLOAD_BYTES = 5_242_880

export function resetWordTestMock() {
  Object.assign(WORD_TEST_MOCK, DEFAULTS)
  TEACHER_WORD_TEST_MOCK.gradingMode = 'self'
  TEACHER_WORD_TEST_MOCK.image = MOCK_ANSWER_SHEET
  nextId = 318
  submissions.clear()
  byClientId.clear()
  uploaded.clear()
  latest.clear()
  dailyCount.clear()
  uploadCount = 0
  signedSizes.clear()
}

const SECTIONS: readonly WordTestSection[] = ['A', 'B', 'C', 'D']
const isSection = (value: unknown): value is WordTestSection =>
  SECTIONS.includes(value as WordTestSection)
// 블랙(dev:mock ?level=black)은 회차 코드가 K-B1-…, 진도표 순서 1~5가 열린 회차(studentData와 같음)
const isOpen = (code: string) =>
  (LESSON_MOCK.openCodes as readonly string[]).includes(code) || /^K-B1-0[1-5]$/.test(code)

export function mockItemTotal(lessonCode: string, section: WordTestSection = 'B'): number {
  if (section !== 'B') return WORD_TEST_MOCK.totalBySection[section]
  const mint = lessonCode.startsWith('L1-') || (STUDENT_MOCK.level.code as string) === 'L1'
  return mint ? WORD_TEST_MOCK.totalByLevel.mint : WORD_TEST_MOCK.totalByLevel.other
}

/** 그 회차·영역에 문항이 있나 — 시험지 없는 회차·문항 없는 영역이면 false */
function hasItems(lessonCode: string, section: WordTestSection): boolean {
  if (WORD_TEST_MOCK.noSheetCodes.includes(lessonCode)) return false
  return !(WORD_TEST_MOCK.missingSections[lessonCode] ?? []).includes(section)
}

type AnswerKeyItem = components['schemas']['Item']

/**
 * 정답 조회 문항(BE #124 Item) — 영역마다 모양이 다르다(#220 W-4):
 * A 문제 영어·정답 우리말(뜻이 "주의, 집중"처럼 둘 이상이면 다른 정답은 그 조각 — 실제 문항과 같은 모양, #225),
 * B 문제 우리말·정답 영어·힌트 첫 글자,
 * C 정답 영어(문제 글은 화면에 안 보임), D 정답 영어·힌트 "첫 글자 + 뜻"
 */
export function answerKeyItems(section: WordTestSection, total: number): AnswerKeyItem[] {
  const words = buildWords().items
  return Array.from({ length: total }, (_, i) => {
    const word = words[i % words.length]
    const no = i + 1
    switch (section) {
      case 'A': {
        const parts = word.korean.split(', ')
        const accepted = parts.length > 1 ? parts : []
        return { no, prompt: word.english, answer: word.korean, accepted, hint: null }
      }
      case 'B':
        return {
          no,
          prompt: word.korean,
          answer: word.english,
          accepted: [],
          hint: word.english[0],
        }
      case 'C':
        return { no, prompt: '', answer: word.english, accepted: [], hint: null }
      case 'D':
        return {
          no,
          prompt: word.korean,
          answer: word.english,
          accepted: [],
          hint: `${word.english[0]}… ${word.korean}`,
        }
    }
  })
}

/** 스스로 채점 결과(BE #128): correct·wrong만, written은 "" */
function selfItems(
  section: WordTestSection,
  total: number,
  wrongNos: readonly number[],
): WordTestItem[] {
  return answerKeyItems(section, total).map(({ no, prompt, answer }) => ({
    no,
    prompt,
    answer,
    written: '',
    result: wrongNos.includes(no) ? 'wrong' : 'correct',
  }))
}

/**
 * dev:mock 화면 확인용 스스로 채점 제출(#219) — 브라우저 목(browser.ts)과 테스트가 부른다.
 * wrongNos가 있으면 표시 끝(graded), 없으면 표시 대기(confirming)
 */
export function seedSelfSubmission(
  lessonCode: string,
  section: WordTestSection,
  wrongNos?: readonly number[],
) {
  const id = nextId++
  const total = mockItemTotal(lessonCode, section)
  const marked = wrongNos !== undefined
  const submission: WordTestSubmission = {
    id,
    lessonCode,
    section,
    attemptNo: 1,
    status: marked ? 'graded' : 'confirming',
    score: marked ? total - wrongNos.length : null,
    total,
    submittedAt: new Date(Date.now() - 86_400_000).toISOString(),
    gradedAt: marked ? new Date(Date.now() - 86_390_000).toISOString() : null,
    ...(marked ? { items: selfItems(section, total, wrongNos) } : {}),
  }
  submissions.set(id, { submission, polls: 0, mode: 'self', imageKey: null })
  latest.set(`${lessonCode}:${section}`, id)
  return id
}

/** dev:mock·테스트용 정답만 보기 제출(BE #163) — 처음부터 submitted, 점수·items 없음 */
export function seedViewSubmission(lessonCode: string, section: WordTestSection) {
  const id = nextId++
  const submission: WordTestSubmission = {
    id,
    lessonCode,
    section,
    attemptNo: 1,
    status: 'submitted',
    score: null,
    total: mockItemTotal(lessonCode, section),
    submittedAt: new Date(Date.now() - 86_400_000).toISOString(),
    gradedAt: null,
  }
  submissions.set(id, { submission, polls: 0, mode: 'view', imageKey: null })
  latest.set(`${lessonCode}:${section}`, id)
  return id
}

type HubState = 'not_started' | 'awaiting_mark' | 'grading' | 'done' | 'retake' | 'submitted'

/** 허브 영역 상태 — 그 영역의 가장 최근 제출 하나로(BE #128) */
function hubStateOf(status: WordTestSubmission['status']): HubState {
  switch (status) {
    case 'confirming':
      return 'awaiting_mark'
    case 'graded':
      return 'done'
    case 'pending':
    case 'grading':
      return 'grading'
    case 'failed':
    case 'rejected':
      return 'retake'
    case 'submitted':
      return 'submitted'
  }
}

/**
 * 채점 결과 — 7번째마다 틀림(글자 하나 빠짐), 11번째마다 빈칸, 13번째마다 판단 못 함(unclear — 앞 세 글자만 읽힘).
 * unclear는 프론트 제안 값(백엔드 답 대기). 점수는 맞음만 센다(unclear는 total에만 — 제안대로)
 */
/** 정답이 늘 있는 문항(교사 응답 모양 — 교사는 unclear에도 정답을 받는다, `BE #75`) */
type MockItem = Omit<WordTestItem, 'answer'> & { answer: string }

/** 학생 응답 모양: unclear 문항은 정답이 null(`BE #73` — 판정 전이라 주지 않음) */
export function studentItems(total: number): WordTestItem[] {
  return buildItems(total).map((item) =>
    item.result === 'unclear' ? { ...item, answer: null } : item,
  )
}

export function buildItems(total: number): MockItem[] {
  const words = buildWords().items
  return Array.from({ length: total }, (_, i) => {
    const word = words[i % words.length]
    const no = i + 1
    if (no % 11 === 0)
      return { no, prompt: word.korean, written: '', result: 'blank', answer: word.english }
    if (no % 13 === 0)
      return {
        no,
        prompt: word.korean,
        written: word.english.slice(0, 3),
        result: 'unclear',
        answer: word.english,
      }
    if (no % 7 === 0) {
      const cut = Math.max(1, Math.floor(word.english.length / 2))
      const written = word.english.slice(0, cut) + word.english.slice(cut + 1)
      return { no, prompt: word.korean, written, result: 'wrong', answer: word.english }
    }
    return {
      no,
      prompt: word.korean,
      written: word.english,
      result: 'correct',
      answer: word.english,
    }
  })
}

/**
 * dev:mock 화면 확인용 예시 제출(#185 목록) — 브라우저 목(browser.ts)에서만 부른다(테스트는 빈 상태에서 시작).
 * graded는 채점 결과까지, grading은 계속 채점 중으로 둔다(조회해도 넘어가지 않게 polls를 크게 빼 둠)
 */
export function seedWordTestSubmission(lessonCode: string, status: 'graded' | 'grading') {
  const id = nextId++
  const total = mockItemTotal(lessonCode)
  const items = studentItems(total)
  const submission: WordTestSubmission = {
    id,
    lessonCode,
    section: SECTION_B,
    attemptNo: 1,
    status,
    score: status === 'graded' ? items.filter((item) => item.result === 'correct').length : null,
    total,
    submittedAt: new Date(Date.now() - 86_400_000).toISOString(),
    gradedAt: status === 'graded' ? new Date(Date.now() - 86_390_000).toISOString() : null,
    ...(status === 'graded' ? { items } : {}),
  }
  submissions.set(id, {
    submission,
    polls: status === 'grading' ? -1_000_000 : 0,
    mode: 'ai',
    imageKey: null,
  })
  latest.set(`${lessonCode}:${SECTION_B}`, id)
}

const SECTION_B: WordTestSection = 'B'

/** 조회 응답 — graded가 아니면 score·gradedAt null, items 필드 없음(D-3) */
function view(stored: Stored): WordTestSubmission {
  const { items, ...rest } = stored.submission
  return rest.status === 'graded' ? { ...rest, items } : rest
}

function advance(stored: Stored) {
  const s = stored.submission
  // 스스로 채점은 서버가 혼자 넘어가지 않는다(학생이 표시를 저장해야 graded), 정답만 보기는 submitted에서 끝
  if (stored.mode !== 'ai' || s.status === 'graded' || s.status === 'failed') return
  stored.polls += 1
  if (stored.polls >= WORD_TEST_MOCK.gradedAtPoll) {
    const items = studentItems(s.total)
    stored.submission = {
      ...s,
      status: 'graded',
      score: items.filter((item) => item.result === 'correct').length,
      gradedAt: new Date().toISOString(),
      items,
    }
  } else if (stored.polls >= WORD_TEST_MOCK.gradingAtPoll) {
    stored.submission = { ...s, status: 'grading' }
  }
}

export function wordTestHandlers({ problem, readJson, currentUser }: Helpers): AnyHandler[] {
  const studentOnly = (request: Request) => {
    const user = currentUser()
    if (!user) return problem(request, 401, 'UNAUTHORIZED', '다시 들어와 주세요')
    if (user.role !== 'student') return problem(request, 403, 'FORBIDDEN', '이 화면을 볼 수 없어요')
    if (!WORD_TEST_MOCK.featureEnabled)
      return problem(request, 404, 'FEATURE_DISABLED', '이 학원은 단어시험을 쓰지 않아요')
    return undefined
  }
  const locked = (request: Request) =>
    problem(request, 423, 'LESSON_LOCKED', '아직 열리지 않은 회차예요', {
      detail: '수업일이 되면 열려요',
    })

  return [
    // D-1 업로드 주소 발급
    http.post('*/api/v1/word-tests/uploads', async ({ request }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const { lessonCode, size } = await readJson(request)
      if (
        typeof lessonCode !== 'string' ||
        (size != null && (typeof size !== 'number' || !Number.isInteger(size)))
      )
        return problem(request, 400, 'VALIDATION', '요청 형식이 맞지 않아요')
      if (!isOpen(lessonCode)) return locked(request)
      // 크기(BE #139, 아직 선택): 형식·회차 검사 뒤, 한도보다 먼저. 걸린 요청은 한도에 세지 않는다
      if (typeof size === 'number' && size <= 0)
        return problem(request, 400, 'INVALID_IMAGE', '사진이 비어 있어요. 다시 올려 주세요')
      if (typeof size === 'number' && size > MAX_UPLOAD_BYTES)
        return problem(request, 400, 'INVALID_IMAGE', '5MB 이하 사진만 올릴 수 있어요')
      if (uploadCount >= WORD_TEST_MOCK.uploadDailyLimit)
        return problem(request, 429, 'DAILY_LIMIT', '오늘은 사진을 더 올릴 수 없어요')
      uploadCount += 1
      const imageKey = `homework/1/301/${crypto.randomUUID()}.jpg`
      if (typeof size === 'number') signedSizes.set(imageKey, size)
      return HttpResponse.json<UploadTicket>({
        uploadUrl: new URL(`/mock-upload/${imageKey}`, request.url).href,
        imageKey,
        headers: { 'Content-Type': 'image/jpeg' },
        expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      })
    }),

    // 서명 주소로 올리기(S3 흉내) — 쿠키 없이 와야 한다
    http.put('*/mock-upload/*', async ({ request }) => {
      await delay()
      const key = new URL(request.url).pathname.replace(/^\/mock-upload\//, '')
      const bytes = await request.arrayBuffer()
      // 크기를 넣어 서명한 주소면 본문이 정확히 그 길이여야 한다(S3는 다르면 403)
      const signed = signedSizes.get(key)
      if (signed !== undefined && signed !== bytes.byteLength)
        return new HttpResponse(null, { status: 403 })
      uploaded.set(key, bytes)
      return new HttpResponse(null, { status: 200 })
    }),

    // 올린 사진 보기(정답 조회 imageUrl 흉내, BE #132) — 올린 바이트 그대로
    http.get('*/mock-upload/*', ({ request }) => {
      const key = new URL(request.url).pathname.replace(/^\/mock-upload\//, '')
      const bytes = uploaded.get(key)
      if (bytes === undefined) return new HttpResponse(null, { status: 404 })
      return new HttpResponse(bytes, { headers: { 'Content-Type': 'image/jpeg' } })
    }),

    // D-2 제출 — 같은 clientSubmissionId면 기존 제출을 200
    http.post('*/api/v1/word-tests/submissions', async ({ request }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const body = await readJson(request)
      const { clientSubmissionId, lessonCode, section, imageKey } = body
      if (
        typeof clientSubmissionId !== 'string' ||
        typeof lessonCode !== 'string' ||
        !isSection(section) ||
        typeof imageKey !== 'string'
      )
        return problem(request, 400, 'VALIDATION', '요청 형식이 맞지 않아요')
      const existing = byClientId.get(clientSubmissionId)
      if (existing !== undefined) {
        const { id, status } = submissions.get(existing)!.submission
        return HttpResponse.json({ id, status }, { status: 200 })
      }
      if (!isOpen(lessonCode)) return locked(request)
      if (!hasItems(lessonCode, section))
        return problem(request, 404, 'NOT_FOUND', '시험지를 찾을 수 없어요')
      if (!uploaded.has(imageKey))
        return problem(request, 400, 'INVALID_IMAGE', '사진을 쓸 수 없어요')
      const count = dailyCount.get(lessonCode) ?? 0
      if (count >= WORD_TEST_MOCK.dailyLimit)
        return problem(request, 429, 'DAILY_LIMIT', '오늘은 더 올릴 수 없어요')
      dailyCount.set(lessonCode, count + 1)
      const id = nextId++
      const mode = WORD_TEST_MOCK.gradingMode
      const submission: WordTestSubmission = {
        id,
        lessonCode,
        section,
        attemptNo: count + 1,
        status: mode === 'self' ? 'confirming' : mode === 'view' ? 'submitted' : 'pending',
        score: null,
        total: mockItemTotal(lessonCode, section),
        submittedAt: new Date().toISOString(),
        gradedAt: null,
      }
      submissions.set(id, { submission, polls: 0, mode, imageKey })
      byClientId.set(clientSubmissionId, id)
      latest.set(`${lessonCode}:${section}`, id)
      return HttpResponse.json({ id, status: submission.status }, { status: 202 })
    }),

    // D-3 제출 조회(본인 것만 — 목의 학생은 하나)
    http.get('*/api/v1/word-tests/submissions/:id', async ({ request, params }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const stored = submissions.get(Number(params.id))
      if (stored === undefined) return problem(request, 404, 'NOT_FOUND', '제출을 찾을 수 없어요')
      advance(stored)
      return HttpResponse.json(view(stored))
    }),

    // D-4 회차의 내 최근 제출 — 없으면 204
    http.get('*/api/v1/word-tests/lessons/:code/latest', async ({ request, params }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const code = String(params.code)
      const section = new URL(request.url).searchParams.get('section')
      if (!isSection(section)) return problem(request, 400, 'VALIDATION', '요청 형식이 맞지 않아요')
      if (!isOpen(code)) return locked(request)
      if (!hasItems(code, section))
        return problem(request, 404, 'NOT_FOUND', '시험지를 찾을 수 없어요')
      const id = latest.get(`${code}:${section}`)
      if (id === undefined) return new HttpResponse(null, { status: 204 })
      const stored = submissions.get(id)!
      advance(stored)
      return HttpResponse.json(view(stored))
    }),

    // 회차 목록(BE #128) — 학생 진도표의 열린 회차 중 문항이 있는 회차
    http.get('*/api/v1/word-tests/lessons', async ({ request }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const items = buildLessons()
        .groups.flatMap((group) => group.lessons)
        .filter(
          (lesson) => isOpen(lesson.code) && !WORD_TEST_MOCK.noSheetCodes.includes(lesson.code),
        )
        .map((lesson) => ({ lessonCode: lesson.code, title: lesson.title }))
      return HttpResponse.json<WordTestLessons>({ items })
    }),

    // 회차 허브(BE #128) — 영역 A·B·C·D 순서로 늘 넷, 그 영역의 가장 최근 제출 하나로 상태
    http.get('*/api/v1/word-tests/lessons/:code/hub', async ({ request, params }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const code = String(params.code)
      if (!isOpen(code)) return locked(request)
      if (WORD_TEST_MOCK.noSheetCodes.includes(code))
        return problem(request, 404, 'NOT_FOUND', '시험지를 찾을 수 없어요')
      const sections = SECTIONS.map((section) => {
        const none = { section, gradingMode: null, submissionId: null, score: null, total: null }
        if (!hasItems(code, section)) return { ...none, state: 'unavailable' as const }
        const id = latest.get(`${code}:${section}`)
        if (id === undefined) return { ...none, state: 'not_started' as const }
        const { submission, mode } = submissions.get(id)!
        const state = hubStateOf(submission.status)
        return {
          section,
          state,
          gradingMode: mode,
          submissionId: id,
          score: state === 'done' ? submission.score : null,
          total: state === 'done' ? submission.total : null,
        }
      })
      return HttpResponse.json<WordTestHub>({ sections })
    }),

    // 정답 조회(BE #124, 사진 주소 BE #132) — 스스로 채점·정답만 보기 제출(AI 제출 409 NOT_SELF_GRADING, BE #163)
    http.get('*/api/v1/word-tests/submissions/:id/answer-key', async ({ request, params }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const stored = submissions.get(Number(params.id))
      if (stored === undefined) return problem(request, 404, 'NOT_FOUND', '제출을 찾을 수 없어요')
      if (stored.mode === 'ai')
        return problem(request, 409, 'NOT_SELF_GRADING', '스스로 채점 제출이 아니에요')
      const { id, section, total } = stored.submission
      const imageUrl =
        stored.imageKey === null
          ? new URL(TEACHER_WORD_TEST_MOCK.image, request.url).href
          : new URL(`/mock-upload/${stored.imageKey}`, request.url).href
      return HttpResponse.json<AnswerKeyResponse>({
        submissionId: id,
        section,
        items: answerKeyItems(section, total),
        imageUrl,
      })
    }),

    // 틀린 번호 저장(BE #124) — 보낸 목록이 표시 전체, 점수 = total − 틀린 수
    http.put('*/api/v1/word-tests/submissions/:id/self-marks', async ({ request, params }) => {
      await delay()
      const denied = studentOnly(request)
      if (denied) return denied
      const stored = submissions.get(Number(params.id))
      if (stored === undefined) return problem(request, 404, 'NOT_FOUND', '제출을 찾을 수 없어요')
      if (stored.mode !== 'self')
        return problem(request, 409, 'NOT_SELF_GRADING', '스스로 채점 제출이 아니에요')
      const { wrongNos } = await readJson(request)
      const { total, section } = stored.submission
      const valid =
        Array.isArray(wrongNos) &&
        wrongNos.every((no) => Number.isInteger(no) && no >= 1 && no <= total) &&
        new Set(wrongNos).size === wrongNos.length
      if (!valid) return problem(request, 400, 'VALIDATION', '요청 형식이 맞지 않아요')
      const nos = wrongNos as number[]
      const score = total - nos.length
      stored.submission = {
        ...stored.submission,
        status: 'graded',
        score,
        gradedAt: new Date().toISOString(),
        items: selfItems(section, total, nos),
      }
      return HttpResponse.json({ score, total })
    }),
  ]
}

// ── 교사 조회(#175, 영역별·스스로 채점 #221) — D-5 반 결과 목록(영역 하나씩), D-6 제출 상세 ──
// 제출 id = 9000 + 학생 id × 10 + 영역 순서(A 0 · B 1 · C 2 · D 3). 학생 제출 목(위)과는 따로 — 교사 화면 확인용 고정 데이터.
// 문항 없는 영역(missingSections — L2-B1-05의 D)·시험지 없는 회차는 404 NOT_FOUND.
// 채점 방식(gradingMode, 기본 self)에 따라 학생마다 결과를 섞는다(재원 학생 id 순 i):
// - self: (i + 영역 순서) % 5 — 0 표시 끝 · 1 표시 끝(2번 고침) · 2 표시 대기 · 3 표시 끝(사진 지워짐) · 4 미제출
// - ai: B 영역만(A·C·D는 404) i % 5 — 0 완료 · 1 완료(사진 지워짐) · 2 채점 중 · 3 실패 · 4 미제출
// - view(정답만 보기, BE #163): (i + 영역 순서) % 3 — 0·1 제출함 · 2 미제출

const MOCK_ANSWER_SHEET = '/mock-image/answer-sheet.svg'

export const TEACHER_WORD_TEST_MOCK = {
  idBase: 9000,
  /** 이 회차로 부르면 404 FEATURE_DISABLED(기능 꺼짐 확인용) */
  disabledLessonCode: 'L2-B1-01',
  /** 사진 보기 주소 — 테스트가 바꿔 "새 서명 주소"를 흉내 내고 resetWordTestMock이 되돌린다(#225) */
  image: MOCK_ANSWER_SHEET as string,
  /** 교사 목 채점 방식 — 테스트가 바꾸고 resetWordTestMock이 self로 되돌린다 */
  gradingMode: 'self' as GradingMode,
  /** 스스로 채점 표시 끝 제출의 틀린 번호(문항 수를 넘는 번호는 뺀다) */
  wrongNos: [7, 14, 21, 28] as readonly number[],
}

// T-03 단어시험 탭(#229)이 여러 회차를 부르므로 제출 id에 회차 자리를 더한다 — 자리 0 = L2-B1-05(T-05 테스트의 id 그대로),
// 그 밖의 회차는 처음 부른 순서로 1, 2, …(상세가 id에서 회차를 되찾는다)
const TEACHER_DEFAULT_LESSON = 'L2-B1-05'
const LESSON_SLOT = 100_000
const lessonSlots: string[] = [TEACHER_DEFAULT_LESSON]

function lessonSlot(lessonCode: string): number {
  const at = lessonSlots.indexOf(lessonCode)
  if (at >= 0) return at
  lessonSlots.push(lessonCode)
  return lessonSlots.length - 1
}

/** 교사 목 제출 id — 학생 id·영역(·회차)으로 */
export function teacherSubmissionId(
  studentId: number,
  section: WordTestSection,
  lessonCode: string = TEACHER_DEFAULT_LESSON,
): number {
  return (
    TEACHER_WORD_TEST_MOCK.idBase +
    lessonSlot(lessonCode) * LESSON_SLOT +
    studentId * 10 +
    SECTIONS.indexOf(section)
  )
}

type AiKind = 'graded' | 'gradedNoImage' | 'grading' | 'failed' | 'none'
const AI_KINDS: AiKind[] = ['graded', 'gradedNoImage', 'grading', 'failed', 'none']
type SelfKind = 'marked' | 'markedEdited' | 'confirming' | 'markedNoImage' | 'none'
const SELF_KINDS: SelfKind[] = ['marked', 'markedEdited', 'confirming', 'markedNoImage', 'none']

/** 회차 번호(코드 끝 두 자리) */
const lessonNumber = (lessonCode: string) => Number(/(\d+)$/.exec(lessonCode)?.[1] ?? 0)

/**
 * 회차별 채점 방식 — 1회차는 스스로 채점으로 바꾸기 전 AI 채점 제출(T-03 탭에서 채점 중·실패 칸 확인용, #229).
 * 그 밖은 TEACHER_WORD_TEST_MOCK.gradingMode
 */
function teacherModeOf(lessonCode: string): GradingMode {
  return lessonNumber(lessonCode) === 1 ? 'ai' : TEACHER_WORD_TEST_MOCK.gradingMode
}

/** 그 영역을 교사 목에서 부를 수 있나 — 없으면 404 NOT_FOUND */
export function teacherHasSection(lessonCode: string, section: WordTestSection): boolean {
  if (teacherModeOf(lessonCode) === 'ai' && section !== 'B') return false
  return hasItems(lessonCode, section)
}

export function teacherSubmission(
  studentIndex: number,
  studentId: number,
  lessonCode: string,
  section: WordTestSection,
) {
  const mode = teacherModeOf(lessonCode)
  // 회차마다 결과를 돌려 섞는다(L2-B1-05는 0 — T-05 테스트 값 그대로)
  const shift = (((lessonNumber(lessonCode) - 5) % 5) + 5) % 5
  studentIndex += shift
  const minute = String(10 + (studentIndex % 40)).padStart(2, '0')
  const base = {
    id: teacherSubmissionId(studentId, section, lessonCode),
    lessonCode,
    section,
    attemptNo: 1 + (studentIndex % 2),
    gradingMode: mode,
    submittedAt: `2026-12-19T10:${minute}:12Z`,
  }
  if (mode === 'self') {
    const kind = SELF_KINDS[(studentIndex + SECTIONS.indexOf(section)) % SELF_KINDS.length]
    if (kind === 'none') return null
    const total = mockItemTotal(lessonCode, section)
    const marked = kind !== 'confirming'
    const wrongNos = TEACHER_WORD_TEST_MOCK.wrongNos.filter((no) => no <= total)
    return {
      ...base,
      status: marked ? ('graded' as const) : ('confirming' as const),
      score: marked ? total - wrongNos.length : null,
      total,
      gradedAt: marked ? `2026-12-19T10:${minute}:40Z` : null,
      items: marked ? selfItems(section, total, wrongNos) : undefined,
      markEditCount: !marked ? null : kind === 'markedEdited' ? 2 : 0,
      imageUrl: kind === 'markedNoImage' ? null : TEACHER_WORD_TEST_MOCK.image,
    }
  }
  if (mode === 'view') {
    // 정답만 보기(BE #163): (i + 영역 순서) % 3 — 0·1 제출함 · 2 미제출. 점수·items 없음
    if ((studentIndex + SECTIONS.indexOf(section)) % 3 === 2) return null
    return {
      ...base,
      status: 'submitted' as const,
      score: null,
      total: mockItemTotal(lessonCode, section),
      gradedAt: null,
      items: undefined,
      markEditCount: null,
      imageUrl: TEACHER_WORD_TEST_MOCK.image,
    }
  }
  const kind = AI_KINDS[studentIndex % AI_KINDS.length]
  if (kind === 'none') return null
  const total = mockItemTotal(lessonCode)
  const items = buildItems(total)
  const graded = kind === 'graded' || kind === 'gradedNoImage'
  return {
    ...base,
    status: graded ? ('graded' as const) : kind,
    score: graded ? items.filter((item) => item.result === 'correct').length : null,
    total,
    gradedAt: graded ? `2026-12-19T10:${minute}:21Z` : null,
    items: graded ? items : undefined,
    markEditCount: null,
    imageUrl: kind === 'gradedNoImage' ? null : TEACHER_WORD_TEST_MOCK.image,
  }
}

/** 코드로 그린 답안지 그림(저장소에 실제 답안지 사진을 넣지 않는다) — 번호와 밑줄 48칸 */
function answerSheetSvg(): string {
  const rows = Array.from({ length: 24 }, (_, i) => {
    const y = 60 + i * 30
    return [
      `<text x="40" y="${y}" font-size="14" fill="#555">${i + 1}.</text>`,
      `<line x1="80" y1="${y + 4}" x2="360" y2="${y + 4}" stroke="#999"/>`,
      `<text x="420" y="${y}" font-size="14" fill="#555">${i + 25}.</text>`,
      `<line x1="460" y1="${y + 4}" x2="740" y2="${y + 4}" stroke="#999"/>`,
    ].join('')
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="1100" viewBox="0 0 800 1100"><rect width="800" height="1100" fill="#fbfaf6"/><text x="40" y="32" font-size="18" fill="#333">B</text>${rows}</svg>`
}

export function wordTestTeacherHandlers({ problem, currentUser }: Helpers): AnyHandler[] {
  const staffOnly = (request: Request) => {
    const user = currentUser()
    if (!user) return problem(request, 401, 'UNAUTHORIZED', '다시 로그인해 주세요')
    if (user.role !== 'teacher' && user.role !== 'admin')
      return problem(request, 403, 'FORBIDDEN', '권한이 없습니다')
    return undefined
  }

  return [
    // D-5 반 결과 목록 — 학생마다 최근 제출 또는 null
    http.get('*/api/v1/teacher/classes/:classId/word-tests', async ({ request, params }) => {
      await delay()
      const denied = staffOnly(request)
      if (denied) return denied
      const url = new URL(request.url)
      const lessonCode = url.searchParams.get('lessonCode') ?? ''
      if (lessonCode === TEACHER_WORD_TEST_MOCK.disabledLessonCode)
        return problem(request, 404, 'FEATURE_DISABLED', '이 학원은 단어시험을 쓰지 않습니다')
      const section = url.searchParams.get('section')
      if (!isSection(section) || !teacherHasSection(lessonCode, section))
        return problem(request, 404, 'NOT_FOUND', '시험지를 찾을 수 없습니다')
      const students = mockActiveStudents(Number(params.classId))
      return HttpResponse.json({
        lessonCode,
        students: students.map((student, i) => {
          const s = teacherSubmission(i, student.id, lessonCode, section)
          return {
            studentId: student.id,
            name: student.name,
            submission:
              s === null
                ? null
                : {
                    id: s.id,
                    status: s.status,
                    gradingMode: s.gradingMode,
                    score: s.score,
                    total: s.total,
                    attemptNo: s.attemptNo,
                    submittedAt: s.submittedAt,
                  },
          }
        }),
      })
    }),

    // D-6 제출 상세 — 학생 제출 조회(D-3) + student, imageUrl
    http.get('*/api/v1/teacher/word-tests/:id', async ({ request, params }) => {
      await delay()
      const denied = staffOnly(request)
      if (denied) return denied
      // 제출 id에서 회차·학생·영역을 되찾는다(teacherSubmissionId)
      const offset = Number(params.id) - TEACHER_WORD_TEST_MOCK.idBase
      const lessonCode = lessonSlots[Math.floor(offset / LESSON_SLOT)]
      const rest10 = offset % LESSON_SLOT
      const studentId = Math.floor(rest10 / 10)
      const section = SECTIONS[rest10 % 10]
      const student = rest10 > 0 ? mockStudent(studentId) : undefined
      if (
        lessonCode === undefined ||
        student === undefined ||
        student.classId === null ||
        section === undefined ||
        !teacherHasSection(lessonCode, section)
      )
        return problem(request, 404, 'NOT_FOUND', '제출을 찾을 수 없습니다')
      const index = mockActiveStudents(student.classId).findIndex((s) => s.id === studentId)
      const s = teacherSubmission(index, studentId, lessonCode, section)
      if (s === null) return problem(request, 404, 'NOT_FOUND', '제출을 찾을 수 없습니다')
      const { items, ...rest } = s
      return HttpResponse.json({
        ...rest,
        ...(items === undefined ? {} : { items }),
        student: { id: student.id, name: student.name },
      })
    }),

    // 서명 주소 흉내 — 코드로 그린 답안지 그림
    http.get('*/mock-image/answer-sheet.svg', () =>
      HttpResponse.text(answerSheetSvg(), { headers: { 'Content-Type': 'image/svg+xml' } }),
    ),
  ]
}
