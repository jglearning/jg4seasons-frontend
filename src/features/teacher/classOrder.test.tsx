import { fireEvent, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { resetAdminMock } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { resetTeacherMock } from '../../mocks/teacherData'
import { renderRoutes } from '../../test/render'
import { dropIndex, inOrder, moveTo, type Box } from './classOrder'

// T-02 반 순서 옮기기(#283, BE #180). 목의 진행 중인 반은 겨울 그린 A반(12)·B반(13)

const A = '겨울 그린 A반'
const B = '겨울 그린 B반'
const ORDER_URL = '*/api/v1/admin/classes/order'

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  resetTeacherMock()
  setMockSession('admin')
})

const renderList = () => renderRoutes(routes, { initialEntries: ['/teacher'] })
const handle = (name: string) => screen.findByRole('button', { name: `${name} 순서 옮기기` })
const cardNames = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)

/** 순서 저장 요청을 가로채 본문을 모은다. respond가 없으면 204 */
function watchOrder(respond?: (count: number) => Promise<Response | void> | Response | void) {
  const sent: number[][] = []
  server.use(
    http.put(ORDER_URL, async ({ request }) => {
      const body = (await request.json()) as { classIds: number[] }
      sent.push(body.classIds)
      return (await respond?.(sent.length)) ?? new HttpResponse(null, { status: 204 })
    }),
  )
  return sent
}

describe('놓을 자리 계산', () => {
  // 3칸 격자 두 줄: 0 1 2 / 3 4 (카드 100×80, 틈 20)
  const box = (col: number, row: number): Box => ({
    left: col * 120,
    right: col * 120 + 100,
    top: row * 100,
    bottom: row * 100 + 80,
  })
  const grid = [box(0, 0), box(1, 0), box(2, 0), box(0, 1), box(1, 1)]

  it('같은 줄에서는 카드 가운데의 왼쪽이면 그 앞, 오른쪽이면 그 뒤', () => {
    expect(dropIndex(grid, 130, 40)).toBe(1)
    expect(dropIndex(grid, 190, 40)).toBe(2)
  })

  it('아래 줄 카드 위에서는 그 줄의 자리', () => {
    expect(dropIndex(grid, 10, 140)).toBe(3)
    expect(dropIndex(grid, 190, 140)).toBe(5)
  })

  it('맨 앞·줄 끝·줄 사이 틈·맨 뒤', () => {
    expect(dropIndex(grid, 0, 0)).toBe(0)
    // 윗줄 마지막 카드의 오른쪽 = 아랫줄 첫 카드 앞
    expect(dropIndex(grid, 340, 40)).toBe(3)
    expect(dropIndex(grid, 200, 90)).toBe(3)
    expect(dropIndex(grid, 300, 300)).toBe(5)
    expect(dropIndex([], 10, 10)).toBe(0)
  })

  it('옮기기: 끼워 넣을 번호는 옮기기 전 기준, 제자리면 같은 배열', () => {
    const items = ['a', 'b', 'c', 'd']
    expect(moveTo(items, 0, 3)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveTo(items, 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveTo(items, 1, 4)).toEqual(['a', 'c', 'd', 'b'])
    expect(moveTo(items, 1, 1)).toBe(items)
    expect(moveTo(items, 1, 2)).toBe(items)
    expect(moveTo(items, 0, -1)).toBe(items)
    expect(moveTo(items, 3, 5)).toBe(items)
  })

  it('순서에 없는 항목은 뒤에 원래 순서대로', () => {
    const items = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }]
    expect(inOrder(items, [3, 1]).map((x) => x.id)).toEqual([3, 1, 2, 4])
  })
})

