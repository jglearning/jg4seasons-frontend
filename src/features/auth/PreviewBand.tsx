import { useQueryClient } from '@tanstack/react-query'
import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { logout } from '../../api/session'
import { setPreviewSession } from '../../shared/previewSession'
import styles from './PreviewBand.module.css'

// 교사가 미리보기 학생으로 들어와 있을 때(/me preview true, TCH-10) 학생 화면 맨 위 띠.
// 누르면 로그아웃 → 교사 로그인. 학생 쿠키로 교사 권한을 되찾는 경로는 없다(백엔드 ADR 0048) — 교사 로그인을 다시 한다
export function PreviewBand() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [state, setState] = useState<'idle' | 'pending' | 'failed'>('idle')

  async function backToTeacher() {
    if (state === 'pending') return
    setState('pending')
    try {
      await logout()
    } catch {
      // 쿠키는 httpOnly라 서버가 지워야 한다 — 실패하면 그대로 두고 다시 누르게
      setState('failed')
      return
    }
    setPreviewSession(false)
    await navigate('/teacher/login', { replace: true })
    queryClient.clear()
  }

  return (
    <div className={styles.band}>
      <button
        type="button"
        className={styles.button}
        onClick={() => void backToTeacher()}
        aria-disabled={state === 'pending'}
      >
        <span>미리보기 중 · 교사 화면으로</span>
        <ChevronRight size={20} strokeWidth={2} aria-hidden />
      </button>
      {state === 'failed' && (
        <p className={styles.error} role="alert">
          교사 화면으로 가지 못했어요. 다시 눌러 주세요
        </p>
      )}
    </div>
  )
}
