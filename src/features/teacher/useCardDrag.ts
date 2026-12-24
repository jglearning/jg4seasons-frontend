import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'
import { dropIndex, edgeScroll, isStacked, type Box } from './classOrder'

// T-02 반 카드 끌기(#302). 브라우저 기본 끌어 놓기는 터치에서 동작하지 않고 끄는 중 화면도 따라가지 않아
// 포인터 이벤트로 직접 처리한다 — 마우스·펜은 손잡이를 잡고 조금 움직이면, 터치는 카드를 길게 누르면 시작.
// 끄는 동안 카드는 포인터를 따라가고(transform), 화면 위·아래 가장자리에서는 그쪽으로 스크롤한다

/** 터치: 이만큼 누르고 있으면 카드가 집힌다 */
export const LONG_PRESS_MS = 400
/** 손잡이: 이만큼 움직이면 끌기 시작(그 전에 떼면 그냥 누른 것) */
const MOVE_SLOP = 4
/** 터치: 집히기 전에 이만큼 움직이면 화면을 넘기려는 것 */
const HOLD_SLOP = 10

/** 끄는 중인 카드: 자리 번호, 포인터를 따라간 거리, 놓일 자리(끼워 넣을 번호) */
export type CardDrag = {
  index: number
  dx: number
  dy: number
  insertAt: number
  /** 카드가 세로로 쌓인 배치(한 줄에 하나) — 놓일 자리 줄을 가로로 긋는다 */
  stacked: boolean
}

type Options = {
  enabled: boolean
  /** 카드(li)들을 자식으로 가진 목록 */
  listRef: RefObject<HTMLElement | null>
  /** 놓았다 — from 자리의 카드를 끼워 넣을 번호(옮기기 전 기준)로 */
  onDrop: (from: number, insertAt: number) => void
}

export function useCardDrag({ enabled, listRef, onDrop }: Options) {
  const [drag, setDrag] = useState<CardDrag | null>(null)
  /** 지금 누르고 있는 한 번(끝내기 함수와 끄는 중인지) */
  const session = useRef<{ active: boolean; finish: () => void } | null>(null)
  const dropRef = useRef(onDrop)
  useEffect(() => {
    dropRef.current = onDrop
  })

  useEffect(() => {
    if (!enabled) return
    // 집은 뒤에는 화면이 따라 넘어가지 않게. iOS는 터치가 시작된 뒤에 붙인 리스너로는 막지 못해 미리 붙여 둔다
    const lockScroll = (event: TouchEvent) => {
      if (session.current?.active && event.cancelable) event.preventDefault()
    }
    window.addEventListener('touchmove', lockScroll, { passive: false })
    return () => {
      window.removeEventListener('touchmove', lockScroll)
      session.current?.finish()
    }
  }, [enabled])

  function press(index: number, event: PointerEvent, mode: 'move' | 'hold') {
    if (!enabled || session.current !== null || event.button !== 0 || !event.isPrimary) return
    const pointerId = event.pointerId
    const start = { x: event.clientX, y: event.clientY }
    let at = { ...start }
    /** 카드 자리(문서 좌표) — 끄는 동안 배치는 바뀌지 않는다 */
    let boxes: Box[] = []
    let origin = { x: 0, y: 0 }
    let insertAt = index
    let timer: number | undefined
    let frame: number | undefined
    const listeners = new AbortController()
    const on = { signal: listeners.signal }
    const state = { active: false, finish }
    session.current = state

    function finish() {
      window.clearTimeout(timer)
      if (frame !== undefined) cancelAnimationFrame(frame)
      listeners.abort()
      session.current = null
      setDrag(null)
    }

    function update() {
      const x = at.x + window.scrollX
      const y = at.y + window.scrollY
      insertAt = dropIndex(boxes, x, y)
      setDrag({
        index,
        dx: x - origin.x,
        dy: y - origin.y,
        insertAt,
        stacked: isStacked(boxes),
      })
    }

    function follow() {
      frame = requestAnimationFrame(() => {
        const speed = edgeScroll(at.y, window.innerHeight)
        if (speed !== 0) {
          const before = window.scrollY
          window.scrollBy(0, speed)
          if (window.scrollY !== before) update()
        }
        follow()
      })
    }

    function begin() {
      const list = listRef.current
      if (list === null) return finish()
      state.active = true
      boxes = Array.from(list.children, (el) => {
        const rect = el.getBoundingClientRect()
        return {
          left: rect.left + window.scrollX,
          right: rect.right + window.scrollX,
          top: rect.top + window.scrollY,
          bottom: rect.bottom + window.scrollY,
        }
      })
      // 누른 자리 기준 — 끌기 시작 전의 작은 움직임만큼 카드가 뒤처지지 않게
      origin = { x: start.x + window.scrollX, y: start.y + window.scrollY }
      document.getSelection()?.removeAllRanges()
      update()
      follow()
    }

    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerId !== pointerId) return
        at = { x: e.clientX, y: e.clientY }
        if (state.active) return update()
        const far = Math.hypot(at.x - start.x, at.y - start.y)
        if (mode === 'move') {
          if (far >= MOVE_SLOP) begin()
        } else if (far > HOLD_SLOP) finish()
      },
      on,
    )
    window.addEventListener(
      'pointerup',
      (e) => {
        if (e.pointerId !== pointerId) return
        const dropped = state.active
        const target = insertAt
        finish()
        if (!dropped) return
        // 끌기 끝의 클릭이 카드 안 링크·버튼을 누르지 않게
        const swallow = new AbortController()
        window.addEventListener(
          'click',
          (click) => {
            click.preventDefault()
            click.stopPropagation()
          },
          { capture: true, once: true, signal: swallow.signal },
        )
        window.setTimeout(() => swallow.abort(), 50)
        dropRef.current(index, target)
      },
      on,
    )
    // 터치가 끊김(브라우저가 스크롤을 시작함 등)·Esc·다른 창으로 감 = 취소
    window.addEventListener('pointercancel', (e) => e.pointerId === pointerId && finish(), on)
    window.addEventListener('keydown', (e) => e.key === 'Escape' && finish(), on)
    window.addEventListener('blur', finish, on)
    // 누르고 있는 동안 글자 선택·길게 누르기 메뉴가 끼어들지 않게
    window.addEventListener('selectstart', (e) => e.preventDefault(), on)
    if (event.pointerType === 'touch')
      window.addEventListener('contextmenu', (e) => e.preventDefault(), on)

    if (mode === 'hold') timer = window.setTimeout(begin, LONG_PRESS_MS)
  }

  return {
    drag,
    /** 손잡이: 잡고 조금 움직이면 끌기(마우스·펜·터치 모두) */
    onHandlePointerDown: (index: number, event: PointerEvent) => press(index, event, 'move'),
    /** 카드: 터치로 길게 누르면 끌기. 링크·버튼 위는 그 조작이 먼저다 */
    onCardPointerDown: (index: number, event: PointerEvent) => {
      if (event.pointerType !== 'touch') return
      if ((event.target as Element).closest('a, button, input, select, textarea')) return
      press(index, event, 'hold')
    },
  }
}
