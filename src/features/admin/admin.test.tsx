import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
    expect(screen.getByText('1번째 회차부터')).toBeInTheDocument()
  })

  /** 반 만들기 칸을 채운다(시작 회차 빼고) */
  async function fillNewClass(user: ReturnType<typeof userEvent.setup>) {
    await screen.findByRole('heading', { name: '반 만들기' })
    await user.type(screen.getByLabelText('반 이름'), '겨울 그린 C반')
    await user.selectOptions(screen.getByLabelText('권'), 'L2-B1')
    await user.type(screen.getByLabelText('개강일'), '2026-12-22')
    await user.click(within(screen.getByRole('group', { name: '수업 요일' })).getByLabelText('화'))
  }

  it('반 만들기: 시작 회차를 숫자로 보내고, 만든 반 상세에 표시(BE #173)', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = screen.getByRole('textbox', { name: '시작 회차' })
    expect(start).toHaveValue('1')
    expect(screen.getByText('권·개강일·수업 요일·시작 회차는 만든 뒤 바꿀 수 없음')).toBeVisible()

    await user.clear(start)
    await user.type(start, '7')
    await user.click(screen.getByRole('button', { name: '만들기' }))

    expect(await screen.findByRole('heading', { name: '겨울 그린 C반' })).toBeInTheDocument()
    expect(sent.map((s) => s.body)).toEqual([expect.objectContaining({ startLessonNumber: 7 })])
    expect(screen.getByText('7번째 회차부터')).toBeInTheDocument()
  })

  it('반 만들기: 보충 회차가 있는 권(블랙)을 고르면 시작 회차 안내가 Day 번호와 다르다고 알림', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await screen.findByRole('heading', { name: '반 만들기' })
    const start = screen.getByRole('textbox', { name: '시작 회차' })
    expect(start).toHaveAccessibleDescription('교재 중간부터 시작하는 반만 변경')

    await user.selectOptions(screen.getByLabelText('권'), 'K-B1')
    expect(start).toHaveAccessibleDescription(
      '이 권은 보충 회차가 끼어 있어 교재의 Day 번호와 다름. 보충 회차도 세어 진도표 순서로 입력',
    )

    await user.selectOptions(screen.getByLabelText('권'), 'L4-B4')
    expect(start).toHaveAccessibleDescription('교재 중간부터 시작하는 반만 변경')
  })

  it('반 만들기: 시작 회차가 1 이상 정수가 아니면 보내지 않고 그 칸에 안내', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = screen.getByRole('textbox', { name: '시작 회차' })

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

  it('반 만들기: 권의 회차 수를 넘으면 서버 문구를 시작 회차 칸 아래에', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await fillNewClass(user)
    const start = screen.getByRole('textbox', { name: '시작 회차' })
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
