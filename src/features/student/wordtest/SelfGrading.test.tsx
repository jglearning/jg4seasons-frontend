import { act, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../../app/routes'
import { resetAuthMock, setMockSession } from '../../../mocks/handlers'
import { server } from '../../../mocks/node'
import {
  answerKeyItems,
  mockItemTotal,
  resetWordTestMock,
  seedSelfSubmission,
} from '../../../mocks/wordTestData'
import { hold } from '../../../test/hold'
import { renderRoutes } from '../../../test/render'
import { COPY } from './wordTestCopy'

// 스스로 채점(#220) — 정답 보기·틀린 번호 표시(W-4)와 결과(W-5). 목: 스스로 채점 학원(기본),
// seedSelfSubmission(회차, 영역)이 표시 대기(confirming) 제출을, 틀린 번호를 주면 표시 끝(graded) 제출을 만든다
const CODE = 'L2-B1-03'
const HUB = `/lessons/${CODE}/word-test`
const PATH_B = `${HUB}/b`
const TOTAL_B = mockItemTotal(CODE, 'B')
const KEY_B = answerKeyItems('B', TOTAL_B)

let marksBodies: Array<{ wrongNos: number[] }>

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
  resetAuthMock()
  resetWordTestMock()
  setMockSession('student')
  marksBodies = []
  server.events.on('request:start', async ({ request }) => {
    if (request.method === 'PUT' && request.url.includes('/self-marks'))
      marksBodies.push(JSON.parse(await request.clone().text()))
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

/** 허브에서 B 줄을 눌러 들어온다(뒤로 가면 허브) */
async function openFromHub(section = '철자 쓰기') {
  const user = userEvent.setup()
  const rendered = renderRoutes(routes, { initialEntries: [HUB] })
  const head = await screen.findByRole('heading', { level: 2, name: section })
  await user.click(within(head.closest('section') as HTMLElement).getByRole('link'))
  return { user, ...rendered }
}

const markRow = (no: number) =>
  screen.getByRole('button', { name: new RegExp(`^${no}번 `) }) as HTMLButtonElement
/** 정답(answer-key)이 와서 번호 줄이 그려질 때까지 */
const rowsReady = () => screen.findByRole('button', { name: /^1번 / })
const saveButton = () => screen.getByRole('button', { name: /^저장 \(/ })

describe('정답 보기·틀린 번호 표시(W-4)', () => {
  it('처음: 제목·안내·내 사진, 번호 줄은 정답 순서대로 모두 맞음, 저장은 "모두 맞음"', async () => {
    seedSelfSubmission(CODE, 'B')
    await openFromHub()
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    await rowsReady()
    expect(screen.getByText(COPY.markGuide)).toBeInTheDocument()
    expect(
      await screen.findByRole('button', { name: `${COPY.myPhoto} ${COPY.zoom}` }),
    ).toBeVisible()

    const rows = screen.getAllByRole('button', { pressed: false, name: /^\d+번 / })
    expect(rows).toHaveLength(TOTAL_B)
    // B: 정답(영어) + 회색 뜻(문제)
    expect(markRow(1)).toHaveAccessibleName(`1번 ${KEY_B[0].answer}, ${COPY.markRight}`)
    expect(within(markRow(1)).getByText(KEY_B[0].prompt)).toBeInTheDocument()
    expect(saveButton()).toHaveTextContent(COPY.save(0))
  })

  it('줄을 누르면 틀림(aria-pressed·읽는 이름·개수), 다시 누르면 풀린다', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()

    await user.click(markRow(7))
    expect(markRow(7)).toHaveAttribute('aria-pressed', 'true')
    expect(markRow(7)).toHaveAccessibleName(`7번 ${KEY_B[6].answer}, ${COPY.markWrong}`)
    expect(saveButton()).toHaveTextContent(COPY.save(1))

    await user.click(markRow(7))
    expect(markRow(7)).toHaveAttribute('aria-pressed', 'false')
    expect(saveButton()).toHaveTextContent(COPY.save(0))
  })

  it('저장: 틀린 번호를 순서대로 보내고 결과(W-5) — 서버 점수, 틀린 번호 목록', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()
    await user.click(markRow(14))
    await user.click(markRow(7))
    await user.click(saveButton())

    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.resultTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    expect(marksBodies).toEqual([{ wrongNos: [7, 14] }])
    expect(screen.getByText(`${TOTAL_B - 2} / ${TOTAL_B}`)).toBeInTheDocument()
    const wrong = screen.getByRole('region', { name: COPY.wrongCount(2) })
    expect(within(wrong).getByText(KEY_B[6].answer)).toBeInTheDocument()
    expect(within(wrong).getByText(KEY_B[13].answer)).toBeInTheDocument()
    expect(screen.queryByText(COPY.allCorrect)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: COPY.otherSections })).toHaveAttribute('href', HUB)
    expect(screen.getByText(COPY.selfNote)).toBeInTheDocument()
  })

  it('틀린 번호 0개로 저장하면 먼저 묻는다 — "다시 볼게요"는 닫기만, "저장"이면 빈 목록 저장 → 모두 맞았어요', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()

    await user.click(saveButton())
    let sheet = screen.getByRole('alertdialog', { name: COPY.confirmAllTitle })
    await user.click(within(sheet).getByRole('button', { name: COPY.confirmAllBack }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(marksBodies).toEqual([])

    await user.click(saveButton())
    sheet = screen.getByRole('alertdialog', { name: COPY.confirmAllTitle })
    await user.click(within(sheet).getByRole('button', { name: COPY.confirmAllSave }))
    expect(await screen.findByText(COPY.allCorrect)).toBeInTheDocument()
    expect(marksBodies).toEqual([{ wrongNos: [] }])
    expect(screen.getByText(`${TOTAL_B} / ${TOTAL_B}`)).toBeInTheDocument()
  })

  it('저장 중에는 "저장하는 중"이고 두 번 보내지 않는다', async () => {
    seedSelfSubmission(CODE, 'B')
    server.use(http.put('*/api/v1/word-tests/submissions/:id/self-marks', () => hold()))
    const { user } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()
    await user.click(markRow(3))
    await user.click(saveButton())

    const saving = screen.getByRole('button', { name: COPY.saving })
    expect(saving).toHaveAttribute('aria-disabled', 'true')
    await user.click(saving)
    expect(marksBodies).toHaveLength(1)
  })

  it('저장 실패: 버튼 위 안내, 표시는 그대로, 다시 누르면 저장된다', async () => {
    seedSelfSubmission(CODE, 'B')
    server.use(
      http.put(
        '*/api/v1/word-tests/submissions/:id/self-marks',
        () =>
          HttpResponse.json(
            { title: '오류', status: 500, code: 'INTERNAL', requestId: 'r1' },
            { status: 500, headers: { 'Content-Type': 'application/problem+json' } },
          ),
        { once: true },
      ),
    )
    const { user } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()
    await user.click(markRow(5))
    await user.click(saveButton())

    expect(await screen.findByText(COPY.saveFailed)).toBeInTheDocument()
    expect(markRow(5)).toHaveAttribute('aria-pressed', 'true')
    expect(saveButton()).toHaveTextContent(COPY.save(1))

    await user.click(saveButton())
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.resultTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    expect(marksBodies.at(-1)).toEqual({ wrongNos: [5] })
  })

  it('틀림이 있을 때 뒤로: 확인 시트 — "계속 표시하기"는 머물고(표시 그대로), "나가기"면 허브', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user, router } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()
    await user.click(markRow(2))

    await user.click(screen.getByRole('button', { name: '뒤로' }))
    let sheet = await screen.findByRole('alertdialog', { name: COPY.leaveTitle })
    expect(sheet).toHaveAccessibleDescription(COPY.leaveDetail)
    await user.click(within(sheet).getByRole('button', { name: COPY.leaveStay }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe(PATH_B)
    expect(markRow(2)).toHaveAttribute('aria-pressed', 'true')

    await user.click(screen.getByRole('button', { name: '뒤로' }))
    sheet = await screen.findByRole('alertdialog', { name: COPY.leaveTitle })
    await user.click(within(sheet).getByRole('button', { name: COPY.leaveGo }))
    expect(await screen.findByText(COPY.hubState.awaiting_mark)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(HUB)
  })

  it('브라우저·안드로이드 뒤로(기록 이동)도 같은 확인 시트', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user, router } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()
    await user.click(markRow(4))

    await act(() => router.navigate(-1))
    expect(await screen.findByRole('alertdialog', { name: COPY.leaveTitle })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe(PATH_B)
  })

  it('A 영역: "뜻이 같으면 맞음이에요", 다른 정답 줄, 회색 뜻 없음', async () => {
    seedSelfSubmission(CODE, 'A')
    await openFromHub('뜻 쓰기')
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('뜻 쓰기') })
    await rowsReady()
    expect(screen.getByText(COPY.markSameMeaning)).toBeInTheDocument()
    const key = answerKeyItems('A', mockItemTotal(CODE, 'A'))
    const withAccepted = key.find((item) => item.accepted.length > 0)!
    expect(
      within(markRow(withAccepted.no)).getByText(COPY.markAccepted(withAccepted.accepted)),
    ).toBeInTheDocument()
    // A는 문제(영어 단어)를 보이지 않는다
    expect(within(markRow(1)).queryByText(key[0].prompt)).not.toBeInTheDocument()
  })

  it('D 영역은 회색 힌트, C 영역은 정답만', async () => {
    seedSelfSubmission(CODE, 'D')
    seedSelfSubmission(CODE, 'C')
    const { user } = await openFromHub('관련어')
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('관련어') })
    await rowsReady()
    const keyD = answerKeyItems('D', mockItemTotal(CODE, 'D'))
    expect(within(markRow(1)).getByText(keyD[0].hint!)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '뒤로' }))
    const head = await screen.findByRole('heading', { level: 2, name: '짧은 글' })
    await user.click(within(head.closest('section') as HTMLElement).getByRole('link'))
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('짧은 글') })
    await rowsReady()
    const keyC = answerKeyItems('C', mockItemTotal(CODE, 'C'))
    expect(markRow(1).textContent).toBe(`1${keyC[0].answer}${COPY.markRight}`)
  })

  it('내 사진 크게 보기: 전체 화면 사진 + 안내, 닫으면 표시 화면 그대로', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user } = await openFromHub()
    await user.click(await screen.findByRole('button', { name: `${COPY.myPhoto} ${COPY.zoom}` }))
    const viewer = screen.getByRole('dialog', { name: COPY.myPhoto })
    expect(within(viewer).getByRole('img', { name: COPY.myPhoto })).toBeInTheDocument()
    expect(viewer).toHaveAccessibleDescription(COPY.zoomHint)
    expect(within(viewer).getByRole('button', { name: '닫기' })).toHaveFocus()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(markRow(1)).toBeInTheDocument()
  })

  it('표시는 기기에 남기지 않는다(localStorage·sessionStorage 그대로)', async () => {
    seedSelfSubmission(CODE, 'B')
    const { user } = await openFromHub()
    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })
    await rowsReady()
    const before = [localStorage.length, sessionStorage.length]
    await user.click(markRow(1))
    await user.click(markRow(9))
    expect([localStorage.length, sessionStorage.length]).toEqual(before)
  })
})

