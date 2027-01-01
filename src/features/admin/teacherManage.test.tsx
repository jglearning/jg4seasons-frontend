import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { mockActiveClasses, resetAdminMock } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { renderRoutes } from '../../test/render'

// TCH-11 교사에게 반 관리·학생 관리(FE #255, BE #165 ADR 0056). 목의 교사 세션은 이선생(id 21) — 담당 반은 겨울 그린 A반(12)뿐.
// 범위는 서버(목)가 정하고, 화면은 관리자 전용·서버 404 버튼만 숨긴다

let sent: Array<{ method: string; path: string; body: unknown }>

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  setMockSession('teacher')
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

function renderAt(path: string) {
  return renderRoutes(routes, { initialEntries: [path] })
}

/** 겨울 그린 A반(12)을 끝난 반으로. resetAdminMock이 되돌림 */
function finishClass12() {
  const klass = mockActiveClasses().find((c) => c.id === 12)
  if (klass) klass.status = 'finished'
}

describe('교사 반 관리', () => {
  it('담당 반만 보이고, 명단 가져오기(관리자 전용)는 없다. 반 만들기는 있다', async () => {
    renderAt('/admin/classes')
    const table = await screen.findByRole('table', { name: '반 목록' })

    expect(within(table).getByRole('link', { name: '겨울 그린 A반' })).toBeInTheDocument()
    expect(within(table).queryByText('겨울 그린 B반')).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '명단 가져오기' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '반 만들기' })).toBeInTheDocument()
  })

  it('관리자는 명단 가져오기가 그대로 보인다', async () => {
    setMockSession('admin')
    renderAt('/admin/classes')
    await screen.findByRole('table', { name: '반 목록' })
    expect(screen.getByRole('link', { name: '명단 가져오기' })).toBeInTheDocument()
  })

  it('반 만들기: 나는 고정 줄(자동 포함), 고르기 목록에서 빠지고 보내지 않는다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/new')
    await screen.findByRole('heading', { name: '반 만들기' })

    expect(screen.getByText('담당 교사에 나(이선생)는 자동으로 들어감')).toBeInTheDocument()
    const group = screen.getByRole('group', { name: '함께 담당할 교사' })
    await within(group).findByRole('checkbox', { name: '박원장' })
    expect(within(group).queryByRole('checkbox', { name: '이선생' })).not.toBeInTheDocument()

    await user.type(screen.getByRole('textbox', { name: '반 이름' }), '교사가 만든 반')
    await user.selectOptions(screen.getByRole('combobox', { name: '권' }), 'L2-B1')
    await user.type(screen.getByLabelText('개강일'), '2026-12-20')
    await user.click(screen.getByRole('checkbox', { name: '월' }))
    await user.click(screen.getByRole('button', { name: '만들기' }))

    // 서버가 나를 넣어 만든 반 상세로 간다
    expect(await screen.findByRole('heading', { name: '교사가 만든 반' })).toBeInTheDocument()
    expect(sent[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/admin/classes',
      body: { teacherIds: [] },
    })
  })

  it('관리자 반 만들기는 그대로 "담당 교사" 목록에 모두(고정 줄 없음)', async () => {
    setMockSession('admin')
    renderAt('/admin/classes/new')
    const group = await screen.findByRole('group', { name: '담당 교사' })
    await within(group).findByRole('checkbox', { name: '이선생' })
    expect(within(group).getByRole('checkbox', { name: '박원장' })).toBeInTheDocument()
    expect(screen.queryByText(/자동으로 들어감/)).not.toBeInTheDocument()
  })

  it('반 상세: 담당에서 나를 빼면 안내, 저장하면 반 관리 목록으로 가고 그 반은 없다', async () => {
    const user = userEvent.setup()
    const { router } = renderAt('/admin/classes/12')
    const group = await screen.findByRole('group', { name: '담당 교사' })
    const me = await within(group).findByRole('checkbox', { name: '이선생' })
    expect(screen.queryByText(/내 목록에서 사라짐/)).not.toBeInTheDocument()

    await user.click(me)
    expect(screen.getByRole('status')).toHaveTextContent(
      '저장하면 이 반이 내 목록에서 사라짐. 되돌리려면 관리자에게 요청해야 함',
    )
    await user.click(screen.getByRole('button', { name: '저장' }))

    await waitFor(() => expect(router.state.location.pathname).toBe('/admin/classes'))
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/classes/12', body: { teacherIds: [] } },
    ])
    expect(await screen.findByRole('table', { name: '반 목록' })).toHaveTextContent('만든 반 없음')
  })

  it('반 상세: 담당 반의 수업 요일을 바꿀 수 있다(BE #182 — 관리자·담당 교사)', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12')
    await screen.findByRole('heading', { name: '겨울 그린 A반' })

    await user.click(screen.getByRole('button', { name: '요일 변경' }))
    const panel = screen.getByRole('region', { name: '수업 요일 변경' })
    await user.click(within(panel).getByRole('checkbox', { name: '토' }))
    await user.type(within(panel).getByLabelText('기준 날짜'), '2026-12-23')
    await user.click(within(panel).getByRole('button', { name: '변경' }))
    await user.click(
      within(screen.getByRole('group', { name: '요일 변경 확인' })).getByRole('button', {
        name: '변경',
      }),
    )

    expect(await screen.findByText(/수업 요일을 변경했습니다/)).toBeInTheDocument()
    expect(sent).toEqual([
      {
        method: 'PUT',
        path: '/api/v1/admin/classes/12/weekdays',
        body: { weekdays: [2, 4], fromDate: '2026-12-23' },
      },
    ])
    expect(screen.getByText('화·목')).toBeInTheDocument()
  })
})