describe('T-02 반 순서', () => {
  it('관리자: 손잡이에서 방향키로 옮기면 화면이 바로 바뀌고 보이는 반 전체를 순서대로 저장', async () => {
    const sent = watchOrder()
    const user = userEvent.setup()
    renderList()

    const b = await handle(B)
    expect(b).toHaveAccessibleDescription('손잡이를 끌거나 방향키로 순서를 바꿉니다')
    b.focus()
    await user.keyboard('{ArrowLeft}')

    expect(cardNames()).toEqual([B, A])
    expect(await screen.findByText(`${B} 1번째로 이동 · 순서 저장함`)).toHaveAttribute(
      'role',
      'status',
    )
    expect(sent).toEqual([[13, 12]])
    // 옮긴 뒤에도 같은 반의 손잡이에 포커스
    expect(await handle(B)).toHaveFocus()
  })

  it('저장하면 서버 순서가 바뀐다(목) — 다시 받아도 같은 순서', async () => {
    const user = userEvent.setup()
    renderList()
    ;(await handle(A)).focus()
    await user.keyboard('{ArrowDown}')
    await screen.findByText(`${A} 2번째로 이동 · 순서 저장함`)

    const again = (await (await fetch('/api/v1/teacher/classes')).json()) as {
      items: Array<{ id: number }>
    }
    expect(again.items.map((c) => c.id)).toEqual([13, 12])
  })

  it('첫 카드의 앞·마지막 카드의 뒤로는 옮기지 않는다(요청 없음)', async () => {
    const sent = watchOrder()
    const user = userEvent.setup()
    renderList()
    ;(await handle(A)).focus()
    await user.keyboard('{ArrowLeft}{ArrowUp}')
    ;(await handle(B)).focus()
    await user.keyboard('{ArrowRight}{ArrowDown}')

    expect(cardNames()).toEqual([A, B])
    expect(sent).toEqual([])
  })

  it('저장 중에 또 옮기면 앞 요청이 끝난 뒤 마지막 순서만 한 번 더 보낸다', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => (release = resolve))
    const sent = watchOrder((count) => (count === 1 ? gate : undefined))
    const user = userEvent.setup()
    renderList()

    ;(await handle(B)).focus()
    await user.keyboard('{ArrowLeft}')
    await waitFor(() => expect(sent).toHaveLength(1))
    // B A → A B → B A: 가운데 순서는 보내지 않는다
    await user.keyboard('{ArrowRight}')
    await user.keyboard('{ArrowLeft}')
    expect(cardNames()).toEqual([B, A])
    expect(sent).toHaveLength(1)

    release()
    await screen.findByText(`${B} 1번째로 이동 · 순서 저장함`)
    expect(sent).toEqual([
      [13, 12],
      [13, 12],
    ])
  })

  it('저장 실패: 서버 순서로 되돌리고 문구', async () => {
    watchOrder(() => HttpResponse.json({ title: '서버 오류' }, { status: 500 }))
    const user = userEvent.setup()
    renderList()
    ;(await handle(B)).focus()
    await user.keyboard('{ArrowLeft}')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '순서를 저장하지 못했습니다. 다시 시도해 주세요',
    )
    await waitFor(() => expect(cardNames()).toEqual([A, B]))
  })

  it('404(그 사이 반 목록이 바뀜): 문구와 함께 반 목록을 다시 받는다', async () => {
    watchOrder(() =>
      HttpResponse.json({ title: '반을 찾을 수 없어요', code: 'NOT_FOUND' }, { status: 404 }),
    )
    let lists = 0
    server.events.on('request:start', ({ request }) => {
      if (request.method === 'GET' && new URL(request.url).pathname === '/api/v1/teacher/classes')
        lists += 1
    })
    const user = userEvent.setup()
    renderList()
    ;(await handle(B)).focus()
    await user.keyboard('{ArrowLeft}')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '반 목록이 바뀌었습니다. 다시 불러옵니다',
    )
    await waitFor(() => expect(lists).toBe(2))
    await waitFor(() => expect(cardNames()).toEqual([A, B]))
    server.events.removeAllListeners()
  })

  it('손잡이를 잡고 끌어 놓으면 놓은 자리로 옮기고 저장', async () => {
    const sent = watchOrder()
    renderList()
    const a = await handle(A)
    const items = screen.getAllByRole('listitem').filter((li) => li.querySelector('h2'))
    // 한 줄에 두 장(가로 300, 틈 16)
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: Element,
    ) {
      const col = items.indexOf(this as HTMLElement)
      return { left: col * 316, right: col * 316 + 300, top: 0, bottom: 200 } as DOMRect
    })
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }
    const list = items[0].parentElement as HTMLElement

    // 손잡이를 누르기 전에는 카드를 끌 수 없다
    expect(items[0]).toHaveAttribute('draggable', 'false')
    fireEvent.pointerDown(a)
    expect(items[0]).toHaveAttribute('draggable', 'true')
    fireEvent.dragStart(items[0], { dataTransfer })
    // B반 카드의 오른쪽 절반 위 = 맨 뒤
    fireEvent.dragOver(list, { dataTransfer, clientX: 560, clientY: 100 })
    fireEvent.drop(list, { dataTransfer, clientX: 560, clientY: 100 })
    fireEvent.dragEnd(items[0], { dataTransfer })

    expect(cardNames()).toEqual([B, A])
    await screen.findByText(`${A} 2번째로 이동 · 순서 저장함`)
    expect(sent).toEqual([[13, 12]])
    expect(dataTransfer.setData).toHaveBeenCalledWith('text/plain', '')
  })

  it('카드 안 링크를 끄는 것은 순서 옮기기가 아니다', async () => {
    const sent = watchOrder()
    renderList()
    await handle(A)
    const link = screen.getByRole('link', { name: A })
    const list = link.closest('ul') as HTMLElement
    const dataTransfer = { setData: vi.fn(), effectAllowed: '', dropEffect: '' }

    fireEvent.dragStart(link, { dataTransfer })
    fireEvent.drop(list, { dataTransfer, clientX: 9999, clientY: 9999 })

    expect(cardNames()).toEqual([A, B])
    expect(sent).toEqual([])
  })

  it('교사에게는 손잡이가 없다(반이 여러 개여도)', async () => {
    const all = (await (await fetch('/api/v1/teacher/classes')).json()) as { items: unknown[] }
    expect(all.items).toHaveLength(2)
    resetAuthMock()
    setMockSession('teacher')
    server.use(http.get('*/api/v1/teacher/classes', () => HttpResponse.json(all)))
    renderList()

    expect(await screen.findByText('반 2개')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /순서 옮기기/ })).not.toBeInTheDocument()
    expect(screen.queryByText('손잡이를 끌거나 방향키로 순서를 바꿉니다')).not.toBeInTheDocument()
  })

  it('반이 하나면 관리자에게도 손잡이가 없다', async () => {
    const all = (await (await fetch('/api/v1/teacher/classes')).json()) as { items: unknown[] }
    server.use(
      http.get('*/api/v1/teacher/classes', () =>
        HttpResponse.json({ items: all.items.slice(0, 1) }),
      ),
    )
    renderList()

    expect(await screen.findByText('반 1개')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /순서 옮기기/ })).not.toBeInTheDocument()
  })

  it('교사가 순서 저장을 부르면 403(목)', async () => {
    resetAuthMock()
    setMockSession('teacher')
    const response = await fetch('/api/v1/admin/classes/order', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ classIds: [12] }),
    })
    expect(response.status).toBe(403)
  })
})
