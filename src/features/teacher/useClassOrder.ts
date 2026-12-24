import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState } from 'react'
import { ApiError } from '../../api/errors'
import { inOrder, moveTo } from './classOrder'
import { saveClassOrder, teacherClassesQuery, type TeacherClass } from './teacherApi'

// T-02 반 순서(#283, BE #180). 옮기면 화면을 먼저 바꾸고 바로 저장한다 — 저장 버튼 없음.
// 저장 중에 또 옮기면 앞 요청이 끝난 뒤 마지막 순서만 한 번 더 보낸다(요청이 겹쳐 순서가 뒤바뀌지 않게)

const SAVED = '순서 저장함'
const SAVE_FAILED = '순서를 저장하지 못했습니다. 다시 시도해 주세요'
const LIST_CHANGED = '반 목록이 바뀌었습니다. 다시 불러옵니다'

type Notice = { kind: 'status' | 'error'; text: string }

export function useClassOrder(serverItems: readonly TeacherClass[]) {
  const queryClient = useQueryClient()
  /** 저장이 끝나기 전 화면 순서(id). null이면 서버 순서 그대로 */
  const [pending, setPending] = useState<readonly number[] | null>(null)
  const [notice, setNotice] = useState<Notice | null>(null)
  const saving = useRef(false)
  const queued = useRef<readonly number[] | null>(null)
  /** 마지막으로 옮긴 것("겨울 그린 B반 1번째로 이동") — 저장 알림에 이어 붙인다 */
  const lastMoved = useRef('')

  const items = pending === null ? serverItems : inOrder(serverItems, pending)

  async function persist(first: readonly number[]) {
    if (saving.current) {
      queued.current = first
      return
    }
    saving.current = true
    let order = first
    try {
      for (;;) {
        await saveClassOrder(order)
        if (queued.current === null) break
        order = queued.current
        queued.current = null
      }
    } catch (error) {
      queued.current = null
      saving.current = false
      setPending(null)
      const changed = error instanceof ApiError && error.status === 404
      setNotice({ kind: 'error', text: changed ? LIST_CHANGED : SAVE_FAILED })
      // 서버 순서로 되돌린다(404는 반이 끝났거나 지워진 것 — 새 목록으로)
      await queryClient.invalidateQueries({ queryKey: teacherClassesQuery.queryKey })
      return
    }
    saving.current = false
    const saved = order
    queryClient.setQueryData(teacherClassesQuery.queryKey, (old) =>
      old === undefined ? old : { ...old, items: inOrder(old.items, saved) },
    )
    setPending(null)
    setNotice({ kind: 'status', text: `${lastMoved.current} · ${SAVED}` })
    // 반 관리 표·반 고르기·학원 현황도 같은 순서를 따라간다
    await queryClient.invalidateQueries({ queryKey: ['admin'] })
  }

  /** from 자리의 반을 끼워 넣을 번호(옮기기 전 기준)로. 자리가 그대로면 아무 일도 없다(false) */
  function move(from: number, insertAt: number): boolean {
    const next = moveTo(items, from, insertAt)
    if (next === items) return false
    const order = next.map((c) => c.id)
    const moved = `${items[from].name} ${order.indexOf(items[from].id) + 1}번째로 이동`
    lastMoved.current = moved
    setPending(order)
    setNotice({ kind: 'status', text: moved })
    void persist(order)
    return true
  }

  return { items, notice, move }
}