describe('교사 학생 명단', () => {
  it('끝난 담당 반: 카드 보기·학생 추가·선택·재발급 숨김(서버 404), 반 이동·퇴원은 있다', async () => {
    finishClass12()
    renderAt('/admin/classes/12/students')
    const table = await screen.findByRole('table', { name: '학생 명단' })

    expect(screen.queryByRole('button', { name: /카드 보기/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: '학생 추가' })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '선택한 학생' })).not.toBeInTheDocument()
    expect(within(table).queryByRole('checkbox')).not.toBeInTheDocument()
    expect(within(table).getByRole('button', { name: '김민준 퇴원' })).toBeInTheDocument()
  })

  it('정보 수정: 담당 반 학생의 학교를 고치면 그 칸만 보내고 명단에 반영(#306)', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    const table = await screen.findByRole('table', { name: '학생 명단' })

    await user.click(within(table).getByRole('button', { name: '이서연 정보 수정' }))
    const panel = screen.getByRole('region', { name: '이서연 정보 수정' })
    const school = within(panel).getByRole('textbox', { name: '학교' })
    await user.clear(school)
    await user.type(school, 'D중')
    await user.click(within(panel).getByRole('button', { name: '저장' }))

    expect(await screen.findByRole('status')).toHaveTextContent('이서연 정보 수정함')
    expect(sent).toEqual([
      { method: 'PATCH', path: '/api/v1/admin/students/302', body: { school: 'D중' } },
    ])
    const row = screen.getByRole('row', { name: /이서연/ })
    await waitFor(() => expect(row).toHaveTextContent('D중'))
  })

  it('끝난 반이어도 관리자는 카드 보기·학생 추가·재발급이 그대로', async () => {
    finishClass12()
    setMockSession('admin')
    renderAt('/admin/classes/12/students')
    await screen.findByRole('table', { name: '학생 명단' })
    expect(screen.getByRole('button', { name: /카드 보기/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '학생 추가' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: '선택한 학생' })).toBeInTheDocument()
  })

  it('퇴원 안내: 내 목록에서 사라지고 관리자에게 요청해야 되돌린다', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await screen.findByRole('table', { name: '학생 명단' })
    await user.click(screen.getByRole('button', { name: '김민준 퇴원' }))
    const panel = screen.getByRole('region', { name: '김민준 퇴원' })
    expect(panel).toHaveTextContent('내 목록에서 사라짐')
    expect(panel).toHaveTextContent('다른 반에도 있으면 그 반에서도 빠짐')
    expect(panel).toHaveTextContent('되돌리려면 관리자에게 요청해야 함')
    expect(panel).not.toHaveTextContent('학생 찾기')
  })

  it('반 이동: 학원 전체 진행 중 반에서 고르고, 내 반이 아니면 다시 옮길 수 없다고 안내', async () => {
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await screen.findByRole('table', { name: '학생 명단' })
    await user.click(screen.getByRole('button', { name: '이서연 반 이동' }))
    const panel = screen.getByRole('region', { name: '이서연 반 이동' })
    const select = within(panel).getByRole('combobox', { name: '옮길 반' })
    await within(panel).findByRole('option', { name: '겨울 그린 B반' })
    expect(within(panel).queryByText(/다시 옮길 수 없음/)).not.toBeInTheDocument()

    await user.selectOptions(select, '13')
    expect(await within(panel).findByRole('status')).toHaveTextContent(
      '내 반이 아니라 옮긴 뒤에는 이 학생을 다시 옮길 수 없음',
    )
    await user.click(within(panel).getByRole('button', { name: '반 이동' }))
    expect(await screen.findByText('이서연 → 겨울 그린 B반 이동함')).toBeInTheDocument()
    expect(sent).toEqual([
      { method: 'POST', path: '/api/v1/admin/students/302/move', body: { toClassId: 13 } },
    ])
  })

  it('반 이동: 옮길 반이 내 다른 담당 반이면 안내 없음', async () => {
    server.use(
      http.get('*/api/v1/admin/classes', () =>
        HttpResponse.json({ items: mockActiveClasses(), total: mockActiveClasses().length }),
      ),
    )
    const user = userEvent.setup()
    renderAt('/admin/classes/12/students')
    await screen.findByRole('table', { name: '학생 명단' })
    await user.click(screen.getByRole('button', { name: '이서연 반 이동' }))
    const panel = screen.getByRole('region', { name: '이서연 반 이동' })
    await within(panel).findByRole('option', { name: '겨울 그린 B반' })
    await user.selectOptions(within(panel).getByRole('combobox', { name: '옮길 반' }), '13')
    // 담당 반 목록을 받은 뒤에도 안내가 없다
    await waitFor(() =>
      expect(within(panel).getByRole('button', { name: '반 이동' })).toBeEnabled(),
    )
    expect(within(panel).queryByText(/다시 옮길 수 없음/)).not.toBeInTheDocument()
  })
})

describe('교사 학생 관리(찾기)', () => {
  it('안내는 "내 반 학생만", 결과는 담당 반 지금 학생만(퇴원·반 없는 학생 없음)', async () => {
    const user = userEvent.setup()
    renderAt('/admin/students')
    const box = await screen.findByRole('textbox', { name: '이름' })
    expect(screen.getByText('이름 일부. 내 반 학생만')).toBeInTheDocument()
    expect(screen.getByText('반을 고르면 명단·추가·개인 코드 재발급')).toBeInTheDocument()

    await user.type(box, '문')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    const table = await screen.findByRole('table', { name: "'문' 찾은 학생" })
    expect(table).toHaveTextContent('찾은 학생 없음')
  })
})
