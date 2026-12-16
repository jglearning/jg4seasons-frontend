import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import QRCode from 'qrcode'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { InitialEntry } from 'react-router'
import { ApiError, NetworkError } from '../../api/errors'
import { renderRoutes } from '../../test/render'
import { CodeCardsAction, type CardLookupItem } from './CodeCardsDialog'

// 반 학생 카드 보기 창(A-02·T-02 공용, BE #158). 번호는 창 안에서만, 지역 state만, 닫기·뒤로가기·pagehide 때 지움

const KLASS = {
  name: '겨울 그린 A반',
  accessCode: 'GRNA2025',
  level: { code: 'L2', colorHex: '#1F7A4F' },
  season: '겨울',
}

const ITEMS: CardLookupItem[] = [
  { id: 301, name: '김민준', personalCode: '5092' },
  { id: 302, name: '이서연', personalCode: null },
  { id: 303, name: '박지호', personalCode: '0482' },
]

let load: ReturnType<typeof vi.fn<() => Promise<CardLookupItem[]>>>
let reissued: number[]

beforeEach(() => {
  load = vi.fn(() => Promise.resolve(ITEMS))
  reissued = []
})

afterEach(() => {
  vi.restoreAllMocks()
})

function Host() {
  return (
    <main>
      <h1>반 화면</h1>
      <CodeCardsAction
        classId={12}
        klass={KLASS}
        load={load}
        notFound="카드를 볼 수 없음. 끝난 반이거나 담당 반이 아님"
        missingAction={(s, close) => (
          <button
            type="button"
            onClick={() => {
              reissued.push(s.id)
              close()
            }}
          >
            {s.name} 재발급
          </button>
        )}
      />
    </main>
  )
}

function renderAt(entry: InitialEntry = '/') {
  return renderRoutes([{ path: '/', element: <Host /> }], { initialEntries: [entry] })
}

/** 이 주소로 만든 QR의 검은 칸을 QrSvg 경로와 같은 꼴로(여백 2칸) — students.test.tsx와 같음 */
function qrPath(text: string): string {
  const modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules
  let d = ''
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.get(row, col)) d += `M${col + 2},${row + 2}h1v1h-1z`
  return d
}

/** 포털(인쇄용 카드)까지 포함한 화면 전체에 번호 글자가 없는지 */
function expectNoCodes() {
  expect(document.body.textContent).not.toContain('5092')
  expect(document.body.textContent).not.toContain('0482')
}

async function openCards(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' }))
  await user.click(screen.getByRole('button', { name: '번호 보기' }))
  return screen.findByRole('dialog', { name: '겨울 그린 A반 학생 카드' })
}

