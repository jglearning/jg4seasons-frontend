import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import QRCode from 'qrcode'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { mockActiveClasses, resetAdminMock, STUDENT_MOCK } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { renderRoutes } from '../../test/render'

// A-02 학생 관리·A-04 학원 현황(03 §5.2·§5.4, BE #27 계약 기준 목)

let sent: Array<{ method: string; path: string; body: unknown }>

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetAdminMock()
  setMockSession('admin')
  sent = []
  server.events.on('request:start', async ({ request }) => {
    const path = new URL(request.url).pathname
    // 한 명 재발급에 번호 지정(4.8)은 교사 경로 — 명단 화면이 같이 쓴다(#282)
    const watched = path.startsWith('/api/v1/admin') || path.startsWith('/api/v1/teacher/students')
    if (!watched || request.method === 'GET') return
    const text = await request.clone().text()
    sent.push({ method: request.method, path, body: text ? JSON.parse(text) : null })
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

function renderAt(path: string) {
  return renderRoutes(routes, { initialEntries: [path] })
}

const rosterTable = () => screen.findByRole('table', { name: '학생 명단' })

/** deprecated `levelCode`를 `level.code`와 다르게 — 화면이 `level.code`를 읽는지 본다(#242). resetAdminMock이 되돌림 */
function staleLevelCode() {
  for (const c of mockActiveClasses()) (c as { levelCode: string }).levelCode = 'L9'
}

/** 이 주소로 만든 QR의 검은 칸을 카드 SVG 경로와 같은 꼴로(여백 2칸) */
function qrPath(text: string): string {
  const modules = QRCode.create(text, { errorCorrectionLevel: 'M' }).modules
  let d = ''
  for (let row = 0; row < modules.size; row++)
    for (let col = 0; col < modules.size; col++)
      if (modules.get(row, col)) d += `M${col + 2},${row + 2}h1v1h-1z`
  return d
}

describe('A-02 진입', () => {
  it('학생 관리: 반 고르기 표에서 반 이름이 명단으로 간다', async () => {
    staleLevelCode()
    renderAt('/admin/students')
    const table = await screen.findByRole('table', { name: '반 고르기' })

    const row = within(table).getByRole('row', { name: /겨울 그린 A반/ })
    expect(row).toHaveTextContent('18명')
    expect(row).toHaveTextContent('그린 · 겨울 (L2-B1)')
    expect(within(row).getByRole('link', { name: '겨울 그린 A반' })).toHaveAttribute(
      'href',
      '/admin/classes/12/students',
    )
  })

  it('반 상세에 학생 명단 링크', async () => {
    renderAt('/admin/classes/12')
    expect(await screen.findByRole('link', { name: '학생 명단' })).toHaveAttribute(
      'href',
      '/admin/classes/12/students',
    )
  })
})

describe('A-02 학생 명단', () => {
  it('표: 재원 수, 학교·학년·상태 — 퇴원생은 명단에 없다(서버는 지금 반 학생만)', async () => {
    renderAt('/admin/classes/12/students')
    const table = await rosterTable()

    expect(screen.getByRole('heading', { name: '겨울 그린 A반 학생 명단' })).toBeInTheDocument()
    expect(screen.getByText('재원 18명')).toBeInTheDocument()
    const first = within(table).getByRole('row', { name: /김민준/ })
    expect(first).toHaveTextContent('A중')
    expect(first).toHaveTextContent('중1')
    expect(first).toHaveTextContent('재원')
    // 코드 발급·최근 접속은 연도 없이 한국 시간(11/8)
    expect(first).toHaveTextContent('11/2 10:00')
    expect(first).toHaveTextContent('11/6 18:00')
    expect(first).not.toHaveTextContent('2026-')
    expect(within(first).getByRole('checkbox', { name: '김민준 선택' })).toBeInTheDocument()
    // 개인 코드가 없으면(codeIssuedAt null) 코드 발급 칸은 "없음"
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent)
    const noCode = within(within(table).getByRole('row', { name: /강수아/ })).getAllByRole('cell')
    expect(noCode[headers.indexOf('코드 발급')]).toHaveTextContent(/^없음$/)

    expect(
      within(table).queryByRole('row', { name: new RegExp(STUDENT_MOCK.inactiveName) }),
    ).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /복귀/ })).not.toBeInTheDocument()
  })

  it('개인 코드 재발급: 고른 학생만 보내고, 결과 코드는 화면에만(쿼리 캐시에 없음), 카드 인쇄', async () => {
    const user = userEvent.setup()
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    staleLevelCode()
    const { client } = renderAt('/admin/classes/12/students')
    await rosterTable()

    const regen = screen.getByRole('button', { name: '개인 코드 재발급(유출 대응)' })
    expect(regen).toBeDisabled()
    await user.click(screen.getByRole('checkbox', { name: '김민준 선택' }))
    await user.click(screen.getByRole('checkbox', { name: '이서연 선택' }))
    expect(screen.getByText('선택 2명')).toBeInTheDocument()
    await user.click(regen)
    expect(sent).toEqual([])
    // 확인 중에는 전체 선택을 숨긴다
    expect(screen.queryByRole('button', { name: '재원 전체 선택' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '2명 재발급' }))

    const result = await screen.findByRole('table', { name: '개인 코드' })
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/admin/classes/12/students/personal-codes/regenerate',
        body: { studentIds: [301, 302] },
      },
    ])
    const rows = within(result).getAllByRole('row').slice(1)
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/^김민준\d{4}$/),
      expect.stringMatching(/^이서연\d{4}$/),
    ])
    expect(screen.getByRole('heading', { name: '재발급 결과 2명' })).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(
      "나중에 학생 명단의 '카드 보기·인쇄'에서 같은 번호로 다시 인쇄할 수 있음",
    )
    expect(screen.getByText('선택 0명')).toBeInTheDocument()

    // 평문 코드가 쿼리 캐시에 남지 않는다
    const code = rows[0].textContent!.slice(-4)
    const cached = JSON.stringify(
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
    )
    expect(cached).not.toContain(code)
    expect(client.getMutationCache().getAll()).toHaveLength(0)

    // 인쇄용 카드: body 바로 아래, 가입 코드 + 개인 코드
    const cards = document.body.querySelectorAll(':scope > [aria-hidden="true"] > div')
    expect(cards).toHaveLength(2)
    expect(cards[0]).toHaveTextContent('겨울 그린 A반')
    expect(cards[0]).toHaveTextContent('G7KM2XP4')
    expect(cards[0]).toHaveTextContent(code)
    expect(cards[0]).toHaveTextContent('그린 · 겨울')
    // 레벨 칩 색 = 반 응답 level.colorHex(그린 #1F7A4F)
    const sheet = cards[0].parentElement!
    expect(sheet.style.getPropertyValue('--level')).toBe('#1F7A4F')
    expect(sheet).toHaveAttribute('data-level', '')
    const boxes = cards[0].querySelectorAll('dl > div')
    expect([...boxes].map((d) => d.textContent)).toEqual(['가입 코드G7KM2XP4', `개인 코드${code}`])
    // QR(#38): 라이브러리를 불러온 뒤 인쇄할 수 있고, 카드마다 그 학생의 S-01 주소(# 뒤 두 코드)
    const printButton = screen.getByRole('button', { name: '카드 인쇄' })
    await waitFor(() => expect(printButton).toBeEnabled())
    // 카드 안내(#72): QR을 찍은 뒤 할 일과 카드 사진을 퍼뜨리지 말 것 — 카드 사진이 곧 두 코드다(ADR 0033)
    expect(cards[0]).toHaveTextContent("찍고 '들어가기'를 눌러요")
    expect(cards[0]).toHaveTextContent('카드 사진은 남에게 보내지 마세요')
    const qrOf = (card: Element) => card.querySelector('svg path')?.getAttribute('d')
    expect(qrOf(cards[0])).toBe(qrPath(`${window.location.origin}/join#c=G7KM2XP4&p=${code}`))
    const code2 = rows[1].textContent!.slice(-4)
    expect(qrOf(cards[1])).toBe(qrPath(`${window.location.origin}/join#c=G7KM2XP4&p=${code2}`))
    await user.click(printButton)
    expect(print).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('button', { name: /닫기/ })).not.toBeInTheDocument()

    // 퇴원 칸을 열기만 하면 남고, 처리가 끝나면 결과 상자와 인쇄 카드가 사라진다
    await user.click(screen.getByRole('button', { name: '박지호 퇴원' }))
    expect(screen.getByRole('heading', { name: '재발급 결과 2명' })).toBeInTheDocument()
    const panel = screen.getByRole('region', { name: '박지호 퇴원' })
    await user.click(within(panel).getByRole('button', { name: '퇴원' }))
    expect(await screen.findByRole('status')).toHaveTextContent('박지호 퇴원 처리함')
    expect(screen.queryByRole('heading', { name: '재발급 결과 2명' })).not.toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(code)
  })

  it('재발급 확인에서 취소하면 보내지 않는다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await rosterTable()

    await user.click(screen.getByRole('checkbox', { name: '김민준 선택' }))
    await user.click(screen.getByRole('checkbox', { name: '이서연 선택' }))
    await user.click(screen.getByRole('button', { name: '개인 코드 재발급(유출 대응)' }))
    expect(screen.getByText(/카드를 잃어버렸거나 명단이 유출됐을 때만/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '취소' }))

    expect(screen.getByRole('button', { name: '개인 코드 재발급(유출 대응)' })).toBeEnabled()
    expect(screen.getByRole('button', { name: '재원 전체 선택' })).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  describe('한 명 재발급에 번호 지정(#282, 4.8 — 여러 명 5.3은 늘 자동 발급)', () => {
    const ONE = '/api/v1/teacher/students/301/personal-code/regenerate'
    const MANY = '/api/v1/admin/classes/12/students/personal-codes/regenerate'
    const confirmBox = () => screen.getByRole('group', { name: '개인 코드 재발급 확인' })
    const codeInput = () => within(confirmBox()).getByLabelText('새 개인 코드(선택)')

    async function openConfirm(user: ReturnType<typeof userEvent.setup>, names: string[]) {
      await rosterTable()
      for (const name of names)
        await user.click(screen.getByRole('checkbox', { name: `${name} 선택` }))
      await user.click(screen.getByRole('button', { name: '개인 코드 재발급(유출 대응)' }))
    }

    it('한 명 + 번호: 한 명 재발급 경로로 그 번호를 보내고, 결과 상자에 그 번호(쿼리 캐시에 없음)', async () => {
      const user = userEvent.setup()
      const { client } = renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준'])

      // 한 명은 유출 안내 대신 재발급의 결과만 알린다(번호만 바꾸는 경우가 많다)
      expect(confirmBox()).toHaveTextContent('재발급하면 지금 개인 코드로는 들어갈 수 없습니다')
      expect(screen.queryByText(/카드를 잃어버렸거나/)).not.toBeInTheDocument()
      expect(codeInput()).toHaveAttribute('inputmode', 'numeric')
      expect(codeInput()).toHaveAttribute('maxlength', '4')
      expect(codeInput()).toHaveAccessibleDescription('숫자 4자리. 비우면 자동 발급')

      await user.type(codeInput(), '0423')
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))

      const result = await screen.findByRole('table', { name: '개인 코드' })
      expect(sent).toEqual([{ method: 'POST', path: ONE, body: { personalCode: '0423' } }])
      expect(
        within(result)
          .getAllByRole('row')
          .slice(1)
          .map((r) => r.textContent),
      ).toEqual(['김민준0423'])
      expect(screen.getByRole('heading', { name: '재발급 결과 1명' })).toBeInTheDocument()
      expect(screen.queryByRole('group', { name: '개인 코드 재발급 확인' })).not.toBeInTheDocument()
      expect(screen.getByText('선택 0명')).toBeInTheDocument()
      const cached = JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      )
      expect(cached).not.toContain('0423')
      expect(client.getMutationCache().getAll()).toHaveLength(0)
    })

    it('한 명 + 빈 칸: 지금처럼 여러 명 재발급 경로(자동 발급)', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준'])
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))

      await screen.findByRole('table', { name: '개인 코드' })
      expect(sent).toEqual([{ method: 'POST', path: MANY, body: { studentIds: [301] } }])
    })

    it('두 명: 번호 칸 없이 자동 발급 안내, 여러 명 재발급 경로', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준', '이서연'])

      expect(screen.queryByLabelText('새 개인 코드(선택)')).not.toBeInTheDocument()
      expect(confirmBox()).toHaveTextContent(
        '여러 명은 번호를 정할 수 없고 모두 자동 발급됩니다. 번호를 정하려면 한 명만 선택하세요',
      )
      expect(confirmBox()).toHaveTextContent('카드를 잃어버렸거나 명단이 유출됐을 때만')
      await user.click(screen.getByRole('button', { name: '2명 재발급' }))

      await screen.findByRole('table', { name: '개인 코드' })
      expect(sent).toEqual([{ method: 'POST', path: MANY, body: { studentIds: [301, 302] } }])
    })

    it('확인 중 선택이 바뀌면 적어 둔 번호를 비운다 — 한 명 → 두 명 → 다른 한 명, 취소 뒤 다시 열어도 빈 칸', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준'])
      await user.type(codeInput(), '0423')

      await user.click(screen.getByRole('checkbox', { name: '이서연 선택' }))
      expect(screen.queryByLabelText('새 개인 코드(선택)')).not.toBeInTheDocument()
      await user.click(screen.getByRole('checkbox', { name: '김민준 선택' }))
      // 이제 이서연 한 명 — 김민준에게 적은 번호가 넘어오지 않는다
      expect(codeInput()).toHaveValue('')

      await user.type(codeInput(), '0777')
      await user.click(within(confirmBox()).getByRole('button', { name: '취소' }))
      await user.click(screen.getByRole('button', { name: '개인 코드 재발급(유출 대응)' }))
      expect(codeInput()).toHaveValue('')
      expect(sent).toEqual([])
    })

    it('409 PERSONAL_CODE_TAKEN: 번호 칸에 "이미 쓰는 개인 코드입니다", 확인 칸과 적은 번호 그대로, 결과 상자 없음', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준'])
      await user.type(codeInput(), STUDENT_MOCK.takenCode)
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))

      await waitFor(() =>
        expect(codeInput()).toHaveAccessibleDescription(/이미 쓰는 개인 코드입니다/),
      )
      expect(codeInput()).toHaveValue(STUDENT_MOCK.takenCode)
      expect(screen.queryByRole('table', { name: '개인 코드' })).not.toBeInTheDocument()
      // 같은 문구를 칸 아래에 한 번 더 적지 않는다
      expect(screen.getAllByText('이미 쓰는 개인 코드입니다')).toHaveLength(1)
      expect(screen.getByText('선택 1명')).toBeInTheDocument()

      // 번호를 고치면 그대로 다시 보낼 수 있다
      await user.clear(codeInput())
      await user.type(codeInput(), '0423')
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))
      await screen.findByRole('table', { name: '개인 코드' })
      expect(sent.map((s) => s.body)).toEqual([
        { personalCode: STUDENT_MOCK.takenCode },
        { personalCode: '0423' },
      ])
    })

    it('400 personalCode(숫자 4자리 아님): 서버 문구를 번호 칸에, 확인 칸 유지', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준'])
      await user.type(codeInput(), '12a')
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))

      await waitFor(() => expect(codeInput()).toHaveAccessibleDescription(/숫자 4자리 /))
      expect(codeInput()).toHaveAttribute('aria-invalid', 'true')
      expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
    })

    it('번호 칸과 무관한 실패(404)는 지금처럼 확인 칸을 닫고 아래에 문구', async () => {
      const user = userEvent.setup()
      server.use(
        http.post('*/api/v1/teacher/students/:studentId/personal-code/regenerate', () =>
          HttpResponse.json(
            { code: 'NOT_FOUND', title: '학생을 찾을 수 없습니다', status: 404 },
            { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
          ),
        ),
      )
      renderAt('/admin/classes/12/students')
      await openConfirm(user, ['김민준'])
      await user.type(codeInput(), '0423')
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))

      expect(await screen.findByRole('alert')).toHaveTextContent('학생을 찾을 수 없습니다')
      expect(screen.queryByRole('group', { name: '개인 코드 재발급 확인' })).not.toBeInTheDocument()
    })
  })

  describe('카드 보기·인쇄(재발급 없이 지금 번호, BE #158)', () => {
    const CARDS_PATH = '/api/v1/admin/classes/12/students/personal-codes'
    let cardGets: number

    beforeEach(() => {
      cardGets = 0
      server.events.on('request:start', ({ request }) => {
        if (request.method === 'GET' && new URL(request.url).pathname === CARDS_PATH) cardGets += 1
      })
    })

    const openButton = () => screen.getByRole('button', { name: '겨울 그린 A반 카드 보기·인쇄' })

    async function openCards(user: ReturnType<typeof userEvent.setup>) {
      await user.click(openButton())
      await user.click(screen.getByRole('button', { name: '번호 보기' }))
      return screen.findByRole('dialog', { name: '겨울 그린 A반 학생 카드' })
    }

    it('번호는 창 안에서만 — null 학생은 빼고 안내, 응답은 쿼리 캐시에 없음, 닫으면 DOM에서 사라짐', async () => {
      const user = userEvent.setup()
      const { client } = renderAt('/admin/classes/12/students')
      await rosterTable()
      // 명단 화면에는 번호가 없다
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)
      expect(cardGets).toBe(0)

      const dialog = await openCards(user)
      expect(cardGets).toBe(1)
      const table = within(dialog).getByRole('table', { name: '개인 코드' })
      expect(within(table).getByRole('row', { name: /김민준/ })).toHaveTextContent(
        STUDENT_MOCK.firstCardCode,
      )
      // 이서연(번호 없음)·강수아(코드 없음)는 카드에서 빠지고 위에 안내
      expect(table).not.toHaveTextContent(STUDENT_MOCK.cardMissingName)
      expect(table).not.toHaveTextContent('강수아')
      expect(within(table).getAllByRole('row')).toHaveLength(17) // 머리 + 16명
      const missing = within(dialog).getByRole('region', { name: '번호를 다시 볼 수 없는 학생' })
      expect(missing).toHaveTextContent(
        '2명은 번호를 불러오지 못해 카드에서 뺌. 카드가 필요하면 한 명씩 재발급',
      )
      const sheets = [...document.body.querySelectorAll(':scope > [aria-hidden="true"]')]
      expect(sheets).toHaveLength(1)
      expect(sheets[0]!.children).toHaveLength(16)

      // 응답이 쿼리 캐시·뮤테이션 캐시에 없다
      const queries = client.getQueryCache().getAll()
      expect(queries.some((q) => JSON.stringify(q.queryKey).includes('personal-codes'))).toBe(false)
      expect(JSON.stringify(queries.map((q) => q.state.data))).not.toContain(
        STUDENT_MOCK.firstCardCode,
      )
      expect(client.getMutationCache().getAll()).toHaveLength(0)

      await user.click(within(dialog).getByRole('button', { name: '닫기' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)
      expect(cardGets).toBe(1)
    })

    it('카드 인쇄는 window.print, 재발급 POST는 보내지 않는다', async () => {
      const user = userEvent.setup()
      const print = vi.spyOn(window, 'print').mockImplementation(() => {})
      renderAt('/admin/classes/12/students')
      await rosterTable()
      const dialog = await openCards(user)
      const button = within(dialog).getByRole('button', { name: '카드 인쇄 16장' })
      await waitFor(() => expect(button).toBeEnabled())
      await user.click(button)
      expect(print).toHaveBeenCalledTimes(1)
      expect(sent).toEqual([])
    })

    it('재발급 결과가 떠 있을 때 창을 열면 인쇄용 카드 묶음은 하나(창 것만)', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await rosterTable()
      await user.click(screen.getByRole('checkbox', { name: '김민준 선택' }))
      await user.click(screen.getByRole('button', { name: '개인 코드 재발급(유출 대응)' }))
      await user.click(screen.getByRole('button', { name: '1명 재발급' }))
      expect(await screen.findByRole('heading', { name: '재발급 결과 1명' })).toBeInTheDocument()
      const sheets = () => [...document.body.querySelectorAll(':scope > [aria-hidden="true"]')]
      expect(sheets()).toHaveLength(1)

      await openCards(user)
      expect(screen.queryByRole('heading', { name: '재발급 결과 1명' })).not.toBeInTheDocument()
      expect(sheets()).toHaveLength(1)
      expect(sheets()[0]!.children).toHaveLength(16)
    })

    it('번호 없는 학생의 "명단에서 선택" — 창을 닫고 그 학생만 골라 둔다', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await rosterTable()
      await user.click(screen.getByRole('checkbox', { name: '김민준 선택' }))
      const dialog = await openCards(user)
      await user.click(
        within(dialog).getByRole('button', { name: '이서연 재발급하러 명단에서 선택' }),
      )
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByRole('checkbox', { name: '이서연 선택' })).toBeChecked()
      expect(screen.getByRole('checkbox', { name: '김민준 선택' })).not.toBeChecked()
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)
      expect(sent).toEqual([])
    })

    it('번호 보기를 연타해도 요청은 한 번', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await rosterTable()
      await user.click(openButton())
      const show = screen.getByRole('button', { name: '번호 보기' })
      await user.tripleClick(show)
      await screen.findByRole('dialog')
      expect(cardGets).toBe(1)
    })

    it('화면을 떠나면 번호가 사라지고, 돌아와도 다시 요청하지 않는다', async () => {
      const user = userEvent.setup()
      const { router } = renderAt('/admin/classes/12/students')
      await rosterTable()
      await openCards(user)
      await router.navigate('/admin/classes/12')
      expect(await screen.findByRole('link', { name: '학생 명단' })).toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)

      await router.navigate(-1) // 창 기록으로 돌아옴
      await rosterTable()
      await waitFor(() => expect(router.state.location.state).toBeNull())
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)
      expect(cardGets).toBe(1)
    })

    it('학생이 없는 반 — 창에 안내만', async () => {
      server.use(http.get(`*${CARDS_PATH}`, () => HttpResponse.json({ items: [] })))
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await rosterTable()
      const dialog = await openCards(user)
      expect(dialog).toHaveTextContent('이 반에 학생 없음')
      expect(within(dialog).getByRole('button', { name: '카드 인쇄 0장' })).toBeDisabled()
    })

    it('네트워크 오류 — 안내, 창은 열리지 않고 이전 번호도 남지 않는다', async () => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await rosterTable()
      const dialog = await openCards(user)
      await user.click(within(dialog).getByRole('button', { name: '닫기' }))
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

      server.use(http.get(`*${CARDS_PATH}`, () => HttpResponse.error()))
      await user.click(openButton())
      await user.click(screen.getByRole('button', { name: '번호 보기' }))
      expect(await screen.findByRole('alert')).toBeInTheDocument()
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)
    })

    it('세션 만료(401 → refresh 401)면 로그인 화면으로, 번호는 남지 않는다', async () => {
      server.use(
        http.get(`*${CARDS_PATH}`, () => new HttpResponse(null, { status: 401 })),
        http.post('*/api/v1/auth/refresh', () => new HttpResponse(null, { status: 401 })),
      )
      const user = userEvent.setup()
      const { router } = renderAt('/admin/classes/12/students')
      await rosterTable()
      await user.click(openButton())
      await user.click(screen.getByRole('button', { name: '번호 보기' }))
      await waitFor(() => expect(router.state.location.pathname).toBe('/teacher/login'))
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(document.body).not.toHaveTextContent(STUDENT_MOCK.firstCardCode)
    })
  })

  it('재원 전체 선택 ↔ 선택 해제', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await rosterTable()

    await user.click(screen.getByRole('button', { name: '재원 전체 선택' }))
    expect(screen.getByText('선택 18명')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '선택 해제' }))
    expect(screen.getByText('선택 0명')).toBeInTheDocument()
  })

  it('퇴원: 되돌리는 곳(학생 찾기)을 알리고, 한 번 더 → PATCH status inactive, 명단에서 빠진다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await rosterTable()

    await user.click(screen.getByRole('button', { name: '김민준 퇴원' }))
    const panel = screen.getByRole('region', { name: '김민준 퇴원' })
    // 칸·알림은 명단 표 위 — 포커스를 옮겨 아래쪽 행에서 눌러도 보이게(#259)
    expect(panel).toHaveFocus()
    expect(panel).toHaveTextContent('퇴원하면 명단에서 빠지고 이 학생은 들어올 수 없음')
    expect(panel).toHaveTextContent(
      '학생 관리의 학생 찾기에서 관리자가 되살리고 반에 다시 넣어야 함',
    )
    await user.click(within(panel).getByRole('button', { name: '퇴원' }))

    const done = await screen.findByRole('status')
    expect(done).toHaveTextContent('김민준 퇴원 처리함')
    expect(done).toHaveFocus()
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/students/301', body: { status: 'inactive' } },
    ])
    expect(await screen.findByText('재원 17명')).toBeInTheDocument()
    expect(screen.queryByRole('row', { name: /김민준/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '김민준 퇴원' })).not.toBeInTheDocument()
  })

  it.each(['정보 수정', '반 이동', '퇴원'])(
    '%s 취소: 칸이 닫히고 포커스는 칸을 연 버튼으로, 보내는 요청 없음',
    async (kind) => {
      const user = userEvent.setup()
      renderAt('/admin/classes/12/students')
      await rosterTable()

      const opener = screen.getByRole('button', { name: `이서연 ${kind}` })
      await user.click(opener)
      const panel = screen.getByRole('region', { name: `이서연 ${kind}` })
      expect(panel).toHaveFocus()
      await user.click(within(panel).getByRole('button', { name: '취소' }))

      expect(screen.queryByRole('region', { name: `이서연 ${kind}` })).not.toBeInTheDocument()
      expect(opener).toHaveFocus()
      expect(sent).toEqual([])
    },
  )

  it('반 이동: 운영 중인 다른 반만 고를 수 있고, 옮기면 이 반 명단에서 빠진다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await rosterTable()

    await user.click(screen.getByRole('button', { name: '이서연 반 이동' }))
    const panel = screen.getByRole('region', { name: '이서연 반 이동' })
    expect(panel).toHaveFocus()
    const move = within(panel).getByRole('button', { name: '반 이동' })
    expect(move).toBeDisabled()
    const select = within(panel).getByRole('combobox', { name: '옮길 반' })
    await within(panel).findByRole('option', { name: '겨울 그린 B반' })
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['반 고르기', '겨울 그린 B반'])
    await user.selectOptions(select, '13')
    await user.click(move)

    const done = await screen.findByRole('status')
    expect(done).toHaveTextContent('이서연 → 겨울 그린 B반 이동함')
    expect(done).toHaveFocus()
    expect(sent).toEqual([
      { method: 'POST', path: '/api/v1/admin/students/302/move', body: { toClassId: 13 } },
    ])
    expect(await screen.findByText('재원 17명')).toBeInTheDocument()
    expect(
      within(await rosterTable()).queryByRole('row', { name: /이서연/ }),
    ).not.toBeInTheDocument()
  })
})

