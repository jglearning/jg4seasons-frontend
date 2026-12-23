import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import {
  ADMIN_MOCK,
  mockActiveClasses,
  MOCK_LICENSES,
  resetAdminMock,
  setMockLicenses,
} from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { renderRoutes } from '../../test/render'

// 보낸 관리자 요청(메서드·경로·본문)
let sent: Array<{ method: string; path: string; body: unknown }>

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetAdminMock()
  setMockSession('admin')
  sent = []
  server.events.on('request:start', async ({ request }) => {
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/v1/admin') || request.method === 'GET') return
    const text = await request.clone().text()
    sent.push({ method: request.method, path, body: text ? JSON.parse(text) : null })
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

/** deprecated `levelCode`를 `level.code`와 다르게 — 화면이 `level.code`를 읽는지 본다(#242). resetAdminMock이 되돌림 */
function staleLevelCode() {
  for (const c of mockActiveClasses()) (c as { levelCode: string }).levelCode = 'L9'
}

function renderAt(path: string) {
  return renderRoutes(routes, { initialEntries: [path] })
}

const menu = () => screen.getByRole('navigation', { name: '관리 메뉴' })

describe('교사·관리자 틀과 관리자만', () => {
  it('관리자 메뉴: 반 목록·반 관리·학생 관리·교사 관리·학원 현황·교재 사용권, 지금 메뉴 표시와 이름·역할', async () => {
    renderAt('/admin/classes')
    await screen.findByRole('heading', { name: '반 관리' })

    const links = within(menu()).getAllByRole('link')
    expect(links.map((l) => l.textContent)).toEqual([
      '반 목록',
      '반 관리',
      '학생 관리',
      '교사 관리',
      '학원 현황',
      '교재 사용권',
    ])
    expect(within(menu()).getByRole('link', { name: '반 관리' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(screen.getByText('박원장 · 관리자')).toBeInTheDocument()
  })

  it.each(['/admin/teachers', '/admin/dashboard', '/admin/licenses', '/admin/roster-import'])(
    '교사가 관리자 전용 주소(%s)로 들어오면 안내만. 메뉴는 반 목록·반 관리·학생 관리(TCH-11)',
    async (path) => {
      setMockSession('teacher')
      renderAt(path)

      expect(await screen.findByRole('alert')).toHaveTextContent('관리자만 볼 수 있는 화면입니다')
      expect(
        within(menu())
          .getAllByRole('link')
          .map((l) => l.textContent),
      ).toEqual(['반 목록', '반 관리', '학생 관리'])
    },
  )
})

describe('A-01 반 관리', () => {
  it('목록 표: 반 이름·권(레벨·시즌)·요일·개강일·담당 교사·학생 수·가입 코드·상태', async () => {
    staleLevelCode()
    renderAt('/admin/classes')
    const table = await screen.findByRole('table', { name: '반 목록' })

    const row = within(table).getByRole('row', { name: /겨울 그린 A반/ })
    expect(row).toHaveTextContent('그린 · 겨울 (L2-B1)')
    expect(row).toHaveTextContent('화·목·토')
    expect(row).toHaveTextContent('2026-12-10')
    expect(row).toHaveTextContent('이선생')
    expect(row).toHaveTextContent('18명')
    expect(row).toHaveTextContent('G7KM2XP4')
    expect(row).toHaveTextContent('운영 중')
    expect(within(row).getByRole('link', { name: '겨울 그린 A반' })).toHaveAttribute(
      'href',
      '/admin/classes/12',
    )
  })

  it('반 만들기: 권은 레벨·시즌 목록, 요일·담당 교사(활성만) — 만들면 상세(가입 코드)로', async () => {
    const user = userEvent.setup()
    const { router } = renderAt('/admin/classes/new')
    await screen.findByRole('heading', { name: '반 만들기' })

    await user.type(screen.getByLabelText('반 이름'), ' 봄 그린 B반 ')
    await user.selectOptions(screen.getByLabelText('권'), 'L2-B2')
    await user.type(screen.getByLabelText('개강일'), '2027-03-02')
    const days = screen.getByRole('group', { name: '수업 요일' })
    await user.click(within(days).getByLabelText('화'))
    await user.click(within(days).getByLabelText('화')) // 다시 누르면 빠진다
    await user.click(within(days).getByLabelText('수'))
    await user.click(within(days).getByLabelText('월'))
    const teachers = await screen.findByRole('group', { name: '담당 교사' })
    expect(within(teachers).queryByLabelText('최선생')).not.toBeInTheDocument() // 비활성
    await user.click(within(teachers).getByLabelText('이선생'))
    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByRole('heading', { name: '봄 그린 B반' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/admin/classes/100')
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/admin/classes',
        body: {
          name: '봄 그린 B반',
          bookCode: 'L2-B2',
          startDate: '2027-03-02',
          // 시작 회차를 건드리지 않으면 1(BE #173)
          startLessonNumber: 1,
          weekdays: [1, 3],
          teacherIds: [ADMIN_MOCK.teacherId],
        },
      },
    ])
    expect(screen.getByText('그린 · 봄 (L2-B2)')).toBeInTheDocument()
    expect(screen.getByText('N001K7QX')).toBeInTheDocument()
    // 상세의 시작 회차는 고르기 항목과 같은 글자(회차 목록을 받은 뒤)
    expect(await screen.findByText('1 · Reading Day 1부터')).toBeInTheDocument()
  })

  const LESSONS = '*/api/v1/content/books/:bookCode/lessons'
  /** 권의 회차 목록 조회를 실패시킨다(4xx는 다시 시도하지 않음) → 시작 회차는 숫자 칸 */
  function failLessons() {
    server.use(
      http.get(LESSONS, () =>
        HttpResponse.json(
          { code: 'NOT_FOUND', title: '권을 찾을 수 없어요', status: 404 },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
  }
  /** 회차 목록을 받아 고를 수 있게 된 시작 회차 칸 */
  async function startSelect() {
    const select = screen.getByRole('combobox', { name: '시작 회차' })
    await waitFor(() => expect(select).toBeEnabled())
    return select
  }
  const optionTexts = (select: HTMLElement) =>
    within(select)
      .getAllByRole('option')
      .map((o) => o.textContent)

  /** 반 만들기 칸을 채운다(시작 회차 빼고) */
  async function fillNewClass(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('heading', { name: '반 만들기' })
    await user.type(screen.getByLabelText('반 이름'), '겨울 그린 C반')
    await user.selectOptions(screen.getByLabelText('권'), 'L2-B1')
    await user.type(screen.getByLabelText('개강일'), '2026-12-22')
    await user.click(within(screen.getByRole('group', { name: '수업 요일' })).getByLabelText('화'))
  }

  it('반 만들기: 시작 회차는 권의 회차에서 고르고 순서 번호로 보냄, 만든 반 상세에 같은 글자(BE #178)', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await screen.findByRole('heading', { name: '반 만들기' })
    // 권을 고르기 전에는 고를 수 없다
    const before = screen.getByRole('combobox', { name: '시작 회차' })
    expect(before).toBeDisabled()
    expect(optionTexts(before)).toEqual(['권을 먼저 고르기'])
    expect(screen.getByText('권·개강일·수업 요일·시작 회차는 만든 뒤 바꿀 수 없음')).toBeVisible()

    await fillNewClass(user)
    const start = await startSelect()
    expect(start).toHaveValue('1')
    expect(optionTexts(start)).toHaveLength(24)
    expect(optionTexts(start).slice(0, 2)).toEqual(['1 · Reading Day 1', '2 · Reading Day 2'])

    await user.selectOptions(start, '7 · Reading Day 7')
    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByRole('heading', { name: '겨울 그린 C반' })).toBeInTheDocument()
    expect(sent.map((s) => s.body)).toEqual([expect.objectContaining({ startLessonNumber: 7 })])
    expect(await screen.findByText('7 · Reading Day 7부터')).toBeInTheDocument()
  })

  it('반 만들기: 보충 회차가 있는 권(블랙)은 순서 번호와 회차 이름을 같이 — 보충 1을 고르면 7을 보냄', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    await user.selectOptions(screen.getByLabelText('권'), 'K-B1')
    const start = await startSelect()
    expect(optionTexts(start)).toHaveLength(28)
    expect(optionTexts(start).slice(5, 8)).toEqual([
      '6 · Reading Day 6',
      '7 · 보충 1',
      '8 · Reading Day 7',
    ])
    // 숫자를 적던 때의 안내(Day 번호와 다름)는 고르기에는 없다
    expect(screen.queryByText(/보충 회차가 끼어/)).not.toBeInTheDocument()

    await user.selectOptions(start, '7 · 보충 1')
    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByRole('heading', { name: '겨울 그린 C반' })).toBeInTheDocument()
    expect(sent.map((s) => s.body)).toEqual([
      expect.objectContaining({ bookCode: 'K-B1', startLessonNumber: 7 }),
    ])
    expect(await screen.findByText('7 · 보충 1부터')).toBeInTheDocument()
  })

  it('반 만들기: 권을 바꾸면 시작 회차는 첫 회차로', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    await user.selectOptions(screen.getByLabelText('권'), 'K-B1')
    await user.selectOptions(await startSelect(), '28 · 보충 4')
    expect(screen.getByRole('combobox', { name: '시작 회차' })).toHaveValue('28')

    await user.selectOptions(screen.getByLabelText('권'), 'L4-B4')
    const start = await startSelect()
    expect(start).toHaveValue('1')
    expect(optionTexts(start)).toHaveLength(24)

    await user.click(screen.getByRole('button', { name: '만들기' }))
    await screen.findByRole('heading', { name: '겨울 그린 C반' })
    expect(sent.map((s) => s.body)).toEqual([
      expect.objectContaining({ bookCode: 'L4-B4', startLessonNumber: 1 }),
    ])
  })

  it('반 만들기: 고른 회차를 서버가 거절하면 그 문구를 시작 회차 칸 아래에', async () => {
    const user = userEvent.setup()
    server.use(
      http.post('*/api/v1/admin/classes', () =>
        HttpResponse.json(
          {
            code: 'VALIDATION',
            title: '입력값을 확인해 주세요',
            status: 400,
            errors: [{ field: 'startLessonNumber', message: '시작 회차는 1~24 사이예요' }],
          },
          { status: 400, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = await startSelect()
    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByText('시작 회차는 1~24 사이예요')).toBeInTheDocument()
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(start).toHaveAccessibleDescription(/시작 회차는 1~24 사이예요/)
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
  })

  it('반 만들기: 회차 목록을 못 받으면 숫자 칸으로 — 번호를 적어 그대로 보냄, 블랙은 Day 번호와 다르다고 알림', async () => {
    const user = userEvent.setup()
    failLessons()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = await screen.findByRole('textbox', { name: '시작 회차' })
    expect(start).toHaveValue('1')
    expect(start).toHaveAccessibleDescription(
      '회차 목록을 불러오지 못해 번호로 입력. 교재 중간부터 시작하는 반만 변경',
    )

    await user.selectOptions(screen.getByLabelText('권'), 'K-B1')
    const black = await screen.findByRole('textbox', { name: '시작 회차' })
    expect(black).toHaveAccessibleDescription(
      '회차 목록을 불러오지 못해 번호로 입력. 이 권은 보충 회차가 끼어 있어 교재의 Day 번호와 다름 — 보충 회차도 세어 진도표 순서로',
    )

    await user.clear(black)
    await user.type(black, '7')
    await user.click(screen.getByRole('button', { name: '만들기' }))
    await screen.findByRole('heading', { name: '겨울 그린 C반' })
    expect(sent.map((s) => s.body)).toEqual([
      expect.objectContaining({ bookCode: 'K-B1', startLessonNumber: 7 }),
    ])
    // 상세도 목록을 못 받으면 순서 번호만
    expect(await screen.findByText('7번째 회차부터')).toBeInTheDocument()
  })

  it('반 만들기(숫자 칸): 시작 회차가 1 이상 정수가 아니면 보내지 않고 그 칸에 안내', async () => {
    const user = userEvent.setup()
    failLessons()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = await screen.findByRole('textbox', { name: '시작 회차' })

    await user.clear(start)
    await user.click(screen.getByRole('button', { name: '만들기' }))
    expect(screen.getByText('시작 회차는 1 이상의 숫자')).toBeInTheDocument()
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(start).toHaveFocus()
    expect(sent).toEqual([])

    // 고치면 안내가 사라진다
    await user.type(start, '0')
    expect(screen.queryByText('시작 회차는 1 이상의 숫자')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: '만들기' }))
    expect(screen.getByText('시작 회차는 1 이상의 숫자')).toBeInTheDocument()
    expect(sent).toEqual([])
  })

  it('반 만들기(숫자 칸): 권의 회차 수를 넘으면 서버 문구를 시작 회차 칸 아래에', async () => {
    const user = userEvent.setup()
    failLessons()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = await screen.findByRole('textbox', { name: '시작 회차' })
    await user.clear(start)
    await user.type(start, '25')
    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByText('시작 회차는 1~24 사이예요')).toBeInTheDocument()
    expect(start).toHaveAttribute('aria-invalid', 'true')
    expect(start).toHaveAccessibleDescription(/시작 회차는 1~24 사이예요/)
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
  })

  it('반 만들기: 서버 칸 오류는 그 칸 옆에', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await screen.findByRole('heading', { name: '반 만들기' })

    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByText('반 이름은 1~50자')).toBeInTheDocument()
    expect(screen.getByLabelText('반 이름')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByText('없는 권이에요')).toBeInTheDocument()
    expect(screen.getByText('수업 요일을 하나 이상 골라 주세요')).toBeInTheDocument()
    // 칸 옆에 보였으니 폼 아래 문구는 없다
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
  })

  it('반 상세: 바뀐 칸만 보내고 "저장됨", 운영 중이 아니면 입장 불가 안내', async () => {
    const user = userEvent.setup()
    staleLevelCode()
    renderAt('/admin/classes/12')
    await screen.findByRole('heading', { name: '겨울 그린 A반' })
    expect(screen.getByText('그린 · 겨울 (L2-B1)')).toBeInTheDocument()
    expect(
      screen.queryByText('운영 중이 아니면 이 반 가입 코드로 들어올 수 없음'),
    ).not.toBeInTheDocument()

    await user.selectOptions(screen.getByLabelText('상태'), 'finished')
    expect(
      screen.getByText('운영 중이 아니면 이 반 가입 코드로 들어올 수 없음'),
    ).toBeInTheDocument()
    await user.click(screen.getByLabelText('아직 수업하지 않은 회차도 미리 듣기 허용'))
    await user.click(screen.getByRole('button', { name: '저장' }))

    expect(await screen.findByRole('status')).toHaveTextContent('저장됨')
    expect(sent).toEqual([
      {
        method: 'PATCH',
        path: '/api/v1/admin/classes/12',
        body: { status: 'finished', allowFutureLessons: true },
      },
    ])
    expect(screen.getByText(/종강 · 학생 18명/)).toBeInTheDocument()
  })

  it('반 상세: 이미 담당인 비활성 교사도 목록에 남아 그대로 보낼 수 있다', async () => {
    const user = userEvent.setup()
    // 최선생(비활성)을 교사 수정 화면에서 반 12 담당으로 넣는다(교사 화면은 담당 반을 자유롭게 바꾼다)
    renderAt('/admin/teachers/22')
    await screen.findByRole('heading', { name: '최선생' })
    await user.click(
      await within(screen.getByRole('group', { name: '담당 반' })).findByLabelText('겨울 그린 A반'),
    )
    await user.click(screen.getByRole('button', { name: '저장' }))
    await screen.findByRole('heading', { name: '교사 관리' })

    await user.click(within(menu()).getByRole('link', { name: '반 관리' }))
    await user.click(await screen.findByRole('link', { name: '겨울 그린 A반' }))
    const group = await screen.findByRole('group', { name: '담당 교사' })

    expect(within(group).getByLabelText('최선생(비활성)')).toBeChecked()
  })

  it('가입 코드 재발급은 화면 안에서 한 번 더 확인 — 취소하면 요청 없음', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12')
    await screen.findByText('G7KM2XP4')
    expect(screen.getByText('발급 2026-11-01 10:00')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '재발급' }))
    const confirm = screen.getByRole('group', { name: '재발급 확인' })
    // 재발급이 무엇을 끊는지: 옛 코드, 그리고 옛 코드가 든 인쇄물 — 카드는 개인 코드를 재발급해야 다시 뽑는다(#137)
    expect(confirm).toHaveTextContent(
      '새 코드로 바꾸면 옛 코드로는 들어올 수 없음(이미 들어온 학생은 그대로)',
    )
    expect(confirm).toHaveTextContent(
      '인쇄한 학생 카드·반 QR도 못 쓰게 됨 — 카드는 학생 명단에서 개인 코드를 재발급해 다시 인쇄',
    )
    await user.click(within(confirm).getByRole('button', { name: '취소' }))
    expect(sent).toEqual([])
    expect(screen.queryByText(/인쇄한 학생 카드/)).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '재발급' }))
    await user.click(
      within(screen.getByRole('group', { name: '재발급 확인' })).getByRole('button', {
        name: '재발급',
      }),
    )

    expect(await screen.findByText('N001K7QX')).toBeInTheDocument()
    expect(screen.getByText('발급 2026-11-06 20:30')).toBeInTheDocument()
    expect(sent).toEqual([
      { method: 'POST', path: '/api/v1/admin/classes/12/access-code/regenerate', body: null },
    ])
  })

  // 겨울 그린 A반(12): 화·목·토, 개강 2026-12-10
  const weekdaysPanel = () => screen.getByRole('region', { name: '수업 요일 변경' })
  const dayBox = (name: string) =>
    within(screen.getByRole('group', { name: '새 수업 요일' })).getByRole('checkbox', { name })
  const weekdaysProblem = (status: number, body: object) =>
    http.put('*/api/v1/admin/classes/:id/weekdays', () =>
      HttpResponse.json(
        { status, ...body },
        { status, headers: { 'Content-Type': 'application/problem+json' } },
      ),
    )

  async function openWeekdays(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('heading', { name: '겨울 그린 A반' })
    await user.click(screen.getByRole('button', { name: '요일 변경' }))
  }

  it('수업 요일 변경(BE #182): 요일·기준 날짜를 고르고 한 번 더 눌러 보냄 — weekdays 오름차순, 요일 표시가 바뀌고 이 반 진도표를 다시 받게 함', async () => {
    const user = userEvent.setup()
    const { client } = renderAt('/admin/classes/12')
    client.setQueryData(['teacher', 'classes', 12, 'sessions'], { items: [] })
    client.setQueryData(['teacher', 'classes', 13, 'sessions'], { items: [] })
    await openWeekdays(user)

    // 초깃값은 지금 요일, 기준 날짜는 빈 값(오늘을 채우지 않는다)
    expect(dayBox('화')).toBeChecked()
    expect(dayBox('목')).toBeChecked()
    expect(dayBox('토')).toBeChecked()
    const date = screen.getByLabelText('기준 날짜')
    expect(date).toHaveValue('')
    expect(date).toHaveAttribute('min', '2026-12-10')
    expect(date).toHaveAccessibleDescription(
      '이 날짜의 수업부터 새 요일로 옮깁니다. 그 전 수업과 휴강은 그대로입니다',
    )

    for (const day of ['화', '목', '토', '금', '수']) await user.click(dayBox(day))
    await user.type(date, '2026-12-23')
    await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))

    const confirm = screen.getByRole('group', { name: '요일 변경 확인' })
    expect(confirm).toHaveTextContent(
      '새 수업 요일 수·금, 12/23 (수) 수업부터 진도표 날짜가 바뀝니다',
    )
    expect(sent).toEqual([])
    await user.click(within(confirm).getByRole('button', { name: '변경' }))

    const done = await screen.findByRole('status')
    expect(done).toHaveTextContent(
      '수업 요일을 변경했습니다. 바뀐 수업 날짜는 진도표에서 확인할 수 있습니다',
    )
    expect(done).toHaveFocus()
    expect(within(done).getByRole('link', { name: '진도표' })).toHaveAttribute(
      'href',
      '/teacher/classes/12/sessions',
    )
    expect(sent).toEqual([
      {
        method: 'PUT',
        path: '/api/v1/admin/classes/12/weekdays',
        body: { weekdays: [3, 5], fromDate: '2026-12-23' },
      },
    ])
    expect(screen.getByText('수·금')).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '수업 요일 변경' })).not.toBeInTheDocument()
    // 응답에는 반 정보만 — 이 반의 교사 쿼리(진도표·매트릭스)만 낡은 것으로
    expect(client.getQueryState(['teacher', 'classes', 12, 'sessions'])?.isInvalidated).toBe(true)
    expect(client.getQueryState(['teacher', 'classes', 13, 'sessions'])?.isInvalidated).toBe(false)
  })

  it('수업 요일 변경: 기준 날짜가 비었거나 요일을 다 지우면 보내지 않고 그 칸에 안내, 확인에서 다시 고르기·취소는 요청 없음', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12')
    await openWeekdays(user)
    const date = screen.getByLabelText('기준 날짜')

    await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))
    expect(date).toHaveAccessibleDescription(/기준 날짜를 골라 주세요/)
    expect(screen.queryByRole('group', { name: '요일 변경 확인' })).not.toBeInTheDocument()

    await user.type(date, '2026-12-23')
    for (const day of ['화', '목', '토']) await user.click(dayBox(day))
    await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))
    expect(screen.getByRole('group', { name: '새 수업 요일' })).toHaveAccessibleDescription(
      '수업 요일을 하나 이상 골라 주세요',
    )
    expect(screen.queryByRole('group', { name: '요일 변경 확인' })).not.toBeInTheDocument()

    await user.click(dayBox('월'))
    await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))
    await user.click(
      within(screen.getByRole('group', { name: '요일 변경 확인' })).getByRole('button', {
        name: '다시 고르기',
      }),
    )
    // 확인 중 칸을 고쳐도 확인은 처음부터
    await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))
    await user.click(dayBox('수'))
    expect(screen.queryByRole('group', { name: '요일 변경 확인' })).not.toBeInTheDocument()

    await user.click(within(weekdaysPanel()).getByRole('button', { name: '취소' }))
    expect(sent).toEqual([])
    expect(screen.queryByRole('region', { name: '수업 요일 변경' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '요일 변경' })).toHaveFocus()
    expect(screen.getByText('화·목·토')).toBeInTheDocument()
  })

  it('수업 요일 변경: 반 시작일 전 날짜는 서버 문구를 날짜 칸 아래에 — 칸은 열린 채, 요일은 그대로', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12')
    await openWeekdays(user)
    const date = screen.getByLabelText('기준 날짜')

    await user.type(date, '2026-12-01')
    await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))
    await user.click(
      within(screen.getByRole('group', { name: '요일 변경 확인' })).getByRole('button', {
        name: '변경',
      }),
    )

    await waitFor(() =>
      expect(date).toHaveAccessibleDescription(
        /기준 날짜는 반 시작일\(2026-12-10\)보다 앞일 수 없어요/,
      ),
    )
    expect(date).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(screen.getByText('화·목·토')).toBeInTheDocument()
    // 날짜를 고치면 서버 문구는 지운다
    await user.clear(date)
    await user.type(date, '2026-12-23')
    expect(date).not.toHaveAttribute('aria-invalid')
  })

  it('수업 요일 변경: 요일 값 오류(weekdays[n])는 요일 칸에, 사용 기간 밖(403)은 칸 아래 서버 문구', async () => {
    const user = userEvent.setup()
    server.use(
      weekdaysProblem(400, {
        code: 'VALIDATION',
        title: '입력값을 확인해 주세요',
        errors: [{ field: 'weekdays[1]', message: '요일은 1(월)~7(일)' }],
      }),
    )
    renderAt('/admin/classes/12')
    await openWeekdays(user)
    const send = async () => {
      await user.click(within(weekdaysPanel()).getByRole('button', { name: '변경' }))
      await user.click(
        within(screen.getByRole('group', { name: '요일 변경 확인' })).getByRole('button', {
          name: '변경',
        }),
      )
    }
    await user.type(screen.getByLabelText('기준 날짜'), '2026-12-23')
    await send()

    await waitFor(() =>
      expect(screen.getByRole('group', { name: '새 수업 요일' })).toHaveAccessibleDescription(
        '요일은 1(월)~7(일)',
      ),
    )
    expect(screen.queryByText('입력값을 확인해 주세요')).not.toBeInTheDocument()

    server.use(weekdaysProblem(403, { code: 'LICENSE_INACTIVE', title: '사용 기간이 아니에요' }))
    await send()
    expect(await within(weekdaysPanel()).findByText('사용 기간이 아니에요')).toBeInTheDocument()
    expect(screen.getByText('화·목·토')).toBeInTheDocument()
  })
})

