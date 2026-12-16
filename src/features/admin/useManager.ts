import { useQuery } from '@tanstack/react-query'
import { meQuery } from '../../api/session'

/**
 * 반·학생 관리 화면을 보는 사람(BE #165 ADR 0056). 교사는 담당 반 범위만 서버가 허락한다 —
 * 화면은 관리자 전용 버튼(명단 가져오기·되살리기)과 서버가 404를 낼 버튼만 숨기고, 범위 판단은 서버 응답 그대로.
 * 세션을 아직 모르면 관리자가 아닌 것으로 본다(관리자 전용 버튼이 잠깐 보였다 사라지지 않게)
 */
export function useManager(): {
  isAdmin: boolean
  self: { id: number; name: string } | undefined
} {
  const me = useQuery(meQuery)
  return {
    isAdmin: me.data?.role === 'admin',
    self: me.data ? { id: me.data.id, name: me.data.name } : undefined,
  }
}