describe('A-02 정보 수정(#306 — 이름·학교·학년, 바뀐 칸만 PATCH)', () => {
  async function openEdit(user: ReturnType<typeof userEvent.setup>, name: string) {
    renderAt('/admin/classes/12/students')
    await rosterTable()
    await user.click(screen.getByRole('button', { name: `${name} 정보 수정` }))
    const panel = screen.getByRole('region', { name: `${name} 정보 수정` })
    const field = (label: string) => within(panel).getByRole('textbox', { name: label })
    const save = within(panel).getByRole('button', { name: '저장' })
    return { panel, field, save }
  }

  it('지금 값으로 채우고, 바뀐 칸이 없으면 저장 비활성 — 공백만 다른 것도 바뀐 것이 아니다', async () => {
    const user = userEvent.setup()
    const { panel, field, save } = await openEdit(user, '김민준')

    expect(panel).toHaveFocus()
    expect(field('이름')).toHaveValue('김민준')
    expect(field('학교')).toHaveValue('A중')
    expect(field('학년')).toHaveValue('중1')
    expect(save).toBeDisabled()

    await user.type(field('이름'), ' ')
    expect(save).toBeDisabled()
    await user.type(field('학년'), '2')
    expect(save).toBeEnabled()
    await user.type(field('학년'), '{Backspace}')
    expect(save).toBeDisabled()
    expect(sent).toEqual([])
  })

  it('이름만 고치면 name만 보내고(앞뒤 공백 없이), 알림과 명단에 새 이름', async () => {
    const user = userEvent.setup()
    const { field, save } = await openEdit(user, '김민준')

    await user.clear(field('이름'))
    await user.type(field('이름'), ' 김민중 ')
    await user.click(save)

    const done = await screen.findByRole('status')
    expect(done).toHaveTextContent('김민중 정보 수정함')
    expect(done).toHaveFocus()
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/students/301', body: { name: '김민중' } },
    ])
    const row = await within(await rosterTable()).findByRole('row', { name: /김민중/ })
    expect(row).toHaveTextContent('A중')
    expect(screen.queryByRole('row', { name: /김민준/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '김민준 정보 수정' })).not.toBeInTheDocument()
    expect(screen.getByText('재원 18명')).toBeInTheDocument()
  })

  it('학교·학년을 비우면 ""로 보내 지운다 — 이름은 보내지 않는다', async () => {
    const user = userEvent.setup()
    const { field, save } = await openEdit(user, '김민준')

    await user.clear(field('학교'))
    await user.clear(field('학년'))
    await user.click(save)

    await screen.findByRole('status')
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/students/301', body: { school: '', grade: '' } },
    ])
    const row = within(await rosterTable()).getByRole('row', { name: /김민준/ })
    await waitFor(() => expect(row).not.toHaveTextContent('A중'))
    expect(row).not.toHaveTextContent('중1')
  })

  it('학교가 없던 학생: 채운 칸만 보내고, 비어 있던 학년은 ""로 보내지 않는다', async () => {
    const user = userEvent.setup()
    const { field, save } = await openEdit(user, '강수아')

    expect(field('학교')).toHaveValue('')
    expect(field('학년')).toHaveValue('')
    await user.type(field('학교'), 'C중')
    await user.click(save)

    await screen.findByRole('status')
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/students/306', body: { school: 'C중' } },
    ])
  })

  it('Enter로도 저장한다', async () => {
    const user = userEvent.setup()
    const { field } = await openEdit(user, '김민준')

    await user.type(field('학년'), '{Backspace}2{Enter}')

    await screen.findByRole('status')
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/students/301', body: { grade: '중2' } },
    ])
  })

  it('400 VALIDATION: errors[].field 칸 옆에 서버 문구, 칸과 적은 값 그대로, 명단은 그대로', async () => {
    const user = userEvent.setup()
    const { panel, field, save } = await openEdit(user, '김민준')

    await user.clear(field('이름'))
    await user.type(field('이름'), STUDENT_MOCK.invalidName)
    await user.click(save)

    await waitFor(() => expect(field('이름')).toHaveAccessibleDescription('이름을 입력해 주세요'))
    expect(field('이름')).toBeInvalid()
    expect(field('이름')).toHaveValue(STUDENT_MOCK.invalidName)
    expect(field('학교')).not.toBeInvalid()
    // 칸 옆에 보인 오류를 폼 아래에 다시 적지 않는다
    expect(within(panel).getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(within(await rosterTable()).getByRole('row', { name: /김민준/ })).toBeInTheDocument()
  })

  it('404(그 사이 퇴원·이동): 문구를 보이고 명단을 다시 받는다', async () => {
    const user = userEvent.setup()
    let rosterLoads = 0
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'GET' && request.url.endsWith('/api/v1/admin/classes/12/students'))
        rosterLoads += 1
    })
    const { panel, field, save } = await openEdit(user, '김민준')
    expect(rosterLoads).toBe(1)
    server.use(
      http.patch('*/api/v1/admin/students/:id', () =>
        HttpResponse.json(
          { code: 'NOT_FOUND', title: '학생을 찾을 수 없어요', status: 404 },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )

    await user.type(field('학년'), '2')
    await user.click(save)

    expect(await within(panel).findByRole('alert')).toHaveTextContent('학생을 찾을 수 없어요')
    await waitFor(() => expect(rosterLoads).toBe(2))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('저장하면 교사 화면 쿼리도 다시 받게 한다(이름이 매트릭스·상세 응답에도 있다)', async () => {
    const user = userEvent.setup()
    const { client } = renderAt('/admin/classes/12/students')
    client.setQueryData(['teacher', 'classes', 12, 'students', 301], { stale: false })
    client.setQueryData(['student', 'home'], { stale: false })
    await rosterTable()
    await user.click(screen.getByRole('button', { name: '김민준 정보 수정' }))
    const panel = screen.getByRole('region', { name: '김민준 정보 수정' })

    await user.type(within(panel).getByRole('textbox', { name: '학년' }), '2')
    await user.click(within(panel).getByRole('button', { name: '저장' }))

    await screen.findByRole('status')
    expect(client.getQueryState(['teacher', 'classes', 12, 'students', 301])?.isInvalidated).toBe(
      true,
    )
    expect(client.getQueryState(['student', 'home'])?.isInvalidated).toBe(false)
  })
})

