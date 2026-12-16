import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../../app/routes'
import { resetAuthMock, setMockSession } from '../../../mocks/handlers'
import { server } from '../../../mocks/node'
import {
  answerKeyItems,
  mockItemTotal,
  resetWordTestMock,
  seedSelfSubmission,
  seedViewSubmission,
  WORD_TEST_MOCK,
} from '../../../mocks/wordTestData'
import { renderRoutes } from '../../../test/render'
import { COPY } from './wordTestCopy'

// 정답만 보기(#252, BE #163 view) — 허브 submitted 줄, 업로드 뒤 정답만(표시·점수 없음), 사진 다시 찍기.
// 목: seedViewSubmission(회차, 영역)이 submitted 제출을, WORD_TEST_MOCK.gradingMode = 'view'면 새 제출이 submitted
vi.mock('./resizeImage', () => ({
  resizeImage: vi.fn(
    async () => new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }),
  ),
}))

const CODE = 'L2-B1-03'
const HUB = `/lessons/${CODE}/word-test`
const TOTAL_B = mockItemTotal(CODE, 'B')
const KEY_B = answerKeyItems('B', TOTAL_B)

let requests: string[]

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetWordTestMock()
  setMockSession('student')
  Object.defineProperty(URL, 'createObjectURL', {
    value: vi.fn(() => 'blob:photo'),
    configurable: true,
    writable: true,
  })
  Object.defineProperty(URL, 'revokeObjectURL', {
    value: vi.fn(),
    configurable: true,
    writable: true,
  })
  requests = []
  server.events.on('request:start', ({ request }) => {
    requests.push(`${request.method} ${new URL(request.url).pathname}`)
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

const row = (name: string) =>
  screen.getByRole('heading', { level: 2, name }).closest('section') as HTMLElement
const rowAction = (name: string) => within(row(name)).getByRole('link')
const isPrimary = (el: HTMLElement) => /primary/.test(el.className)
const answerList = () =>
  screen
    .getAllByRole('list')
    .find((list) => within(list).queryByText(KEY_B[0].answer) !== null) as HTMLElement

async function openFromHub(section = '철자 쓰기') {
  const user = userEvent.setup()
  const rendered = renderRoutes(routes, { initialEntries: [HUB] })
  await screen.findByRole('heading', { level: 2, name: section })
  await user.click(rowAction(section))
  return { user, ...rendered }
}

describe('허브의 정답만 보기 줄', () => {
  it('submitted: "사진 냈어요" + 보조 버튼 "정답 보기", 원은 완료, 완료로 센다', async () => {
    seedViewSubmission(CODE, 'B')
    renderRoutes(routes, { initialEntries: [HUB] })
    await screen.findByRole('heading', { level: 2, name: '철자 쓰기' })

    expect(row('철자 쓰기')).toHaveTextContent(COPY.hubState.submitted)
    expect(rowAction('철자 쓰기')).toHaveTextContent(COPY.hubView)
    expect(rowAction('철자 쓰기')).toHaveAttribute('href', `${HUB}/b`)
    expect(isPrimary(rowAction('철자 쓰기'))).toBe(false)
    expect(row('철자 쓰기').querySelector('[data-state]')).toHaveAttribute('data-state', 'done')
    // 점수 없음
    expect(within(row('철자 쓰기')).queryByText(/점수/)).not.toBeInTheDocument()
    expect(screen.getByText(COPY.hubProgress(4, 1))).toBeInTheDocument()
    // 주 버튼은 맨 앞 아직 안 낸 A
    expect(isPrimary(rowAction('뜻 쓰기'))).toBe(true)
  })

  it('done과 submitted만 남으면 "다 했어요"', async () => {
    seedSelfSubmission(CODE, 'A', [1])
    seedViewSubmission(CODE, 'B')
    seedViewSubmission(CODE, 'C')
    seedViewSubmission(CODE, 'D')
    renderRoutes(routes, { initialEntries: [HUB] })
    expect(await screen.findByText(COPY.hubAllDone)).toBeInTheDocument()
    expect(screen.getByText(COPY.hubProgress(4, 4))).toBeInTheDocument()
  })
})

describe('정답만 보기 화면', () => {
  it('허브 "정답 보기": 제목·안내·내 사진·정답 줄(누를 수 없음), 표시·저장·문항 수 없음', async () => {
    seedViewSubmission(CODE, 'B')
    await openFromHub()
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    expect(await screen.findByText(COPY.viewGuide)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `${COPY.myPhoto} ${COPY.zoom}` })).toBeVisible()

    const items = within(answerList()).getAllByRole('listitem')
    expect(items).toHaveLength(TOTAL_B)
    expect(items[0]).toHaveTextContent(`1번 ${KEY_B[0].answer}${KEY_B[0].prompt}`)
    // 줄은 버튼이 아니고 맞음·틀림 글자도 없다
    expect(within(answerList()).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByText(COPY.markRight)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^저장/ })).not.toBeInTheDocument()
    // 정답은 지금 문항이라 제출 total과 다를 수 있다 — 문항 수를 쓰지 않는다
    expect(screen.queryByText(new RegExp(`/ ?${TOTAL_B}|${TOTAL_B}문항`))).not.toBeInTheDocument()

    expect(screen.getByRole('link', { name: COPY.otherSections })).toHaveAttribute('href', HUB)
    expect(requests.some((r) => r.includes('/self-marks'))).toBe(false)
  })

  it('A는 "뜻이 같으면 맞음" 안내', async () => {
    seedViewSubmission(CODE, 'A')
    await openFromHub('뜻 쓰기')
    expect(await screen.findByText(COPY.viewGuide)).toBeInTheDocument()
    expect(screen.getByText(COPY.markSameMeaning)).toBeInTheDocument()
  })

  it('정답 목록이 비어 있으면(문항이 모두 지워짐) 빈 안내, 버튼은 그대로', async () => {
    const id = seedViewSubmission(CODE, 'B')
    server.use(
      http.get('*/api/v1/word-tests/submissions/:id/answer-key', () =>
        HttpResponse.json({ submissionId: id, section: 'B', items: [], imageUrl: null }),
      ),
    )
    await openFromHub()
    expect(await screen.findByText(COPY.viewEmpty)).toBeInTheDocument()
    expect(screen.getByText(COPY.viewEmptyDetail)).toBeInTheDocument()
    expect(screen.queryByText(COPY.viewGuide)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: COPY.otherSections })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: COPY.retakePhoto })).toBeInTheDocument()
  })

  it('"사진 다시 찍기"는 확인 창 없이 찍기 화면으로', async () => {
    seedViewSubmission(CODE, 'B')
    const { user } = await openFromHub()
    await screen.findByText(COPY.viewGuide)
    await user.click(screen.getByRole('button', { name: COPY.retakePhoto }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.submitTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: COPY.take })).toBeInTheDocument()
  })

  it('정답만 보기 학원에서 올리면 바로 정답만(표시 화면 없음), 제출 조회는 한 번에 멈춘다', async () => {
    WORD_TEST_MOCK.gradingMode = 'view'
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: [`${HUB}/b`] })
    await screen.findByRole('button', { name: COPY.take })
    await user.upload(
      screen.getByTestId('photo-input') as HTMLInputElement,
      new File([new Uint8Array([1, 2, 3])], 'page.jpg', { type: 'image/jpeg' }),
    )
    await user.click(await screen.findByRole('button', { name: COPY.send }))

    expect(await screen.findByText(COPY.viewGuide)).toBeInTheDocument()
    expect(screen.queryByText(COPY.markGuide)).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^저장/ })).not.toBeInTheDocument()
    await screen.findByText(KEY_B[0].answer)
    const polls = requests.filter((r) => /^GET \/api\/v1\/word-tests\/submissions\/\d+$/.test(r))
    expect(polls.length).toBeLessThanOrEqual(1)
  })
})
