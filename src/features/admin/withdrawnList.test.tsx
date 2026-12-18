import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { resetAdminMock, STUDENT_MOCK } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { renderRoutes } from '../../test/render'
import type { WithdrawnStudent } from './studentsApi'

// A-02 퇴원생 목록(ADM-06, FE #262). GET /admin/students/withdrawn(BE #167) — 관리자만, 한 쪽 50명

const LIST_PATH = '/api/v1/admin/students/withdrawn'
const NAME = STUDENT_MOCK.inactiveName

let sent: Array<{ method: string; path: string; search: string; body: unknown }>

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  setMockSession('admin')
  sent = []
  server.events.on('request:start', async ({ request }) => {
    const url = new URL(request.url)
    if (!url.pathname.startsWith('/api/v1/admin/students')) return
    const text = request.method === 'GET' ? '' : await request.clone().text()
    sent.push({
      method: request.method,
      path: url.pathname,
      search: url.search,
      body: text ? JSON.parse(text) : null,
    })
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

/** 퇴원생 count명(학생1이 가장 최근). PATCH로 되살리면 빠진다 */
function useManyWithdrawn(count: number) {
  let rows: WithdrawnStudent[] = Array.from({ length: count }, (_, i) => ({
    id: 1001 + i,
    name: `학생${i + 1}`,
    school: null,
    grade: null,
    withdrawnAt: '2026-12-16T01:00:00Z',
    withdrawnBy: { id: 21, name: '이선생' },
  }))
  server.use(
    http.get(`*${LIST_PATH}`, ({ request }) => {
      const query = new URL(request.url).searchParams
      const page = Number(query.get('page'))
      const size = Number(query.get('size'))
      return HttpResponse.json({
        total: rows.length,
        items: rows.slice(page * size, (page + 1) * size),
      })
    }),
    http.patch('*/api/v1/admin/students/:id', ({ params }) => {
      rows = rows.filter((r) => r.id !== Number(params.id))
      return HttpResponse.json({ id: Number(params.id), status: 'active' })
    }),
  )
}

async function openList() {
  const user = userEvent.setup()
  const view = renderRoutes(routes, { initialEntries: ['/admin/students'] })
  await user.click(await screen.findByRole('button', { name: '퇴원생 목록' }))
  const table = await screen.findByRole('table', { name: '퇴원생 목록' })
  return { user, table, ...view }
}

const rowOf = (table: HTMLElement, name: string) =>
  within(table).getByRole('row', { name: new RegExp(name) })

async function restoreFromList(user: ReturnType<typeof userEvent.setup>, name: string) {
  const table = screen.getByRole('table', { name: '퇴원생 목록' })
  await user.click(within(table).getByRole('button', { name: `${name} 되살리기` }))
  const panel = screen.getByRole('region', { name: `${name} 되살리기` })
  expect(panel).toHaveFocus()
  await user.click(within(panel).getByRole('button', { name: '되살리기' }))
  return screen.findByRole('region', { name: `${name} 반 넣기` })
}

describe('A-02 퇴원생 목록', () => {
  it('버튼으로 연다: 한국 시간 퇴원 시각·퇴원시킨 사람, 모르면 "모름", 제목에 인원과 포커스. 쪽 이동은 없음', async () => {
    const { user, table, client } = await openList()

    expect(sent).toEqual([
      { method: 'GET', path: LIST_PATH, search: '?page=0&size=50', body: null },
    ])
    expect(screen.getByRole('heading', { name: '퇴원생 2명' })).toHaveFocus()
    expect(
      within(rowOf(table, NAME))
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual([NAME, 'A중', '중1', '2026-12-16 00:30', '이선생', '되살리기'])
    expect(
      within(rowOf(table, STUDENT_MOCK.unknownWithdrawnName))
        .getAllByRole('cell')
        .map((c) => c.textContent),
    ).toEqual([STUDENT_MOCK.unknownWithdrawnName, '', '', '모름', '모름', '되살리기'])
    expect(screen.queryByRole('group', { name: '퇴원생 목록 쪽 이동' })).not.toBeInTheDocument()
    const keys = client
      .getQueryCache()
      .getAll()
      .map((q) => q.queryKey)
    expect(keys).toContainEqual(['admin', 'students', 'withdrawn', 0])
    expect(JSON.stringify(keys)).not.toContain(NAME)

    await user.click(screen.getByRole('button', { name: '퇴원생 목록 닫기' }))
    expect(screen.queryByRole('table', { name: '퇴원생 목록' })).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: '퇴원생 목록' })).toBeInTheDocument()
  })

  it('퇴원생이 없으면 빈 표 문구', async () => {
    useManyWithdrawn(0)
    const { table } = await openList()
    expect(table).toHaveTextContent('퇴원한 학생 없음')
    expect(screen.getByRole('heading', { name: '퇴원생 0명' })).toBeInTheDocument()
  })

  it('교사에게는 버튼이 없다(서버 403)', async () => {
    setMockSession('teacher')
    renderRoutes(routes, { initialEntries: ['/admin/students'] })
    // 반 목록까지 받은 뒤(세션도 확인된 뒤)
    await screen.findByRole('link', { name: '겨울 그린 A반' })
    expect(screen.getByText('이름 일부. 내 반 학생만')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '퇴원생 목록' })).not.toBeInTheDocument()
  })

  it('목록을 못 받으면 오류와 다시 시도', async () => {
    let fail = true
    server.use(
      http.get(`*${LIST_PATH}`, () =>
        fail
          ? HttpResponse.json(
              { code: 'INTERNAL', title: '잠시 후 다시 시도해 주세요', status: 500 },
              { status: 500, headers: { 'Content-Type': 'application/problem+json' } },
            )
          : HttpResponse.json({ total: 0, items: [] }),
      ),
    )
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/admin/students'] })
    await user.click(await screen.findByRole('button', { name: '퇴원생 목록' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('잠시 후 다시 시도해 주세요')
    fail = false
    await user.click(screen.getByRole('button', { name: '다시 시도' }))
    expect(await screen.findByRole('table', { name: '퇴원생 목록' })).toHaveTextContent(
      '퇴원한 학생 없음',
    )
  })
})

describe('A-02 퇴원생 목록 쪽 이동', () => {
  it('51명: 다음 → 51번째, 끝 쪽에서 다음은 막힘, 이전 → 처음. 옮기면 제목으로 포커스', async () => {
    useManyWithdrawn(51)
    const { user, table } = await openList()
    const pager = screen.getByRole('group', { name: '퇴원생 목록 쪽 이동' })
    const prev = within(pager).getByRole('button', { name: '이전' })
    const next = within(pager).getByRole('button', { name: '다음' })
    expect(pager).toHaveTextContent('1 / 2')
    expect(prev).toBeDisabled()
    expect(within(table).getByText('학생50')).toBeInTheDocument()
    expect(within(table).queryByText('학생51')).not.toBeInTheDocument()

    await user.click(next)
    expect(await screen.findByText('학생51')).toBeInTheDocument()
    expect(screen.queryByText('학생50')).not.toBeInTheDocument()
    expect(sent.at(-1)?.search).toBe('?page=1&size=50')
    expect(pager).toHaveTextContent('2 / 2')
    expect(next).toBeDisabled()
    expect(screen.getByRole('heading', { name: '퇴원생 51명' })).toHaveFocus()

    await user.click(prev)
    expect(await screen.findByText('학생50')).toBeInTheDocument()
    expect(pager).toHaveTextContent('1 / 2')
  })

  it('마지막 쪽의 마지막 학생을 되살리면 앞 쪽을 보이고, 반 넣기 칸은 그대로', async () => {
    useManyWithdrawn(51)
    const { user } = await openList()
    await user.click(screen.getByRole('button', { name: '다음' }))
    await screen.findByText('학생51')

    const place = await restoreFromList(user, '학생51')
    expect(await screen.findByText('학생50')).toBeInTheDocument()
    // 앞 쪽은 캐시에 있던 것이 먼저 보인다(그때 제목은 아직 51명) — 전체 수는 앞 쪽을 다시 받은 뒤라 기다린다(#268)
    expect(await screen.findByRole('heading', { name: '퇴원생 50명' })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: '퇴원생 목록 쪽 이동' })).not.toBeInTheDocument()
    expect(place).toBeInTheDocument()
    expect(place).toHaveFocus()
  })
})

