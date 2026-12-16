import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { resetAdminMock, STUDENT_MOCK } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { renderRoutes } from '../../test/render'
import { StudentsIndexPage } from './StudentsIndexPage'

// A-02 학생 찾기·퇴원 학생 되살리기·반 넣기(ADM-05, FE #257). 찾기 5.2 POST /admin/students/search,
// 되살리기 PATCH status active(반은 그대로 없음), 반 넣기 POST move

let sent: Array<{ method: string; path: string; body: unknown }>

beforeEach(() => {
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

const problem = (status: number, code: string, title: string) =>
  HttpResponse.json(
    { code, title, status },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

async function searchFor(name: string) {
  const user = userEvent.setup()
  const view = renderRoutes(routes, { initialEntries: ['/admin/students'] })
  const box = await screen.findByRole('textbox', { name: '이름' })
  await user.type(box, name)
  await user.click(screen.getByRole('button', { name: '찾기' }))
  const table = await screen.findByRole('table', { name: `'${name}' 찾은 학생` })
  return { user, table, ...view }
}

const rowOf = (table: HTMLElement, name: string) =>
  within(table).getByRole('row', { name: new RegExp(name) })

describe('A-02 학생 찾기', () => {
  it('이름 일부로 학원 전체를 찾는다: 상태·지금 반(링크/없음), 퇴원은 되살리기, 반 없는 재원은 반 넣기', async () => {
    const { table, client } = await searchFor('문')

    expect(sent).toEqual([
      { method: 'POST', path: '/api/v1/admin/students/search', body: { name: '문' } },
    ])
    const inactive = rowOf(table, STUDENT_MOCK.inactiveName)
    expect(inactive).toHaveTextContent('퇴원')
    expect(inactive).toHaveTextContent('없음')
    expect(
      within(inactive).getByRole('button', { name: `${STUDENT_MOCK.inactiveName} 되살리기` }),
    ).toBeInTheDocument()
    const noClass = rowOf(table, STUDENT_MOCK.noClassName)
    expect(noClass).toHaveTextContent('재원')
    expect(
      within(noClass).getByRole('button', { name: `${STUDENT_MOCK.noClassName} 반 넣기` }),
    ).toBeInTheDocument()
    // 찾는 말(이름)은 쿼리 캐시에 넣지 않는다
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.queryKey),
      ),
    ).not.toContain('문')
  })

  it('반에 있는 학생은 지금 반이 명단 링크, 관리 버튼 없음. 앞뒤 공백은 빼고 보낸다', async () => {
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/admin/students'] })
    await user.type(await screen.findByRole('textbox', { name: '이름' }), '  김민준 ')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    const table = await screen.findByRole('table', { name: "'김민준' 찾은 학생" })

    expect(sent[0]?.body).toEqual({ name: '김민준' })
    const row = rowOf(table, '김민준')
    expect(within(row).getByRole('link', { name: '겨울 그린 A반' })).toHaveAttribute(
      'href',
      '/admin/classes/12/students',
    )
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  it('빈 칸이면 찾기 버튼이 눌리지 않는다. 찾은 학생이 없으면 빈 표 문구', async () => {
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/admin/students'] })
    const box = await screen.findByRole('textbox', { name: '이름' })
    expect(screen.getByRole('button', { name: '찾기' })).toBeDisabled()
    await user.type(box, '   ')
    expect(screen.getByRole('button', { name: '찾기' })).toBeDisabled()

    await user.clear(box)
    await user.type(box, '없는이름')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    const table = await screen.findByRole('table', { name: "'없는이름' 찾은 학생" })
    expect(table).toHaveTextContent('찾은 학생 없음')
  })

  it('50명이 오면 더 있을 수 있다는 안내', async () => {
    server.use(
      http.post('*/api/v1/admin/students/search', () =>
        HttpResponse.json({
          items: Array.from({ length: 50 }, (_, i) => ({
            id: 1000 + i,
            name: `학생${i}`,
            school: null,
            grade: null,
            status: 'active',
            class: { id: 12, name: '겨울 그린 A반' },
          })),
        }),
      ),
    )
    await searchFor('학생')
    expect(screen.getByText('50명까지 표시합니다. 이름을 더 적어 주세요')).toBeInTheDocument()
  })

  it('찾기 실패는 표 대신 오류 문구', async () => {
    server.use(
      http.post('*/api/v1/admin/students/search', () =>
        problem(500, 'INTERNAL', '잠시 후 다시 시도해 주세요'),
      ),
    )
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/admin/students'] })
    await user.type(await screen.findByRole('textbox', { name: '이름' }), '문')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('잠시 후 다시 시도해 주세요')
    expect(screen.queryByRole('table', { name: "'문' 찾은 학생" })).not.toBeInTheDocument()
  })
})

describe('A-02 되살리기·반 넣기', () => {
  it('되살리기: 확인 칸 → PATCH active → 알림, 다시 찾아 그 행이 재원·반 넣기로 바뀐다', async () => {
    const { user, table } = await searchFor('문')
    await user.click(screen.getByRole('button', { name: `${STUDENT_MOCK.inactiveName} 되살리기` }))
    const panel = screen.getByRole('region', { name: `${STUDENT_MOCK.inactiveName} 되살리기` })
    expect(panel).toHaveTextContent('반에는 들어가지 않습니다')
    // 칸은 표 위에 열리므로 포커스를 칸으로 옮긴다
    expect(panel).toHaveFocus()
    sent = []
    await user.click(within(panel).getByRole('button', { name: '되살리기' }))

    const done = await screen.findByRole('status')
    expect(done).toHaveTextContent(
      `${STUDENT_MOCK.inactiveName} 되살림. 이어서 반 넣기를 해야 합니다`,
    )
    // 알림은 결과 표 위 — 포커스를 옮겨 아래쪽 행에서 처리해도 보이게(#259)
    expect(done).toHaveFocus()
    expect(sent[0]).toEqual({
      method: 'PATCH',
      path: '/api/v1/admin/students/330',
      body: { status: 'active' },
    })
    await waitFor(() =>
      expect(
        within(table).getByRole('button', { name: `${STUDENT_MOCK.inactiveName} 반 넣기` }),
      ).toBeInTheDocument(),
    )
    expect(rowOf(table, STUDENT_MOCK.inactiveName)).toHaveTextContent('재원')
    expect(sent.at(-1)).toEqual({
      method: 'POST',
      path: '/api/v1/admin/students/search',
      body: { name: '문' },
    })
  })

  it('반 넣기: 진행 중인 반 고르기 → move → 알림, 그 행의 지금 반이 링크로', async () => {
    const { user, table } = await searchFor('문')
    await user.click(screen.getByRole('button', { name: `${STUDENT_MOCK.noClassName} 반 넣기` }))
    const panel = screen.getByRole('region', { name: `${STUDENT_MOCK.noClassName} 반 넣기` })
    const submit = within(panel).getByRole('button', { name: '반 넣기' })
    expect(submit).toBeDisabled()
    const select = within(panel).getByRole('combobox', { name: '넣을 반' })
    await within(panel).findByRole('option', { name: '겨울 그린 B반' })
    await user.selectOptions(select, '겨울 그린 B반')
    sent = []
    await user.click(submit)

    expect(await screen.findByRole('status')).toHaveTextContent(
      `${STUDENT_MOCK.noClassName} → 겨울 그린 B반 넣음`,
    )
    expect(sent[0]).toEqual({
      method: 'POST',
      path: '/api/v1/admin/students/331/move',
      body: { toClassId: 13 },
    })
    const row = rowOf(table, STUDENT_MOCK.noClassName)
    expect(await within(row).findByRole('link', { name: '겨울 그린 B반' })).toBeInTheDocument()
    expect(within(row).queryByRole('button')).not.toBeInTheDocument()
  })

  async function placeWith(code: string, title: string, status = 409) {
    server.use(http.post('*/api/v1/admin/students/:id/move', () => problem(status, code, title)))
    const { user, table } = await searchFor('문')
    await user.click(screen.getByRole('button', { name: `${STUDENT_MOCK.noClassName} 반 넣기` }))
    const panel = screen.getByRole('region', { name: `${STUDENT_MOCK.noClassName} 반 넣기` })
    await within(panel).findByRole('option', { name: '겨울 그린 B반' })
    await user.selectOptions(
      within(panel).getByRole('combobox', { name: '넣을 반' }),
      '겨울 그린 B반',
    )
    sent = []
    await user.click(within(panel).getByRole('button', { name: '반 넣기' }))
    return { panel, table }
  }

  it('끝난 반(409 CLASS_NOT_ACTIVE): 다시 고르라는 문구, 고른 반을 비우고 반 목록을 다시 받는다', async () => {
    const { panel } = await placeWith('CLASS_NOT_ACTIVE', '진행 중인 반이 아니에요')
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      '진행 중인 반이 아닙니다. 반을 다시 고르세요',
    )
    expect(within(panel).getByRole('combobox', { name: '넣을 반' })).toHaveValue('')
  })

  it('이미 그 반(409 ALREADY_IN_CLASS): 문구 + 다시 찾기', async () => {
    const { panel } = await placeWith('ALREADY_IN_CLASS', '이미 그 반에 있어요')
    expect(await within(panel).findByRole('alert')).toHaveTextContent('이미 그 반에 있습니다')
    await waitFor(() =>
      expect(sent.some((s) => s.path === '/api/v1/admin/students/search')).toBe(true),
    )
  })

  it('퇴원생(409 STUDENT_INACTIVE): 먼저 되살리라는 문구', async () => {
    const { panel } = await placeWith('STUDENT_INACTIVE', '퇴원한 학생이에요')
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      '퇴원한 학생은 먼저 되살려야 합니다',
    )
  })

  it('교재 사용 학생 수 초과(409 LICENSE_SEATS_FULL): 서버 문구 그대로', async () => {
    const { panel } = await placeWith('LICENSE_SEATS_FULL', '사용할 수 있는 학생 수를 넘었어요')
    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      '사용할 수 있는 학생 수를 넘었어요',
    )
  })

  it('관리자가 아니면 찾기 결과에 되살리기·반 넣기 버튼이 없다(교사는 서버 404, ADR 0056)', async () => {
    setMockSession('teacher')
    server.use(
      http.post('*/api/v1/admin/students/search', () =>
        HttpResponse.json({
          items: [
            {
              id: 331,
              name: STUDENT_MOCK.noClassName,
              school: null,
              grade: null,
              status: 'active',
              class: null,
            },
          ],
        }),
      ),
    )
    const user = userEvent.setup()
    // 지금 이 화면은 AdminOnly 안이라 교사가 못 들어온다 — 교사에게 열리는 FE #255 대비로 화면만 따로 그린다
    renderRoutes([{ path: '/', element: <StudentsIndexPage /> }])
    await user.type(await screen.findByRole('textbox', { name: '이름' }), '문')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    const table = await screen.findByRole('table', { name: "'문' 찾은 학생" })
    expect(rowOf(table, STUDENT_MOCK.noClassName)).toHaveTextContent('없음')
    expect(within(table).queryByRole('columnheader', { name: '관리' })).not.toBeInTheDocument()
    expect(within(table).queryByRole('button')).not.toBeInTheDocument()
  })
})
