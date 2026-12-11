import { ApiError } from '../../../api/errors'
import {
  loadStateOf,
  RETRY_STATUS,
  useServerErrorLog,
  WAIT_ICON,
  type LoadQuery,
} from '../../../shared/loadState'
import { Button, ButtonLink } from '../../../shared/ui/Button'
import { StatusPanel } from '../../../shared/ui/StatusPanel'
import styles from './WordTest.module.css'
import { COPY } from './wordTestCopy'

/**
 * 단어시험 화면이 서버 값을 못 받았을 때(최근 제출·제출 조회·정답 조회) — S-05·S-06과 같은 상태 안내(shared/loadState).
 * 끊김·서버 오류는 "다시 시도", 그 밖(404·423 등)은 서버 문구 + 홈으로
 */
export function LoadView({ query }: { query: LoadQuery }) {
  const state = loadStateOf(query)
  useServerErrorLog(state, query.error)
  if (state === 'loading' || state === 'none') return null
  if (state === 'offline' || state === 'server') {
    return (
      <>
        <div className={styles.center}>
          <StatusPanel tone="bad" role="alert" {...RETRY_STATUS[state]} />
        </div>
        <div className={styles.actions}>
          <Button block onClick={() => void query.refetch()}>
            다시 시도
          </Button>
        </div>
      </>
    )
  }
  const problem = query.error instanceof ApiError ? query.error : undefined
  return (
    <>
      <div className={styles.center}>
        <StatusPanel
          icon={WAIT_ICON[state]}
          tone="muted"
          role="status"
          title={problem?.title ?? ''}
          detail={problem?.detail}
        />
      </div>
      <div className={styles.actions}>
        <ButtonLink to="/" variant="secondary" block>
          {COPY.home}
        </ButtonLink>
      </div>
    </>
  )
}