describe('A-02 퇴원생 목록에서 되살리기', () => {
  it('되살리기 → 같은 칸이 반 넣기로 → 반에 넣으면 알림, 목록에서 빠진다', async () => {
    const { user } = await openList()
    sent = []
    const place = await restoreFromList(user, NAME)

    expect(place).toHaveFocus()
    expect(place).toHaveTextContent('되살렸습니다. 이어서 넣을 반을 고르세요')
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      path: '/api/v1/admin/students/330',
      body: { status: 'active' },
    })
    expect(await screen.findByRole('heading', { name: '퇴원생 1명' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: `${NAME} 되살리기` })).not.toBeInTheDocument()

    await within(place).findByRole('option', { name: '겨울 그린 B반' })
    await user.selectOptions(
      within(place).getByRole('combobox', { name: '넣을 반' }),
      '겨울 그린 B반',
    )
    await user.click(within(place).getByRole('button', { name: '반 넣기' }))
    const done = await screen.findByRole('status')
    expect(done).toHaveTextContent(`${NAME} → 겨울 그린 B반 넣음`)
    expect(done).toHaveFocus()
    expect(sent.find((s) => s.path.endsWith('/move'))).toMatchObject({
      path: '/api/v1/admin/students/330/move',
      body: { toClassId: 13 },
    })
    expect(screen.queryByRole('region', { name: `${NAME} 반 넣기` })).not.toBeInTheDocument()
  })

  it('반 넣기를 취소하면 학생 찾기에서 넣을 수 있다고 알린다. 되살리기 전 취소는 알림 없음', async () => {
    const { user, table } = await openList()
    await user.click(within(table).getByRole('button', { name: `${NAME} 되살리기` }))
    await user.click(screen.getByRole('button', { name: '취소' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    // 칸이 사라지면 포커스를 칸을 연 버튼으로 돌려준다(키보드가 페이지 맨 앞으로 튀지 않게)
    expect(within(table).getByRole('button', { name: `${NAME} 되살리기` })).toHaveFocus()

    const place = await restoreFromList(user, NAME)
    await user.click(within(place).getByRole('button', { name: '취소' }))
    expect(screen.getByRole('status')).toHaveTextContent(
      `${NAME} 되살림. 반은 학생 찾기에서 넣을 수 있습니다`,
    )
    expect(screen.getByRole('status')).toHaveFocus()
  })

  it('열려 있는 찾기 결과도 다시 받는다: 목록에서 되살리면 찾기 행이 재원으로', async () => {
    const { user } = await openList()
    await user.type(screen.getByRole('textbox', { name: '이름' }), '문')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    const found = await screen.findByRole('table', { name: "'문' 찾은 학생" })
    expect(rowOf(found, NAME)).toHaveTextContent('퇴원')

    await restoreFromList(user, NAME)
    await waitFor(() => expect(rowOf(found, NAME)).toHaveTextContent('재원'))
  })

  it('반대로 찾기에서 되살리면 열린 목록에서 빠진다', async () => {
    const { user } = await openList()
    await user.type(screen.getByRole('textbox', { name: '이름' }), '문')
    await user.click(screen.getByRole('button', { name: '찾기' }))
    const found = await screen.findByRole('table', { name: "'문' 찾은 학생" })
    await user.click(within(found).getByRole('button', { name: `${NAME} 되살리기` }))
    const panel = screen.getByRole('region', { name: `${NAME} 되살리기` })
    await user.click(within(panel).getByRole('button', { name: '되살리기' }))

    expect(await screen.findByRole('heading', { name: '퇴원생 1명' })).toBeInTheDocument()
  })

  it('되살리기 실패는 칸 안 오류, 반 넣기로 넘어가지 않는다', async () => {
    server.use(
      http.patch('*/api/v1/admin/students/:id', () =>
        HttpResponse.json(
          { code: 'NOT_FOUND', title: '학생을 찾을 수 없어요', status: 404 },
          { status: 404, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const { user, table } = await openList()
    await user.click(within(table).getByRole('button', { name: `${NAME} 되살리기` }))
    const panel = screen.getByRole('region', { name: `${NAME} 되살리기` })
    await user.click(within(panel).getByRole('button', { name: '되살리기' }))
    expect(await within(panel).findByRole('alert')).toHaveTextContent('학생을 찾을 수 없어요')
    expect(screen.queryByRole('region', { name: `${NAME} 반 넣기` })).not.toBeInTheDocument()
  })
})