describe('스스로 채점 결과(W-5)', () => {
  it('허브 "결과 보기"로 들어오면 서버가 저장한 틀린 번호로 결과', async () => {
    seedSelfSubmission(CODE, 'B', [3, 8])
    await openFromHub()
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.resultTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    const wrong = await screen.findByRole('region', { name: COPY.wrongCount(2) })
    expect(within(wrong).getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText(`${TOTAL_B - 2} / ${TOTAL_B}`)).toBeInTheDocument()
  })

  it('표시 고치기: 정답 표시로 가고 저장된 틀린 번호가 눌린 채, 다시 저장하면 고친 결과', async () => {
    seedSelfSubmission(CODE, 'B', [3, 8])
    const { user } = await openFromHub()
    await user.click(await screen.findByRole('button', { name: COPY.fixMarks }))

    await screen.findByRole('heading', { level: 1, name: COPY.markTitle('철자 쓰기') })

    await rowsReady()
    expect(markRow(3)).toHaveAttribute('aria-pressed', 'true')
    expect(markRow(8)).toHaveAttribute('aria-pressed', 'true')
    expect(markRow(1)).toHaveAttribute('aria-pressed', 'false')
    expect(saveButton()).toHaveTextContent(COPY.save(2))

    await user.click(markRow(8))
    await user.click(saveButton())
    expect(await screen.findByRole('region', { name: COPY.wrongCount(1) })).toBeInTheDocument()
    expect(marksBodies).toEqual([{ wrongNos: [3] }])
  })

  it('사진 다시 찍기: 확인 시트 — "취소"는 닫기만, "다시 찍기"면 찍기 화면', async () => {
    seedSelfSubmission(CODE, 'B', [])
    const { user } = await openFromHub()
    expect(await screen.findByText(COPY.allCorrect)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: COPY.retakePhoto }))
    let sheet = screen.getByRole('alertdialog', { name: COPY.retakeTitle })
    expect(sheet).toHaveAccessibleDescription(COPY.retakeDetail)
    await user.click(within(sheet).getByRole('button', { name: COPY.retakeCancel }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: COPY.retakePhoto }))
    sheet = screen.getByRole('alertdialog', { name: COPY.retakeTitle })
    await user.click(within(sheet).getByRole('button', { name: COPY.retakeGo }))
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.submitTitle('철자 쓰기') }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: COPY.take })).toBeInTheDocument()
  })
})
