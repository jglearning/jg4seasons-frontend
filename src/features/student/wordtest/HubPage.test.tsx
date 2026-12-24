import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../../app/routes'
import { resetAuthMock, setMockSession } from '../../../mocks/handlers'
import { server } from '../../../mocks/node'
import { resetWordTestMock, seedSelfSubmission } from '../../../mocks/wordTestData'
import { renderRoutes } from '../../../test/render'
import type { WordTestHub, WordTestHubState } from '../../../shared/wordTestHub'
import { COPY } from './wordTestCopy'

// W-2 회차 허브(#219, 12/11 확정 그림) — 서버 허브(BE #128) 상태 그대로 영역 줄, 문항 없는 영역 숨김,
// 주 버튼은 하나(표시 대기 → 없으면 맨 앞 아직 안 냄). 목: L2-B1-05는 D 문항 없음, L2-B1-03은 네 영역 모두 있음
const HUB = '*/api/v1/word-tests/lessons/:code/hub'

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetWordTestMock()
  setMockSession('student')
})

function renderHub(code = 'L2-B1-05') {
  return renderRoutes(routes, { initialEntries: [`/lessons/${code}/word-test`] })
}

/** 영역 줄(제목 = 영역 이름) */
const row = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement
const rowAction = (name: string) => within(row(name)).getByRole('link')
const circle = (name: string) => row(name).querySelector('[data-state]')
/** 버튼이 주 버튼(레벨 진한 색)인가 — Button의 variant 클래스 */
const isPrimary = (el: HTMLElement) => /primary/.test(el.className)

function hubOf(...states: WordTestHubState[]): WordTestHub {
  return {
    sections: (['A', 'B', 'C', 'D'] as const).map((section, i) =>
      states[i] === 'done'
        ? { section, state: 'done', gradingMode: 'self', submissionId: i + 1, score: 25, total: 29 }
        : {
            section,
            state: states[i],
            gradingMode: states[i] === 'not_started' || states[i] === 'unavailable' ? null : 'self',
            submissionId: states[i] === 'not_started' || states[i] === 'unavailable' ? null : i + 1,
            score: null,
            total: null,
          },
    ),
  }
}

