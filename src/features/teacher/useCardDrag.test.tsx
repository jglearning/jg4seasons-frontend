import { act, fireEvent, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { resetAdminMock } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { resetTeacherMock } from '../../mocks/teacherData'
import { renderRoutes } from '../../test/render'

// T-02 반 카드 끌기(#302·#304) — 포인터 이벤트. 마우스·터치 모두 손잡이를 잡고 끈다.
// 목의 진행 중인 반은 겨울 그린 A반(12)·B반(13). 카드는 한 줄에 두 장(가로 300, 틈 16, 높이 200)으로 흉내 낸다

const A = '겨울 그린 A반'
const B = '겨울 그린 B반'
/** B반 카드의 오른쪽 절반 위 = 맨 뒤 */
const END = { clientX: 560, clientY: 100 }
/** 길게 누르기로 볼 만큼(#302의 0.4초보다 길게) */
const LONG_PRESS = 500

let sent: number[][]

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  resetTeacherMock()
  setMockSession('admin')
  sent = []
  server.use(
    http.put('*/api/v1/admin/classes/order', async ({ request }) => {
      sent.push(((await request.json()) as { classIds: number[] }).classIds)
      return new HttpResponse(null, { status: 204 })
    }),
  )
})

const cardNames = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)
const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))

/** 반 목록을 띄우고 카드 자리를 흉내 낸다 */
async function renderList() {
  renderRoutes(routes, { initialEntries: ['/teacher'] })
  const handleA = await screen.findByRole('button', { name: `${A} 순서 옮기기` })
  const cards = screen.getAllByRole('listitem').filter((li) => li.querySelector('h2'))
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const col = cards.indexOf(this as HTMLElement)
    return { left: col * 316, right: col * 316 + 300, top: 0, bottom: 200 } as DOMRect
  })
  return { handleA, cards }
}

const mouse = { pointerId: 1, pointerType: 'mouse', isPrimary: true, button: 0 }
const finger = { pointerId: 2, pointerType: 'touch', isPrimary: true, button: 0 }

describe.each([
  ['마우스', mouse],
  ['터치', finger],
])('T-02 반 카드 끌기: %s', (_name, pointer) => {
  it('손잡이를 잡고 끌어 놓으면 놓은 자리로 옮기고 저장', async () => {
    const { handleA, cards } = await renderList()

    fireEvent.pointerDown(handleA, { ...pointer, clientX: 20, clientY: 20 })
    // 조금(4px 미만) 움직인 것은 아직 끌기가 아니다
    fireEvent.pointerMove(window, { ...pointer, clientX: 22, clientY: 20 })
    expect(cards[0].style.transform).toBe('')
    fireEvent.pointerMove(window, { ...pointer, clientX: 120, clientY: 60 })
    // 카드가 포인터를 따라간다
    expect(cards[0].style.transform).toBe('translate(100px, 40px)')
    fireEvent.pointerMove(window, { ...pointer, ...END })
    fireEvent.pointerUp(window, { ...pointer, ...END })

    expect(cardNames()).toEqual([B, A])
    await screen.findByText(`${A} 2번째로 이동 · 순서 저장함`)
    expect(sent).toEqual([[13, 12]])
    expect(cards[0].style.transform).toBe('')
  })

  it('손잡이를 꾹 누르고 있다가 끌어도 같다(기다리는 시간 없음)', async () => {
    const { handleA } = await renderList()
    fireEvent.pointerDown(handleA, { ...pointer, clientX: 20, clientY: 20 })
    await wait(LONG_PRESS)
    fireEvent.pointerMove(window, { ...pointer, ...END })
    fireEvent.pointerUp(window, { ...pointer, ...END })

    expect(cardNames()).toEqual([B, A])
    await screen.findByText(`${A} 2번째로 이동 · 순서 저장함`)
    expect(sent).toEqual([[13, 12]])
  })

  it('손잡이를 눌렀다 그냥 떼면 아무 일도 없다', async () => {
    const { handleA } = await renderList()
    fireEvent.pointerDown(handleA, { ...pointer, clientX: 20, clientY: 20 })
    fireEvent.pointerUp(window, { ...pointer, clientX: 20, clientY: 20 })
    await wait(50)

    expect(cardNames()).toEqual([A, B])
    expect(sent).toEqual([])
  })

  it('카드 본문을 누르거나 길게 눌러 끄는 것은 순서 옮기기가 아니다(손잡이만)', async () => {
    const { cards } = await renderList()
    fireEvent.pointerDown(cards[0], { ...pointer, clientX: 100, clientY: 100 })
    await wait(LONG_PRESS)
    expect(cards[0].style.transform).toBe('')
    fireEvent.pointerMove(window, { ...pointer, ...END })
    expect(cards[0].style.transform).toBe('')
    fireEvent.pointerUp(window, { ...pointer, ...END })
    await wait(50)

    expect(cardNames()).toEqual([A, B])
    expect(sent).toEqual([])
  })

  it('Esc로 취소하면 원래 자리, 요청 없음', async () => {
    const { handleA, cards } = await renderList()
    fireEvent.pointerDown(handleA, { ...pointer, clientX: 20, clientY: 20 })
    fireEvent.pointerMove(window, { ...pointer, ...END })
    expect(cards[0].style.transform).not.toBe('')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(cards[0].style.transform).toBe('')
    fireEvent.pointerUp(window, { ...pointer, ...END })
    await wait(50)

    expect(cardNames()).toEqual([A, B])
    expect(sent).toEqual([])
  })

  it('포인터가 끊기면(pointercancel) 취소', async () => {
    const { handleA, cards } = await renderList()
    fireEvent.pointerDown(handleA, { ...pointer, clientX: 20, clientY: 20 })
    fireEvent.pointerMove(window, { ...pointer, ...END })
    fireEvent.pointerCancel(window, { ...pointer, ...END })
    expect(cards[0].style.transform).toBe('')
    await wait(50)

    expect(cardNames()).toEqual([A, B])
    expect(sent).toEqual([])
  })

  it('끌기 끝의 클릭은 카드 안 링크를 누르지 않는다', async () => {
    const { handleA } = await renderList()
    const link = screen.getByRole('link', { name: B })
    const clicked = vi.fn((event: Event) => event.preventDefault())
    link.addEventListener('click', clicked)

    fireEvent.pointerDown(handleA, { ...pointer, clientX: 20, clientY: 20 })
    fireEvent.pointerMove(window, { ...pointer, ...END })
    fireEvent.pointerUp(window, { ...pointer, ...END })
    fireEvent.click(link)
    expect(clicked).not.toHaveBeenCalled()

    // 그 뒤의 클릭은 평소대로
    await wait(80)
    fireEvent.click(screen.getByRole('link', { name: B }))
    expect(clicked).toHaveBeenCalledTimes(1)
    await screen.findByText(`${A} 2번째로 이동 · 순서 저장함`)
  })
})

describe('T-02 반 카드 끌기: 화면 고정', () => {
  it('끄는 동안에만 touchmove를 막는다(누르기만 한 동안·평소에는 막지 않음)', async () => {
    const { handleA } = await renderList()
    const move = () => {
      const event = new Event('touchmove', { bubbles: true, cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented
    }
    expect(move()).toBe(false)
    fireEvent.pointerDown(handleA, { ...finger, clientX: 20, clientY: 20 })
    expect(move()).toBe(false)
    fireEvent.pointerMove(window, { ...finger, ...END })
    expect(move()).toBe(true)
    fireEvent.pointerCancel(window, finger)
    expect(move()).toBe(false)
  })
})
