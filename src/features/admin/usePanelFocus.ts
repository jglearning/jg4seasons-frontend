import { useEffect, useRef } from 'react'

/**
 * 학생 한 명의 확인 칸(반 이동·퇴원·되살리기·반 넣기) 포커스. 칸은 표 위에 열린다.
 * - 열리면 칸으로: 누른 행 버튼에 남으면 아래쪽 행에서는 화면 밖에서 열려 반응이 없어 보였다(#259)
 * - 취소하면 칸을 연 버튼으로(returnFocus): 칸이 사라지며 포커스가 페이지 맨 앞으로 튀지 않게(#264)
 * 처리가 끝났을 때는 부르지 않는다 — 부르는 화면이 완료 알림으로 옮긴다
 */
export function usePanelFocus() {
  const panelRef = useRef<HTMLElement>(null)
  const openerRef = useRef<Element | null>(null)
  useEffect(() => {
    // ??= 는 StrictMode가 effect를 두 번 실행할 때 칸 자신을 기억하지 않으려고
    openerRef.current ??= document.activeElement
    panelRef.current?.focus()
  }, [])

  function returnFocus() {
    if (openerRef.current instanceof HTMLElement) openerRef.current.focus()
  }

  return { panelRef, returnFocus }
}