describe('단어 채점 회차 허브(W-2)', () => {
  it('① 처음: 네 영역 "아직 안 냈어요" + "사진 찍기", 주 버튼은 맨 앞 A 하나, 진행 "4영역 중 0영역 완료"', async () => {
    renderHub('L2-B1-03')
    // 제목은 회차 목록, 영역 줄은 허브 — 따로 도착하는 두 응답이라 각각 기다린다(#297)
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Reading Day 3 단어 채점' }),
    ).toBeInTheDocument()
    expect(screen.getByText('L2-B1-03')).toBeInTheDocument()
    expect(await screen.findByText(COPY.hubProgress(4, 0))).toBeInTheDocument()

    for (const name of ['뜻 쓰기', '철자 쓰기', '짧은 글', '관련어']) {
      expect(row(name)).toHaveTextContent(COPY.hubState.not_started)
      expect(rowAction(name)).toHaveTextContent(COPY.hubTake)
    }
    expect(isPrimary(rowAction('뜻 쓰기'))).toBe(true)
    expect(['철자 쓰기', '짧은 글', '관련어'].map((n) => isPrimary(rowAction(n)))).toEqual([
      false,
      false,
      false,
    ])
    expect(rowAction('철자 쓰기')).toHaveAttribute('href', '/lessons/L2-B1-03/word-test/b')
    expect(rowAction('뜻 쓰기')).toHaveAccessibleName(`뜻 쓰기 ${COPY.hubTake}`)
  })

  it('② 섞임: 문항 없는 D는 숨기고 분모 3, A 점수 + "결과 보기", B 표시 대기가 주 버튼 + 고리, C는 보조', async () => {
    seedSelfSubmission('L2-B1-05', 'A', [3, 8, 12, 20])
    seedSelfSubmission('L2-B1-05', 'B')
    renderHub('L2-B1-05')
    await screen.findByRole('heading', { level: 2, name: '뜻 쓰기' })

    expect(screen.queryByRole('heading', { level: 2, name: '관련어' })).not.toBeInTheDocument()
    expect(screen.getByText(COPY.hubProgress(3, 1))).toBeInTheDocument()

    expect(row('뜻 쓰기')).toHaveTextContent(COPY.hubState.done)
    expect(within(row('뜻 쓰기')).getByText(/25 \/ 29/)).toHaveTextContent('점수 25 / 29')
    expect(rowAction('뜻 쓰기')).toHaveTextContent(COPY.openResult)
    expect(circle('뜻 쓰기')).toHaveAttribute('data-state', 'done')

    expect(row('철자 쓰기')).toHaveTextContent(COPY.hubState.awaiting_mark)
    expect(rowAction('철자 쓰기')).toHaveTextContent(COPY.hubMark)
    expect(isPrimary(rowAction('철자 쓰기'))).toBe(true)
    expect(circle('철자 쓰기')).toHaveAttribute('data-state', 'current')
    expect(row('철자 쓰기')).toHaveAttribute('data-state', 'awaiting_mark')

    expect(rowAction('짧은 글')).toHaveTextContent(COPY.hubTake)
    expect(isPrimary(rowAction('짧은 글'))).toBe(false)
    expect(isPrimary(rowAction('뜻 쓰기'))).toBe(false)
  })

  it('③ 문항 있는 영역이 모두 done이면 맨 위 "이 회차 채점을 다 했어요", 주 버튼 없음', async () => {
    server.use(http.get(HUB, () => HttpResponse.json(hubOf('done', 'done', 'done', 'done'))))
    renderHub()
    expect(await screen.findByText(COPY.hubAllDone)).toBeInTheDocument()
    expect(screen.getByText(COPY.hubProgress(4, 4))).toBeInTheDocument()
    const actions = within(screen.getByRole('list')).getAllByRole('link')
    expect(actions).toHaveLength(4)
    expect(actions.every((a) => a.textContent === COPY.openResult && !isPrimary(a))).toBe(true)
  })

  it('AI 채점 영역: 채점 중은 버튼 없이 "채점 중", 다시 찍기(retake)는 "다시 찍기"', async () => {
    server.use(
      http.get(HUB, () => HttpResponse.json(hubOf('grading', 'retake', 'done', 'unavailable'))),
    )
    renderHub()
    await screen.findByRole('heading', { level: 2, name: '뜻 쓰기' })
    expect(row('뜻 쓰기')).toHaveTextContent(COPY.hubState.grading)
    expect(within(row('뜻 쓰기')).queryByRole('link')).not.toBeInTheDocument()
    expect(rowAction('철자 쓰기')).toHaveTextContent(COPY.retake)
    expect(screen.getByText(COPY.hubProgress(3, 1))).toBeInTheDocument()
  })

  // 옛 앱이 다음에 더해진 state를 받은 경우(#252) — 글자 없는 버튼 대신 버튼 없음 + 중립 문구 + 빈 원,
  // 주 버튼은 다음 줄로 넘어가고 완료로 세지 않는다
  it('모르는 state는 버튼 없이 중립 문구, 원은 open, 완료로 세지 않음', async () => {
    const hub = hubOf('not_started', 'not_started', 'done', 'unavailable')
    server.use(
      http.get(HUB, () =>
        HttpResponse.json({
          sections: hub.sections.map((s, i) => (i === 0 ? { ...s, state: 'mystery' } : s)),
        }),
      ),
    )
    renderHub()
    await screen.findByRole('heading', { level: 2, name: '뜻 쓰기' })
    expect(row('뜻 쓰기')).toHaveTextContent(COPY.hubUnknown)
    expect(within(row('뜻 쓰기')).queryByRole('link')).not.toBeInTheDocument()
    expect(circle('뜻 쓰기')).toHaveAttribute('data-state', 'open')
    expect(isPrimary(rowAction('철자 쓰기'))).toBe(true)
    expect(screen.getByText(COPY.hubProgress(3, 1))).toBeInTheDocument()
  })

  it('모든 영역이 문항 없음이면 빈 안내', async () => {
    server.use(
      http.get(HUB, () =>
        HttpResponse.json(hubOf('unavailable', 'unavailable', 'unavailable', 'unavailable')),
      ),
    )
    renderHub()
    expect(await screen.findByText(COPY.hubEmpty)).toBeInTheDocument()
    expect(screen.queryByText(/영역 중/)).not.toBeInTheDocument()
  })

  it('잠긴 회차(423)는 안내 + 홈으로, 영역 줄 없음', async () => {
    renderHub('L2-B1-09')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '홈으로' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { level: 2 })).not.toBeInTheDocument()
  })

  it('"사진 찍기"를 누르면 그 영역 제출 화면(영역 이름 제목·안내)', async () => {
    const user = userEvent.setup()
    const { router } = renderHub('L2-B1-03')
    await screen.findByRole('heading', { level: 2, name: '짧은 글' })

    await user.click(rowAction('짧은 글'))

    expect(router.state.location.pathname).toBe('/lessons/L2-B1-03/word-test/c')
    expect(
      await screen.findByRole('heading', { level: 1, name: '짧은 글 사진 올리기' }),
    ).toBeVisible()
    expect(await screen.findByText(COPY.guide('C')[0])).toBeInTheDocument()
  })
})