describe('반 학생 카드 보기 창', () => {
  it('열기 전 확인 한 줄 — 번호 보기를 눌러야 요청한다(취소하면 요청 없음)', async () => {
    renderAt()
    const user = userEvent.setup()
    expectNoCodes()

    await user.click(screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' }))
    expect(screen.getByRole('group', { name: '겨울 그린 A반 카드 보기 확인' })).toHaveTextContent(
      '학생 개인 코드가 화면에 크게 보임',
    )
    await user.click(screen.getByRole('button', { name: '취소' }))
    expect(load).not.toHaveBeenCalled()

    const dialog = await openCards(user)
    expect(load).toHaveBeenCalledTimes(1)
    expect(within(dialog).getByRole('table', { name: '개인 코드' })).toHaveTextContent('5092')
    expect(within(dialog).getByRole('button', { name: '닫기' })).toHaveFocus()
  })

  it('번호가 null인 학생은 카드에서 빼고 안내 + 한 명 재발급 자리', async () => {
    renderAt()
    const user = userEvent.setup()
    const dialog = await openCards(user)

    const missing = within(dialog).getByRole('region', { name: '번호를 다시 볼 수 없는 학생' })
    expect(missing).toHaveTextContent(
      '1명은 번호를 불러오지 못해 카드에서 뺌. 카드가 필요하면 한 명씩 재발급',
    )
    expect(missing).toHaveTextContent('이서연')
    const table = within(dialog).getByRole('table', { name: '개인 코드' })
    expect(table).not.toHaveTextContent('이서연')
    expect(within(table).getAllByRole('row')).toHaveLength(3) // 머리 + 2명
    expect(within(dialog).getByRole('button', { name: '카드 인쇄 2장' })).toBeInTheDocument()

    // 인쇄용 카드도 번호 있는 학생만
    const sheets = [...document.body.querySelectorAll(':scope > [aria-hidden="true"]')]
    expect(sheets).toHaveLength(1)
    expect(sheets[0]!.children).toHaveLength(2)
    expect(sheets[0]).not.toHaveTextContent('이서연')

    await user.click(within(missing).getByRole('button', { name: '이서연 재발급' }))
    expect(reissued).toEqual([302])
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expectNoCodes()
  })

  it('학생이 없는 반 — 안내만, 인쇄 막음', async () => {
    load = vi.fn(() => Promise.resolve([]))
    renderAt()
    const user = userEvent.setup()
    const dialog = await openCards(user)
    expect(dialog).toHaveTextContent('이 반에 학생 없음')
    expect(within(dialog).queryByRole('table')).not.toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '카드 인쇄 0장' })).toBeDisabled()
  })

  it('카드 인쇄는 window.print', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    renderAt()
    const user = userEvent.setup()
    const dialog = await openCards(user)
    const button = within(dialog).getByRole('button', { name: '카드 인쇄 2장' })
    await waitFor(() => expect(button).toBeEnabled()) // QR 라이브러리 불러오기
    await user.click(button)
    expect(print).toHaveBeenCalledTimes(1)
  })

  // 한 학생에게 다시 줄 때(교사 주 용도): 줄의 QR → 화면에 그 학생 QR, 인쇄 → 그 학생 카드 1장
  it('줄의 QR — 그 학생 입장 QR(# 뒤 두 코드)을 크게, 목록으로 돌아오면 그 줄 버튼에 포커스', async () => {
    renderAt()
    const user = userEvent.setup()
    const dialog = await openCards(user)
    const qrButton = within(dialog).getByRole('button', { name: '박지호 QR 보기' })
    await waitFor(() => expect(qrButton).toBeEnabled()) // QR 라이브러리
    await user.click(qrButton)

    expect(within(dialog).queryByRole('table')).not.toBeInTheDocument()
    const qr = within(dialog).getByRole('img', { name: '박지호 입장 QR 코드' })
    expect(qr.querySelector('path')?.getAttribute('d')).toBe(
      qrPath(`${window.location.origin}/join#c=GRNA2025&p=0482`),
    )
    // 인쇄 카드와 같은 모양: 서비스 이름·레벨 칩·반·이름·두 코드·안내
    const card = qr.closest('[data-level]')!
    expect(card).toHaveStyle({ '--level': '#1F7A4F' })
    expect(card).toHaveTextContent('제이G 4 Seasons')
    expect(card).toHaveTextContent('그린 · 겨울')
    expect(card).toHaveTextContent('겨울 그린 A반')
    expect(card).toHaveTextContent('박지호')
    expect([...card.querySelectorAll('dl > div')].map((d) => d.textContent)).toEqual([
      '가입 코드GRNA2025',
      '개인 코드0482',
    ])
    expect(card).toHaveTextContent("찍고 '들어가기'를 눌러요")
    expect(card).toHaveTextContent('카드 사진은 남에게 보내지 마세요')
    expect(within(dialog).getByRole('button', { name: '목록으로' })).toHaveFocus()

    await user.click(within(dialog).getByRole('button', { name: '목록으로' }))
    expect(within(dialog).getByRole('table', { name: '개인 코드' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: '박지호 QR 보기' })).toHaveFocus()
  })

  it('줄의 인쇄 — 인쇄하는 동안 그 학생 카드 1장만, 인쇄 창이 닫히면 다시 모두', async () => {
    const sheetCards = () =>
      document.body.querySelector(':scope > [aria-hidden="true"]')?.children.length ?? 0
    let printedCards = -1
    let printedText = ''
    vi.spyOn(window, 'print').mockImplementation(() => {
      printedCards = sheetCards()
      printedText = document.body.querySelector(':scope > [aria-hidden="true"]')!.textContent!
    })
    renderAt()
    const user = userEvent.setup()
    const dialog = await openCards(user)
    const button = within(dialog).getByRole('button', { name: '김민준 카드 1장 인쇄' })
    await waitFor(() => expect(button).toBeEnabled())
    await user.click(button)

    expect(printedCards).toBe(1)
    expect(printedText).toContain('김민준')
    expect(printedText).toContain('5092')
    expect(printedText).not.toContain('박지호')
    act(() => {
      window.dispatchEvent(new Event('afterprint'))
    })
    expect(sheetCards()).toBe(2)
    expect(load).toHaveBeenCalledTimes(1) // 다시 요청하지 않음
  })

  it('번호 보기를 연타해도 요청은 한 번', async () => {
    let resolve: (items: CardLookupItem[]) => void = () => {}
    load = vi.fn(() => new Promise<CardLookupItem[]>((r) => (resolve = r)))
    renderAt()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' }))
    const show = screen.getByRole('button', { name: '번호 보기' })
    // 버튼이 막히기 전(같은 렌더 안)의 두 번째 클릭도 무시
    fireEvent.click(show)
    fireEvent.click(show)
    fireEvent.click(show)
    expect(load).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: '불러오는 중' })).toBeDisabled()
    await act(async () => resolve(ITEMS))
    expect(await screen.findByRole('dialog')).toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(1)
  })

  // #215와 같은 방식: 창은 방문 기록 하나
  it('뒤로가기는 창만 닫고 화면은 그대로, 번호는 DOM에서 사라진다', async () => {
    const { router } = renderAt()
    const user = userEvent.setup()
    const before = router.state.location.key
    await openCards(user)
    // 주소는 그대로, state에 반 id만(번호·이름 없음)
    expect(router.state.location.pathname).toBe('/')
    expect(router.state.location.search).toBe('')
    expect(router.state.location.hash).toBe('')
    expect(router.state.location.state).toEqual({ codeCards: 12 })

    await act(() => router.navigate(-1))
    expect(router.state.location.key).toBe(before)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '반 화면' })).toBeInTheDocument()
    expectNoCodes()
    expect(screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' })).toHaveFocus()

    // 앞으로 가도 번호를 다시 요청하거나 되살리지 않는다
    await act(() => router.navigate(1))
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(load).toHaveBeenCalledTimes(1)
    expectNoCodes()
  })

  it('닫기·Esc는 연 기록을 빼서 닫고 번호를 지운다', async () => {
    const { router } = renderAt()
    const user = userEvent.setup()
    const before = router.state.location.key

    await openCards(user)
    await user.keyboard('{Escape}')
    await waitFor(() => expect(router.state.location.key).toBe(before))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expectNoCodes()

    const dialog = await openCards(user)
    // 열려 있는 동안 뒤 화면 스크롤 잠금
    expect(document.documentElement.style.overflow).toBe('hidden')
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    await waitFor(() => expect(router.state.location.key).toBe(before))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.documentElement.style.overflow).toBe('')
    expectNoCodes()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('pagehide 뒤에는 창이 닫히고 번호가 DOM에 없다(bfcache 복원 대비)', async () => {
    const { router } = renderAt()
    const user = userEvent.setup()
    await openCards(user)

    act(() => {
      window.dispatchEvent(new Event('pagehide'))
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expectNoCodes()
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('첫 기록에 창 state만 남아 있으면(새로고침·복원) 창을 열지 않고 요청도 하지 않는다', async () => {
    const { router } = renderAt({ pathname: '/', state: { codeCards: 12 } })
    expect(await screen.findByRole('heading', { name: '반 화면' })).toBeInTheDocument()
    await waitFor(() => expect(router.state.location.state).toBeNull())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(load).not.toHaveBeenCalled()
  })

  it('다시 열다 실패하면 이전 번호가 남지 않고 오류를 보인다', async () => {
    renderAt()
    const user = userEvent.setup()
    const dialog = await openCards(user)
    await user.click(within(dialog).getByRole('button', { name: '닫기' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

    load.mockRejectedValueOnce(new NetworkError(new TypeError('Failed to fetch')))
    await user.click(screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' }))
    await user.click(screen.getByRole('button', { name: '번호 보기' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expectNoCodes()
  })

  it('404면 notFound 문구', async () => {
    load = vi.fn(() =>
      Promise.reject(new ApiError({ status: 404, code: 'NOT_FOUND', title: '찾을 수 없음' })),
    )
    renderAt()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' }))
    await user.click(screen.getByRole('button', { name: '번호 보기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      '카드를 볼 수 없음. 끝난 반이거나 담당 반이 아님',
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
