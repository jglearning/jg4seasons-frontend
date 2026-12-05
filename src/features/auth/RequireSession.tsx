import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { Link, Navigate, Outlet, useLocation } from 'react-router'
import { setPreviewSession } from '../../shared/previewSession'
import { PreviewBand } from './PreviewBand'
import { ApiError, isPermanentError } from '../../api/errors'
import { Button } from '../../shared/ui/Button'
import { meQuery } from '../../api/session'
import { entryPathFor } from './entry'
import { errorMessage, NETWORK_MESSAGE } from '../../shared/errorMessage'
import { areaFor, homePathFor, type Area } from '../../shared/roleHome'
import styles from './RequireSession.module.css'

// 로그인한 사람만 들어오는 경로를 감싼다(GET /me, AUTH-03).
// 세션이 없으면 /me 401 → refresh 1회. refresh가 401·403이면 API 클라이언트가 입장 화면으로 보낸다
// (규칙은 src/api/authFetch.ts 머리 주석). 5xx·네트워크 오류는 아래 "다시 시도"를 보인다.
// 역할이 맞지 않는 영역이면 그 역할의 첫 화면으로 보낸다(운영자가 학원 화면에 오거나 교사가 운영자 화면에 와도)
export function RequireSession({ area }: { area: Area }) {
  const me = useQuery(meQuery)
  const { pathname } = useLocation()
  const preview = me.data?.preview

  // 미리보기 표시(세션이 끝났을 때 교사 로그인으로 보내는 데 쓴다)를 서버 값에 맞춘다 —
  // 교사·학생이 다시 로그인하면 false로 지워지고, 표시를 잃었어도 미리보기 세션이면 다시 켠다
  useEffect(() => {
    if (preview !== undefined) setPreviewSession(preview)
  }, [preview])

  // 이미 받은 세션이 있으면 백그라운드 재조회가 실패해도(배포 중 5xx 등) 보던 화면을 그대로 둔다
  if (me.data !== undefined) {
    if (areaFor(me.data.role) !== area) return <Navigate to={homePathFor(me.data.role)} replace />
    // 교사가 들어온 미리보기 학생이면 학생 화면 맨 위에 띠(TCH-10)
    if (area === 'student' && me.data.preview) {
      return (
        <>
          <PreviewBand />
          <Outlet />
        </>
      )
    }
    return <Outlet />
  }
  if (!me.isError) {
    // 오프라인이면 TanStack Query가 요청을 멈춘 채(paused) 오류를 내지 않는다 → 빈 화면 대신 연결 문구.
    // 연결되면 저절로 다시 받는다
    if (me.fetchStatus !== 'paused') return null
    return (
      <main className={styles.page}>
        <p className={styles.message} role="alert">
          {NETWORK_MESSAGE}
        </p>
      </main>
    )
  }

  // 401은 이미 입장 화면으로 가는 중이다
  if (me.error instanceof ApiError && me.error.status === 401) return null
  // 다시 해도 같은 4xx(예: Problem Details 403)는 입장 화면으로 가는 길을 준다.
  // 시간 초과·408·429·앞단의 4xx는 "다시 시도"(isPermanentError, #159)
  const clientError = isPermanentError(me.error)

  return (
    <main className={styles.page}>
      <p className={styles.message} role="alert">
        {errorMessage(me.error)}
      </p>
      {clientError ? (
        <Link to={entryPathFor(pathname)} className={styles.link}>
          다시 들어가기
        </Link>
      ) : (
        <Button
          variant="secondary"
          size={area === 'student' ? 'student' : 'teacher'}
          onClick={() => void me.refetch()}
          disabled={me.isFetching}
        >
          다시 시도
        </Button>
      )}
    </main>
  )
}