// A-05 교재 사용권(#66, BE #48 7.5) — 보기만. 값은 서버 그대로(상태·남은 날·학생 수)
describe('A-05 교재 사용권', () => {
  const page = () => screen.findByRole('heading', { name: '교재 사용권', level: 1 })

  it('연계 학원: 권마다 교재·기간·상태·남은 날·학생 수(사용 / 한도), 서버 순서 그대로, 기준일', async () => {
    renderAt('/admin/licenses')
    await page()

    const table = await screen.findByRole('table', { name: '교재 사용권' })
    // 마지막 칸은 "지금 학생 수 / 한도" — 어느 쪽이 한도인지 머리글에(#117)
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['교재', '기간', '상태', '남은 날', '학생 수 / 한도'])
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => [...r.querySelectorAll('td')].map((td) => td.textContent))).toEqual([
      ['민트 · 겨울 (L1-B1)', '2026-09-01 ~ 2026-11-30', '끝남', '—', '3 / 20'],
      ['그린 · 겨울 (L2-B1)', '2026-12-01 ~ 2027-02-28', '사용 중', '72일', '18 / 20'],
      ['그린 · 봄 (L2-B2)', '2027-03-01 ~ 2027-05-31', '시작 전', '—', '0 / 20'],
      ['블루 · 겨울 (L3-B1)', '2026-12-01 ~ 2027-02-28', '사용 중', '72일', '22 / 20 한도 넘음'],
    ])
    expect(screen.getByText('기준일 12/19 (토)')).toBeInTheDocument()
    expect(screen.getByText('사용권 변경은 운영자에게 요청')).toBeInTheDocument()
  })

  it('한도를 넘은 권이 있으면 무엇이 막히는지 안내(지금 학생은 그대로)', async () => {
    renderAt('/admin/licenses')
    await screen.findByRole('table', { name: '교재 사용권' })
    expect(
      screen.getByText(
        '한도를 넘은 교재는 그 교재 반으로 새 등록·반 이동만 막힘(지금 학생은 그대로)',
      ),
    ).toBeInTheDocument()
  })

  it('한도를 넘은 권이 없으면 그 안내는 없다', async () => {
    setMockLicenses({
      ...MOCK_LICENSES.linked,
      items: MOCK_LICENSES.linked.items.filter((i) => i.usedSeats <= i.seats),
    })
    renderAt('/admin/licenses')
    await screen.findByRole('table', { name: '교재 사용권' })
    expect(screen.queryByText(/한도를 넘은 교재는/)).not.toBeInTheDocument()
    expect(screen.queryByText('한도 넘음')).not.toBeInTheDocument()
  })

  it('직영 학원: 표 대신 "직영 학원 — 모든 교재 제한 없이 사용"', async () => {
    setMockLicenses(MOCK_LICENSES.direct)
    renderAt('/admin/licenses')
    await page()

    expect(await screen.findByText('직영 학원 — 모든 교재 제한 없이 사용')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('연계 학원인데 지정 전이면 "지정된 교재 없음"', async () => {
    setMockLicenses(MOCK_LICENSES.linkedEmpty)
    renderAt('/admin/licenses')

    expect(await screen.findByText('지정된 교재 없음')).toBeInTheDocument()
  })
})

describe('A-03 교사 관리', () => {
  it('목록 표: 아이디·역할·상태·담당 반(이름)·마지막 로그인(한국 시간)', async () => {
    renderAt('/admin/teachers')
    const table = await screen.findByRole('table', { name: '교사 목록' })

    const kim = within(table).getByRole('row', { name: /이선생/ })
    expect(kim).toHaveTextContent('teacher01')
    expect(kim).toHaveTextContent('교사')
    expect(kim).toHaveTextContent('활성')
    expect(await within(kim).findByText('겨울 그린 A반')).toBeInTheDocument()
    expect(kim).toHaveTextContent('2026-11-06 08:05')
    const choi = within(table).getByRole('row', { name: /최선생/ })
    expect(choi).toHaveTextContent('비활성')
    expect(choi).toHaveTextContent('없음')
    expect(within(table).getByRole('row', { name: /박원장/ })).toHaveTextContent('관리자')
  })

  it('교사 추가: 보낸 뒤 목록으로 — 비밀번호는 캐시·주소에 남지 않는다', async () => {
    const user = userEvent.setup()
    const { client, router } = renderAt('/admin/teachers/new')
    await screen.findByRole('heading', { name: '교사 추가' })

    await user.type(screen.getByLabelText('이름'), '정선생')
    await user.type(screen.getByLabelText('아이디'), 'Teacher03')
    await user.type(screen.getByLabelText('비밀번호'), 'secret-pass-9')
    await user.click(
      within(await screen.findByRole('group', { name: '담당 반' })).getByLabelText('겨울 그린 A반'),
    )
    await user.click(screen.getByRole('button', { name: '추가' }))

    const table = await screen.findByRole('table', { name: '교사 목록' })
    expect(within(table).getByRole('row', { name: /정선생/ })).toHaveTextContent('teacher03')
    expect(sent[0]).toEqual({
      method: 'POST',
      path: '/api/v1/admin/teachers',
      body: {
        name: '정선생',
        loginId: 'Teacher03',
        password: 'secret-pass-9',
        role: 'teacher',
        classIds: [ADMIN_MOCK.classId],
      },
    })
    const cache = JSON.stringify([
      client
        .getQueryCache()
        .getAll()
        .map((q) => q.state.data),
      client
        .getMutationCache()
        .getAll()
        .map((m) => m.state.variables),
    ])
    expect(cache).not.toContain('secret-pass-9')
    expect(JSON.stringify(router.state)).not.toContain('secret-pass-9')
  })

  it('아이디가 겹치면(409) 아이디 칸 옆에', async () => {
    const user = userEvent.setup()
    renderAt('/admin/teachers/new')
    await screen.findByRole('heading', { name: '교사 추가' })

    await user.type(screen.getByLabelText('이름'), '정선생')
    await user.type(screen.getByLabelText('아이디'), ADMIN_MOCK.takenLoginId)
    await user.type(screen.getByLabelText('비밀번호'), 'secret-pass-9')
    await user.click(screen.getByRole('button', { name: '추가' }))

    expect(await screen.findByText('이미 쓰는 아이디입니다')).toBeInTheDocument()
    expect(screen.getByLabelText('아이디')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('비밀번호')).toHaveValue('') // 보낸 뒤 비움
  })

  it('교사 수정: 바뀐 칸만 보낸다(비밀번호는 비우면 안 보냄)', async () => {
    const user = userEvent.setup()
    renderAt(`/admin/teachers/${ADMIN_MOCK.teacherId}`)
    await screen.findByRole('heading', { name: '이선생' })

    await user.selectOptions(screen.getByLabelText('상태'), 'inactive')
    await user.click(screen.getByRole('button', { name: '저장' }))

    await screen.findByRole('heading', { name: '교사 관리' })
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/teachers/21', body: { status: 'inactive' } },
    ])
  })

  it('교사 수정: 담당 반만 바꾸면 담당 반만 보낸다', async () => {
    const user = userEvent.setup()
    renderAt(`/admin/teachers/${ADMIN_MOCK.teacherId}`)
    await screen.findByRole('heading', { name: '이선생' })

    await user.click(
      await within(screen.getByRole('group', { name: '담당 반' })).findByLabelText('겨울 그린 A반'),
    )
    await user.click(screen.getByRole('button', { name: '저장' }))

    await screen.findByRole('heading', { name: '교사 관리' })
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/teachers/21', body: { classIds: [] } },
    ])
  })

  it('자기 계정 비활성화(409)는 상태 칸 옆에', async () => {
    const user = userEvent.setup()
    renderAt(`/admin/teachers/${ADMIN_MOCK.adminId}`)
    await screen.findByRole('heading', { name: '박원장' })

    await user.selectOptions(screen.getByLabelText('상태'), 'inactive')
    await user.click(screen.getByRole('button', { name: '저장' }))

    expect(await screen.findByText('자기 계정은 비활성화할 수 없습니다')).toBeInTheDocument()
    expect(screen.getByLabelText('상태')).toHaveAttribute('aria-invalid', 'true')
  })
})