describe('A-02 학생 추가', () => {
  it('빈 줄은 빼고 보내고, 결과 코드를 보이고, 명단으로 가면 코드는 사라진다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    const row1 = screen.getByRole('group', { name: '1번 학생' })
    const row3 = screen.getByRole('group', { name: '3번 학생' })
    await user.type(within(row1).getByRole('textbox', { name: '이름' }), ' 새학생 ')
    await user.type(within(row1).getByRole('textbox', { name: '학교' }), 'D중')
    await user.type(within(row3).getByRole('textbox', { name: '3번 학생 이름' }), '둘째')
    await user.type(within(row3).getByRole('textbox', { name: '3번 학생 학년' }), '중2')
    await user.click(screen.getByRole('button', { name: '2명 등록' }))

    const result = await screen.findByRole('table', { name: '개인 코드' })
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/admin/classes/12/students',
        body: {
          students: [
            { name: '새학생', school: 'D중' },
            { name: '둘째', grade: '중2' },
          ],
        },
      },
    ])
    expect(screen.getByRole('heading', { name: '등록 결과 2명' })).toBeInTheDocument()
    const code = within(result).getAllByRole('row')[1].textContent!.slice(-4)
    expect(code).toMatch(/^\d{4}$/)

    await user.click(screen.getByRole('link', { name: '학생 명단으로' }))
    const table = await rosterTable()
    expect(within(table).getByRole('row', { name: /새학생/ })).toBeInTheDocument()
    expect(screen.getByText('재원 20명')).toBeInTheDocument()
    expect(document.body).not.toHaveTextContent(code)
  })

  it('교재 사용 학생 수를 넘으면(409 LICENSE_SEATS_FULL) 서버 문구, 결과 표 없음', async () => {
    server.use(
      http.post('*/api/v1/admin/classes/:id/students', () =>
        HttpResponse.json(
          {
            code: 'LICENSE_SEATS_FULL',
            title: '사용할 수 있는 학생 수를 넘었어요',
            status: 409,
          },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    const row1 = screen.getByRole('group', { name: '1번 학생' })
    await user.type(within(row1).getByRole('textbox', { name: '이름' }), '새학생')
    await user.click(screen.getByRole('button', { name: '1명 등록' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('사용할 수 있는 학생 수를 넘었어요')
    expect(screen.queryByRole('table', { name: '개인 코드' })).not.toBeInTheDocument()
  })

  it('모두 비어 있으면 보내지 않고 안내', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    await user.click(screen.getByRole('button', { name: '등록' }))
    expect(screen.getByRole('alert')).toHaveTextContent('학생 이름을 하나 이상 입력')
    expect(sent).toEqual([])
  })

  it('서버 칸 오류(students[i].name)는 보낸 줄 기준으로 그 줄 이름 칸에', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    // 1번 줄은 비워 두고(안 보냄) 2번 줄에 서버가 거절하는 이름 → 오류 i = 0 이 2번 줄로 가야 한다
    const row1 = screen.getByRole('group', { name: '1번 학생' })
    const row2 = screen.getByRole('group', { name: '2번 학생' })
    await user.type(
      within(row2).getByRole('textbox', { name: '2번 학생 이름' }),
      STUDENT_MOCK.invalidName,
    )
    await user.click(screen.getByRole('button', { name: '1명 등록' }))

    const name2 = within(row2).getByRole('textbox', { name: '2번 학생 이름' })
    expect(await within(row2).findByText('이름은 1~30자')).toBeInTheDocument()
    expect(name2).toHaveAttribute('aria-invalid', 'true')
    expect(within(row1).getByRole('textbox', { name: '이름' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    )
    // 칸 옆에 보였으니 폼 아래 일반 오류는 없다
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
  })

  it('개인 코드 칸: 적은 줄만 personalCode를 보내고, 결과 카드에 그 번호', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    const row1 = screen.getByRole('group', { name: '1번 학생' })
    const row2 = screen.getByRole('group', { name: '2번 학생' })
    const code1 = within(row1).getByRole('textbox', { name: '개인 코드' })
    expect(code1).toHaveAttribute('inputmode', 'numeric')
    expect(code1).toHaveAttribute('maxlength', '4')
    await user.type(within(row1).getByRole('textbox', { name: '이름' }), '번호학생')
    await user.type(code1, '0423')
    await user.type(within(row2).getByRole('textbox', { name: '2번 학생 이름' }), '무작위')
    await user.click(screen.getByRole('button', { name: '2명 등록' }))

    const result = await screen.findByRole('table', { name: '개인 코드' })
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/admin/classes/12/students',
        body: { students: [{ name: '번호학생', personalCode: '0423' }, { name: '무작위' }] },
      },
    ])
    expect(within(result).getByRole('row', { name: /번호학생/ })).toHaveTextContent('0423')
  })

  it('개인 코드만 적은 줄도 보낸다(이름 칸 오류는 서버가)', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    const row1 = screen.getByRole('group', { name: '1번 학생' })
    await user.type(within(row1).getByRole('textbox', { name: '개인 코드' }), '0423')
    await user.click(screen.getByRole('button', { name: '1명 등록' }))

    expect(await within(row1).findByText('이름은 1~30자')).toBeInTheDocument()
    expect(sent).toHaveLength(1)
  })

  it('409 PERSONAL_CODE_TAKEN: indexes 줄의 개인 코드 칸에만 "이미 쓰는 개인 코드", 아무도 등록 안 됨', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    // 1번 줄은 비워 둔다(안 보냄) — indexes [0]은 2번 줄이어야 한다
    const row2 = screen.getByRole('group', { name: '2번 학생' })
    const row3 = screen.getByRole('group', { name: '3번 학생' })
    await user.type(within(row2).getByRole('textbox', { name: '2번 학생 이름' }), '겹침')
    await user.type(
      within(row2).getByRole('textbox', { name: '2번 학생 개인 코드' }),
      STUDENT_MOCK.takenCode,
    )
    await user.type(within(row3).getByRole('textbox', { name: '3번 학생 이름' }), '괜찮음')
    await user.type(within(row3).getByRole('textbox', { name: '3번 학생 개인 코드' }), '0424')
    await user.click(screen.getByRole('button', { name: '2명 등록' }))

    const code2 = within(row2).getByRole('textbox', { name: '2번 학생 개인 코드' })
    expect(await within(row2).findByText('이미 쓰는 개인 코드입니다')).toBeInTheDocument()
    expect(code2).toHaveAttribute('aria-invalid', 'true')
    expect(within(row3).getByRole('textbox', { name: '3번 학생 개인 코드' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    )
    // 칸 옆에 보였으니 폼 아래 일반 오류는 없다
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByRole('table', { name: '개인 코드' })).not.toBeInTheDocument()

    // 명단에도 아무도 생기지 않았다
    await user.click(screen.getByRole('link', { name: '← 학생 명단' }))
    const table = await rosterTable()
    expect(within(table).queryByRole('row', { name: /괜찮음/ })).not.toBeInTheDocument()
  })

  it('409인데 indexes가 없으면 폼 아래에 문구', async () => {
    server.use(
      http.post('*/api/v1/admin/classes/:id/students', () =>
        HttpResponse.json(
          { code: 'PERSONAL_CODE_TAKEN', title: '이미 쓰는 번호예요', status: 409 },
          { status: 409, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    const row1 = screen.getByRole('group', { name: '1번 학생' })
    await user.type(within(row1).getByRole('textbox', { name: '이름' }), '새학생')
    await user.type(within(row1).getByRole('textbox', { name: '개인 코드' }), '0423')
    await user.click(screen.getByRole('button', { name: '1명 등록' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('이미 쓰는 개인 코드입니다')
    expect(within(row1).getByRole('textbox', { name: '개인 코드' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    )
  })

  it('같은 요청 안 겹친 번호(400 students[i].personalCode)는 그 줄 개인 코드 칸에', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    const row1 = screen.getByRole('group', { name: '1번 학생' })
    const row2 = screen.getByRole('group', { name: '2번 학생' })
    await user.type(within(row1).getByRole('textbox', { name: '이름' }), '첫째')
    await user.type(within(row1).getByRole('textbox', { name: '개인 코드' }), '0423')
    await user.type(within(row2).getByRole('textbox', { name: '2번 학생 이름' }), '둘째')
    await user.type(within(row2).getByRole('textbox', { name: '2번 학생 개인 코드' }), '0423')
    await user.click(screen.getByRole('button', { name: '2명 등록' }))

    expect(await within(row2).findByText('같은 번호가 이 목록에 있습니다')).toBeInTheDocument()
    expect(within(row1).getByRole('textbox', { name: '개인 코드' })).not.toHaveAttribute(
      'aria-invalid',
      'true',
    )
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
  })

  it('줄 추가·지우기 — 마지막 한 줄은 지울 수 없다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students/new')
    await screen.findByRole('heading', { name: '겨울 그린 A반 학생 추가' })

    // 보이는 라벨은 첫 줄에만(2번 줄부터는 읽는 이름만)
    const visibleLabels = () =>
      [...document.querySelectorAll('form label')]
        .filter((l) => !/srOnly/.test(l.className))
        .map((l) => l.textContent)
    expect(visibleLabels()).toEqual(['이름', '학교', '학년', '개인 코드'])

    await user.click(screen.getByRole('button', { name: '줄 추가' }))
    expect(screen.getAllByRole('group', { name: /번 학생$/ })).toHaveLength(4)
    expect(screen.getByRole('textbox', { name: '4번 학생 학교' })).toBeInTheDocument()
    for (const n of [4, 3, 2])
      await user.click(screen.getByRole('button', { name: `${n}번 줄 지우기` }))
    expect(screen.getAllByRole('group', { name: /번 학생$/ })).toHaveLength(1)
    expect(screen.getByRole('button', { name: '1번 줄 지우기' })).toBeDisabled()
    expect(visibleLabels()).toEqual(['이름', '학교', '학년', '개인 코드'])
  })
})

describe('A-04 학원 현황', () => {
  it('오늘 들은 학생 수, 반별 현재 회차(날짜는 11/5 (목) 꼴)·완료율(서버 값 그대로 %)', async () => {
    renderAt('/admin/dashboard')
    const table = await screen.findByRole('table', { name: '반별 완료율' })

    expect(screen.getByText('오늘 들은 학생 12명')).toBeInTheDocument()
    const a = within(table).getByRole('row', { name: /겨울 그린 A반/ })
    expect(a).toHaveTextContent('Reading Day 5 · 12/19 (토)')
    // 칸 글자 전체가 같아야 한다(0.64%도 '64%'를 품는다)
    expect(within(a).getByRole('cell', { name: '64%' })).toBeInTheDocument()
    expect(within(a).getByRole('link', { name: '겨울 그린 A반' })).toHaveAttribute(
      'href',
      '/admin/classes/12',
    )
    const b = within(table).getByRole('row', { name: /겨울 그린 B반/ })
    expect(b).toHaveTextContent('수업 전')
    expect(within(b).getByRole('cell', { name: '0%' })).toBeInTheDocument()
  })

  it('교사는 학생 관리·현황 주소로 들어와도 안내만', async () => {
    setMockSession('teacher')
    renderAt('/admin/dashboard')
    expect(await screen.findByRole('alert')).toHaveTextContent('관리자만 볼 수 있는 화면입니다')
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
