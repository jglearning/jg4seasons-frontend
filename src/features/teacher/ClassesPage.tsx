import { useQuery } from '@tanstack/react-query'
import { GripVertical, TriangleAlert } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react'
import { Link } from 'react-router'
import { meQuery } from '../../api/session'
import { dropIndex } from './classOrder'
import { useClassOrder } from './useClassOrder'
import { levelProps } from '../../shared/level'
import { Card } from '../../shared/ui/Card'
import { LevelChip } from '../../shared/ui/LevelChip'
import { ClassJoinActions } from './ClassJoin'
import { shortDate } from '../../shared/dates'
import { koreaTime } from './format'
import { classPersonalCodes, teacherClassesQuery, type TeacherClass } from './teacherApi'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { ButtonLink } from '../../shared/ui/Button'
import { CodeCardsAction } from '../../shared/ui/CodeCardsDialog'
import styles from './Teacher.module.css'

// 반 카드 보기 404 — 목록을 받은 뒤 반이 끝났거나 담당에서 빠졌다(서버는 둘 다 404, 새 code 없음)
const CARDS_NOT_FOUND = '카드를 볼 수 없음. 끝난 반이거나 담당 반이 아님'
const NO_CLASSES: readonly TeacherClass[] = []

// T-02 반 목록(03 §4.1). 반마다 카드 하나 — 지금 회차의 완료·진행·미시작, 밀린 학생, 로그인 실패 경고, 다음 수업.
// 숫자는 모두 서버 값. 반 이름을 누르면 T-03 매트릭스. 맨 아래 입장 수단: 반 QR·링크, 학생 카드 보기·인쇄(BE #158)
//
// 반 순서(#283, BE #180): 관리자는 카드의 손잡이를 끌거나 손잡이에서 방향키로 옮긴다. 놓는 즉시 저장(useClassOrder).
// 끌기는 브라우저 기본 끌어 놓기 — 손잡이를 누른 동안만 카드(li)가 draggable이라 카드 안 링크·버튼은 그대로 동작한다
export function ClassesPage() {
  const classes = useQuery(teacherClassesQuery)
  const me = useQuery(meQuery)
  const order = useClassOrder(classes.data?.items ?? NO_CLASSES)
  const { items } = order
  // 순서는 학원 전체가 같이 쓰는 값이라 관리자만(교사는 서버가 403)
  const canOrder = me.data?.role === 'admin' && items.length > 1
  const hintId = useId()

  const listRef = useRef<HTMLUListElement>(null)
  /** 손잡이를 누르고 있는 반 — 이 동안만 그 카드를 끌 수 있다 */
  const [armed, setArmed] = useState<number | null>(null)
  const [dragging, setDragging] = useState<number | null>(null)
  /** 끄는 중 놓일 자리(끼워 넣을 번호) */
  const [insertAt, setInsertAt] = useState<number | null>(null)
  /** 방향키로 옮긴 반 — 카드 자리가 바뀐 뒤에도 그 손잡이에 포커스를 둔다 */
  const refocus = useRef<number | null>(null)
  useEffect(() => {
    if (refocus.current === null) return
    listRef.current?.querySelector<HTMLElement>(`[data-handle="${refocus.current}"]`)?.focus()
    refocus.current = null
  })

  const from = dragging === null ? -1 : items.findIndex((c) => c.id === dragging)
  // 제자리(자기 앞·뒤)에는 표시하지 않는다
  const mark = insertAt === null || insertAt === from || insertAt === from + 1 ? null : insertAt

  const pointAt = (event: DragEvent) =>
    dropIndex(
      Array.from(listRef.current?.children ?? [], (el) => el.getBoundingClientRect()),
      event.clientX,
      event.clientY,
    )
  const endDrag = () => {
    setArmed(null)
    setDragging(null)
    setInsertAt(null)
  }

  function onHandleKey(event: KeyboardEvent, index: number, id: number) {
    const step =
      event.key === 'ArrowLeft' || event.key === 'ArrowUp'
        ? -1
        : event.key === 'ArrowRight' || event.key === 'ArrowDown'
          ? 1
          : 0
    if (step === 0) return
    event.preventDefault()
    if (order.move(index, step < 0 ? index - 1 : index + 2)) refocus.current = id
  }

  return (
    <>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>반 목록</h1>
          {classes.data && <p className={styles.sub}>반 {items.length}개</p>}
          {canOrder && (
            <p className={styles.sub} id={hintId}>
              손잡이를 끌거나 방향키로 순서를 바꿉니다
            </p>
          )}
        </div>
        {canOrder && (
          <div className={styles.orderNotice}>
            <p role="status">{order.notice?.kind === 'status' ? order.notice.text : ''}</p>
            {order.notice?.kind === 'error' && (
              <p role="alert" className={styles.orderError}>
                <TriangleAlert size={18} strokeWidth={2} aria-hidden />
                {order.notice.text}
              </p>
            )}
          </div>
        )}
      </div>
      {classes.data ? (
        items.length === 0 ? (
          <p className={styles.notice}>담당 반이 없습니다</p>
        ) : (
          <ul
            ref={listRef}
            className={styles.cards}
            onDragOver={(event) => {
              if (dragging === null) return
              event.preventDefault()
              event.dataTransfer.dropEffect = 'move'
              setInsertAt(pointAt(event))
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                setInsertAt(null)
            }}
            onDrop={(event) => {
              if (dragging === null) return
              event.preventDefault()
              order.move(from, pointAt(event))
              endDrag()
            }}
          >
            {items.map((c, index) => (
              <li
                key={c.id}
                className={[
                  styles.orderItem,
                  dragging === c.id && styles.dragging,
                  mark === index && styles.dropBefore,
                  mark === items.length && index === items.length - 1 && styles.dropAfter,
                ]
                  .filter(Boolean)
                  .join(' ')}
                draggable={armed === c.id}
                onDragStart={(event) => {
                  // 카드 안 링크를 끄는 것은 순서 옮기기가 아니다
                  if (event.target !== event.currentTarget) return
                  event.dataTransfer.effectAllowed = 'move'
                  // Firefox는 데이터가 있어야 끌기를 시작한다. 반 이름·id는 싣지 않는다
                  event.dataTransfer.setData('text/plain', '')
                  setDragging(c.id)
                }}
                onDragEnd={endDrag}
              >
                <ClassCard
                  klass={c}
                  handle={
                    canOrder && (
                      <button
                        type="button"
                        className={styles.orderHandle}
                        data-handle={c.id}
                        aria-label={`${c.name} 순서 옮기기`}
                        aria-describedby={hintId}
                        onPointerDown={() => {
                          setArmed(c.id)
                          window.addEventListener('pointerup', () => setArmed(null), { once: true })
                        }}
                        onKeyDown={(event) => onHandleKey(event, index, c.id)}
                      >
                        <GripVertical size={18} strokeWidth={2} aria-hidden />
                      </button>
                    )
                  }
                />
              </li>
            ))}
          </ul>
        )
      ) : (
        <StaffLoadState query={classes} />
      )}
    </>
  )
}

