import { screen, waitFor, within } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { LESSON_MOCK, resetLessonMock } from '../../mocks/lessonData'
import { server } from '../../mocks/node'
import { buildHome } from '../../mocks/studentData'
import { resetWordTestMock, seedSelfSubmission } from '../../mocks/wordTestData'
import { hold } from '../../test/hold'
import { renderRoutes } from '../../test/render'
import { hubQuery, type WordTestHub } from '../wordTestHub'

// 진입점은 비용 문제로 꺼 두었다(WORD_TEST_ENABLED, #191) — 진입점 자체를 보는 테스트라 켠 채로 돈다
vi.mock('../features', () => ({ WORD_TEST_ENABLED: true }))

// 단어시험 진입 줄(#173 → #219) — 홈 "오늘 단어" 아래와 S-05. 허브 조회(…/hub)가 성공하고 문항 있는 영역이
// 있을 때만, 그 밖은 숨기고 화면은 그대로. 누르면 회차 허브
const HUB = '*/api/v1/word-tests/lessons/:code/hub'
let hubCalls: string[]

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetLessonMock()
  resetWordTestMock()
  setMockSession('student')
  hubCalls = []
  server.events.on('request:start', ({ request }) => {
    const path = new URL(request.url).pathname
    if (path.endsWith('/hub')) hubCalls.push(path)
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

const todayCode = () => buildHome().words!.lessonCode
const entry = () => screen.queryByRole('link', { name: /^단어시험/ })
/** 홈이 그려졌다(오늘 단어 상자) */
const homeShown = () => screen.findByRole('link', { name: /오늘 단어/ })

function renderHome() {
  return renderRoutes(routes, { initialEntries: ['/'] })
}

function problem(status: number, code?: string) {
  return HttpResponse.json(
    code === undefined ? { title: 'Not Found' } : { title: '오류', status, code, requestId: 'r1' },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

const none = { gradingMode: null, submissionId: null, score: null, total: null }
function hubOf(...states: WordTestHub['sections'][number]['state'][]): WordTestHub {
  return {
    sections: (['A', 'B', 'C', 'D'] as const).map((section, i) =>
      states[i] === 'done'
        ? { section, state: 'done', gradingMode: 'self', submissionId: i + 1, score: 20, total: 29 }
        : { section, state: states[i], ...none },
    ),
  }
}

describe('홈 단어시험 진입 줄', () => {
  it('오늘 단어 회차의 허브를 조회하고, 허브로 가는 줄 + "n영역 중 m영역 완료"', async () => {
    seedSelfSubmission(todayCode(), 'A', [1])
    renderHome()
    await homeShown()
    const link = await screen.findByRole('link', { name: /^단어시험/ })
    expect(link).toHaveAttribute('href', `/lessons/${todayCode()}/word-test`)
    // 목: 오늘 회차(L2-B1-05)는 D 문항 없음 → 분모 3
    expect(link).toHaveTextContent('3영역 중 1영역 완료')
    expect(hubCalls).toEqual([`/api/v1/word-tests/lessons/${todayCode()}/hub`])
  })

  it('문항 있는 영역이 모두 done이면 "이 회차 단어시험을 다 했어요"', async () => {
    server.use(http.get(HUB, () => HttpResponse.json(hubOf('done', 'done', 'unavailable', 'done'))))
    renderHome()
    expect(await screen.findByRole('link', { name: /^단어시험/ })).toHaveTextContent(
      '이 회차 단어시험을 다 했어요',
    )
  })

  it('네 영역 모두 문항 없음이면 줄이 없다', async () => {
    server.use(
      http.get(HUB, () =>
        HttpResponse.json(hubOf('unavailable', 'unavailable', 'unavailable', 'unavailable')),
      ),
    )
    const { client } = renderHome()
    await homeShown()
    await waitFor(() =>
      expect(client.getQueryState(hubQuery(todayCode()).queryKey)?.status).toBe('success'),
    )
    expect(entry()).not.toBeInTheDocument()
  })

  it.each([
    ['404 FEATURE_DISABLED(기능 꺼짐·허용 반 밖)', () => problem(404, 'FEATURE_DISABLED')],
    ['404 NOT_FOUND(시험지 없음)', () => problem(404, 'NOT_FOUND')],
    ['code 없는 404(백엔드 배포 전)', () => problem(404)],
    ['403 LICENSE_INACTIVE', () => problem(403, 'LICENSE_INACTIVE')],
    ['423 LESSON_LOCKED', () => problem(423, 'LESSON_LOCKED')],
    ['500', () => problem(500, 'INTERNAL')],
    ['네트워크 오류', () => HttpResponse.error()],
  ])('%s → 진입 줄이 없고 홈은 그대로', async (_, respond) => {
    server.use(http.get(HUB, respond))
    const { client } = renderHome()
    await homeShown()
    await waitFor(() =>
      expect(client.getQueryState(hubQuery(todayCode()).queryKey)?.status).toBe('error'),
    )
    expect(entry()).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: /오늘 단어/ })).toBeInTheDocument()
  })

  it('받는 중에는 그리지 않는다', async () => {
    server.use(http.get(HUB, () => hold()))
    renderHome()
    await homeShown()
    await waitFor(() => expect(hubCalls).toHaveLength(1))
    expect(entry()).not.toBeInTheDocument()
  })

  it('오늘 단어가 없으면 조회하지 않고 줄도 없다', async () => {
    server.use(
      http.get('*/api/v1/student/home', () => HttpResponse.json({ ...buildHome(), words: null })),
    )
    const { client } = renderHome()
    await screen.findByText('다음 수업')
    expect(entry()).not.toBeInTheDocument()
    expect(client.getQueryCache().findAll({ queryKey: ['student', 'wordTest'] })).toHaveLength(0)
    expect(hubCalls).toHaveLength(0)
  })

  it('회차는 오늘 수업이 아니라 오늘 단어 회차를 쓴다', async () => {
    const home = buildHome()
    server.use(
      http.get('*/api/v1/student/home', () =>
        HttpResponse.json({ ...home, words: { ...home.words!, lessonCode: 'L2-B1-04' } }),
      ),
    )
    renderHome()
    const link = await screen.findByRole('link', { name: /^단어시험/ })
    expect(link).toHaveAttribute('href', '/lessons/L2-B1-04/word-test')
    expect(hubCalls).toEqual(['/api/v1/word-tests/lessons/L2-B1-04/hub'])
  })
})

describe('S-05 회차 화면 단어시험 진입 줄(#219)', () => {
  beforeEach(() => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  })

  it('그 회차의 허브로 가는 줄', async () => {
    renderRoutes(routes, { initialEntries: [`/lessons/${LESSON_MOCK.code}`] })
    const link = await screen.findByRole('link', { name: /^단어시험/ })
    expect(link).toHaveAttribute('href', `/lessons/${LESSON_MOCK.code}/word-test`)
    expect(within(link).getByText('3영역 중 0영역 완료')).toBeInTheDocument()
  })

  it('기능이 꺼져 있으면(404 FEATURE_DISABLED) 줄이 없고 회차 화면은 그대로', async () => {
    server.use(http.get(HUB, () => problem(404, 'FEATURE_DISABLED')))
    const { client } = renderRoutes(routes, { initialEntries: [`/lessons/${LESSON_MOCK.code}`] })
    await screen.findByRole('heading', { level: 1 })
    await waitFor(() =>
      expect(client.getQueryState(hubQuery(LESSON_MOCK.code).queryKey)?.status).toBe('error'),
    )
    expect(entry()).not.toBeInTheDocument()
  })
})
