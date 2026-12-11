import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../../app/routes'
import { resetAdminMock } from '../../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../../mocks/handlers'
import { LESSON_MOCK } from '../../../mocks/lessonData'
import { server } from '../../../mocks/node'
import { resetWordTestMock, WORD_TEST_MOCK } from '../../../mocks/wordTestData'
import { hubQuery } from '../../../shared/wordTestHub'
import { hold } from '../../../test/hold'
import { renderRoutes } from '../../../test/render'
import { testLessonsQuery } from './wordTestApi'

// 단어시험 진입점은 학원 설정(features.wordTest·허용 반)만 따른다(#227 — 코드 스위치 #191 삭제).
// 학생 진입점 셋: 홈 진입 줄·S-05 진입 줄(허브 조회)·하단 "시험" 탭(단어시험 회차 목록 조회).
// 기능 꺼짐·허용 반 밖이면 서버가 404 FEATURE_DISABLED — 셋 다 없다. 교사 T-05 묶음 숨김은 teacher/wordtest 테스트가 본다

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetAdminMock()
  resetWordTestMock()
  setMockSession('student')
})

afterEach(() => {
  server.events.removeAllListeners()
})

const tabLabels = () =>
  within(screen.getByRole('navigation'))
    .getAllByRole('link')
    .map((tab) => tab.textContent)

describe('학원 기능 켜짐', () => {
  it('홈: 진입 줄과 하단 탭 네 칸(홈·회차·단어·시험), 시험 탭을 누르면 단어시험 목록', async () => {
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/'] })
    expect(await screen.findByRole('link', { name: /^단어시험/ })).toBeInTheDocument()
    const exam = await within(screen.getByRole('navigation')).findByRole('link', { name: '시험' })
    expect(exam).toHaveAttribute('href', '/word-tests')
    // 회차 탭은 밀린 수 배지 글자가 붙는다("2회차")
    expect(tabLabels()).toHaveLength(4)

    await user.click(exam)
    expect(await screen.findByRole('heading', { level: 1, name: '단어시험' })).toBeInTheDocument()
  })

  it('시험 회차 목록을 받는 중·못 받으면 탭은 세 칸(누를 수 없는 탭을 두지 않음)', async () => {
    server.use(http.get('*/api/v1/word-tests/lessons', () => hold()))
    renderRoutes(routes, { initialEntries: ['/'] })
    await screen.findByText('오늘 단어')
    expect(tabLabels()).toHaveLength(3)
    expect(screen.queryByRole('link', { name: '시험' })).not.toBeInTheDocument()
  })
})

describe('학원 기능 꺼짐·허용 반 밖(404 FEATURE_DISABLED)', () => {
  beforeEach(() => {
    WORD_TEST_MOCK.featureEnabled = false
  })

  it('홈: 진입 줄이 없고 하단 탭은 홈·회차·단어 세 칸', async () => {
    const asked: string[] = []
    server.events.on('response:mocked', ({ request, response }) => {
      if (request.url.includes('word-tests'))
        asked.push(`${new URL(request.url).pathname} ${response.status}`)
    })
    const { client } = renderRoutes(routes, { initialEntries: ['/'] })
    await screen.findByText('오늘 단어')
    // 두 조회(허브·회차 목록)가 404를 받아 쿼리가 오류가 된 뒤에도 없어야 한다(응답 도착만 보면 화면 반영 전에 검사가 끝난다)
    await vi.waitFor(() => {
      expect(client.getQueryState(testLessonsQuery.queryKey)?.status).toBe('error')
      const hubs = client.getQueryCache().findAll({ queryKey: ['student', 'wordTest', 'hub'] })
      expect(hubs.map((query) => query.state.status)).toEqual(['error'])
    })
    await act(async () => {})

    expect(screen.queryByRole('link', { name: /^단어시험/ })).not.toBeInTheDocument()
    const tabs = tabLabels()
    expect(tabs).toHaveLength(3)
    expect(tabs[0]).toMatch(/^홈$/)
    expect(tabs[1]).toMatch(/회차$/)
    expect(tabs[2]).toMatch(/^단어$/)
    expect(asked.every((line) => line.endsWith(' 404'))).toBe(true)
  })

  it('화면을 옮겨 탭이 다시 붙어도 404인 회차 목록을 다시 부르지 않는다', async () => {
    const user = userEvent.setup()
    let listCalls = 0
    server.events.on('request:start', ({ request }) => {
      if (new URL(request.url).pathname === '/api/v1/word-tests/lessons') listCalls += 1
    })
    const { client } = renderRoutes(routes, { initialEntries: ['/'] })
    await screen.findByText('오늘 단어')
    await vi.waitFor(() =>
      expect(client.getQueryState(testLessonsQuery.queryKey)?.status).toBe('error'),
    )

    await user.click(within(screen.getByRole('navigation')).getByRole('link', { name: /회차/ }))
    await screen.findByRole('region', { name: '겨울 1' })
    await user.click(within(screen.getByRole('navigation')).getByRole('link', { name: '홈' }))
    await screen.findByText('오늘 단어')
    expect(listCalls).toBe(1)
    expect(tabLabels()).toHaveLength(3)
  })

  it('회차 화면(S-05): 진입 줄이 없다', async () => {
    vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
    vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
    const { client } = renderRoutes(routes, { initialEntries: [`/lessons/${LESSON_MOCK.code}`] })
    expect(await screen.findByRole('region', { name: /^지문 \d+ 듣기$/ })).toBeInTheDocument()
    await vi.waitFor(() =>
      expect(client.getQueryState(hubQuery(LESSON_MOCK.code).queryKey)?.status).toBe('error'),
    )
    await act(async () => {})
    expect(screen.queryByRole('link', { name: /^단어시험/ })).not.toBeInTheDocument()
  })
})