function ClassCard({ klass, handle }: { klass: TeacherClass; handle?: ReactNode }) {
  const { current } = klass
  return (
    <Card size="teacher" className={styles.card} {...levelProps(klass.level.colorHex)}>
      <div className={styles.cardHead}>
        <span className={styles.cardHeadLead}>
          {handle}
          <LevelChip>
            {klass.level.nameKo} · {klass.book.season}
          </LevelChip>
        </span>
        <span className={styles.count}>학생 {klass.studentCount}명</span>
      </div>
      <h2 className={styles.cardTitle}>
        <Link to={`/teacher/classes/${klass.id}`}>{klass.name}</Link>
      </h2>

      {current === null ? (
        <p className={styles.line}>수업 전</p>
      ) : (
        <>
          <p className={styles.line}>
            현재 {current.lesson.title} · {shortDate(current.scheduledDate)}
          </p>
          <p className={styles.counts}>
            완료 {current.completed} · 진행 중 {current.inProgress} · 미시작 {current.notStarted}
          </p>
        </>
      )}

      {klass.overdueStudents > 0 ? (
        <p className={styles.danger}>
          <TriangleAlert size={18} strokeWidth={2} aria-hidden />
          밀린 학생 {klass.overdueStudents}명
        </p>
      ) : (
        <p className={styles.muted}>밀린 학생 없음</p>
      )}

      {klass.loginAlert !== null && (
        <p className={styles.warning}>
          <TriangleAlert size={18} strokeWidth={2} aria-hidden />
          개인 코드 입력 실패 {klass.loginAlert.failures}회 · {koreaTime(klass.loginAlert.since)}
          부터
        </p>
      )}

      <p className={styles.next}>
        {klass.next === null
          ? '다음 수업 없음'
          : `다음 수업 ${shortDate(klass.next.scheduledDate)}`}
        {' · '}
        <Link to={`/teacher/classes/${klass.id}/sessions`} aria-label={`${klass.name} 진도표`}>
          진도표
        </Link>
      </p>

      <ClassJoinActions classId={klass.id} className={klass.name} accessCode={klass.accessCode}>
        <CodeCardsAction
          classId={klass.id}
          klass={{
            name: klass.name,
            accessCode: klass.accessCode,
            level: klass.level,
            season: klass.book.season,
          }}
          load={() => classPersonalCodes(klass.id)}
          notFound={CARDS_NOT_FOUND}
          // 한 명 재발급은 T-04 학생 상세에서(화면을 떠나므로 번호도 사라진다)
          missingAction={(s) => (
            <ButtonLink
              variant="secondary"
              size="teacher"
              to={`/teacher/classes/${klass.id}/students/${s.id}`}
              aria-label={`${s.name} 재발급하러 가기`}
            >
              재발급하러 가기
            </ButtonLink>
          )}
        />
      </ClassJoinActions>
    </Card>
  )
}
