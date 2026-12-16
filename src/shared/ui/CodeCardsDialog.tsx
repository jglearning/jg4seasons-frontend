import { ArrowLeft, TriangleAlert, X } from 'lucide-react'
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'
import { useLocation, useNavigate } from 'react-router'
import { ApiError } from '../../api/errors'
import type { components } from '../../api/generated/schema'
import { errorMessage, type Copy } from '../errorMessage'
import { useSubmit } from '../useSubmit'
import { Button } from './Button'
import {
  CodeTable,
  PrintSheets,
  StudentCardOnScreen,
  type CardClass,
  type PersonalCodeItem,
} from './CodeCards'
import { useCardPrint } from './useCardPrint'
import styles from './CodeCardsDialog.module.css'

// 반 학생 카드 다시 보기·인쇄(A-02·T-02, BE #158 ADR 0054). 재발급하지 않고 지금 번호를 다시 받아 카드를 뽑는다.
// 평문 번호가 오가므로
// - 응답은 이 컴포넌트의 지역 state에만(useQuery·useMutation·storage 없음). 요청은 "번호 보기"를 눌렀을 때 한 번 —
//   조회마다 서버 감사 기록이 1건씩 남는다. 진행 중 두 번째 클릭은 useSubmit이 무시하고, 자동 재요청은 없다
// - 번호는 버튼으로 여는 창 안에서만. 열기 전에 "화면에 보임" 확인 한 줄(교실 TV·프로젝터)
// - 창은 방문 기록 하나로 연다(#215와 같음) — 뒤로가기가 창만 닫는다. 닫기·뒤로가기·화면 이동·pagehide 때 번호를 지운다
//   (pagehide: 다른 사이트에 갔다 돌아올 때 bfcache가 화면을 되살려도 번호가 보이지 않게)
// - personalCode가 null인 학생은 카드에서 빼고 위에 안내 + 한 명 재발급 자리(missingAction)

/** 반 카드 조회 응답의 학생 한 명(관리자·교사 응답 모양이 같다) */
export type CardLookupItem = components['schemas']['PersonalCodeCardItem']

/** 창이 열린 방문 기록의 state — 반 id만(번호·이름은 기록에 남기지 않는다) */
type CardsHistoryState = { codeCards?: number }

type CodeCardsActionProps = {
  /** 반 id — 방문 기록 state의 열쇠 */
  classId: number
  klass: CardClass
  /** 반 카드 조회(관리자·교사 API). 응답의 items */
  load: () => Promise<CardLookupItem[]>
  copy?: Copy
  /** 404일 때 서버 문구 대신 보일 줄(교사: 끝난 반·담당 아닌 반) */
  notFound?: string
  /** 번호를 다시 볼 수 없는 학생 한 명의 재발급 자리. close를 부르면 창을 닫는다 */
  missingAction?: (student: CardLookupItem, close: () => void) => ReactNode
  /** 번호를 받아 창을 열기 직전(A-02: 재발급 결과 상자를 닫아 인쇄용 카드 묶음이 둘이 되지 않게) */
  onOpen?: () => void
}

export function CodeCardsAction({
  classId,
  klass,
  load,
  copy,
  notFound,
  missingAction,
  onOpen,
}: CodeCardsActionProps) {
  const location = useLocation()
  const navigate = useNavigate()
  const [step, setStep] = useState<'idle' | 'confirm'>('idle')
  const [items, setItems] = useState<CardLookupItem[] | null>(null)
  const submit = useSubmit(copy)
  const openRef = useRef<HTMLButtonElement>(null)
  const inHistory = (location.state as CardsHistoryState | null)?.codeCards === classId

  // 기록은 창인데 번호가 없다(뒤로 → 앞으로, pagehide 뒤 복원, 새로고침) — 다시 요청하지 않고 기록만 비운다
  useEffect(() => {
    if (inHistory && items === null && !submit.pending) {
      const { pathname, search, hash } = location
      void navigate({ pathname, search, hash }, { replace: true, state: null })
    }
  }, [inHistory, items, submit.pending, location, navigate])

  // 닫기·뒤로가기로 기록이 창에서 벗어나면 번호를 지운다. 여는 중(번호를 받고 기록을 넣기 전)에는 지우지 않게
  // "창이었다가 아니게 됨"만 본다
  const wasInHistory = useRef(false)
  useEffect(() => {
    if (wasInHistory.current && !inHistory) setItems(null)
    wasInHistory.current = inHistory
  }, [inHistory])

  useEffect(() => {
    function onPageHide() {
      // 화면이 bfcache에 얼기 전에 지운 화면이 그려져 있어야 한다
      flushSync(() => setItems(null))
    }
    window.addEventListener('pagehide', onPageHide)
    return () => window.removeEventListener('pagehide', onPageHide)
  }, [])

  async function show() {
    setItems(null)
    const loaded = await submit.run(load)
    if (loaded === undefined) return
    onOpen?.()
    setStep('idle')
    setItems(loaded)
    const { pathname, search, hash } = location
    void navigate(
      { pathname, search, hash },
      { state: { codeCards: classId } satisfies CardsHistoryState },
    )
  }

  function cancel() {
    submit.reset()
    setStep('idle')
  }

  function close() {
    // 연 기록을 빼서 닫는다(번호는 기록이 바뀌면 위 효과가 지운다). 첫 기록이면(뒤가 없으면) state만 지운다
    if (location.key !== 'default') void navigate(-1)
    else {
      const { pathname, search, hash } = location
      void navigate({ pathname, search, hash }, { replace: true, state: null })
    }
  }

  const error =
    submit.error === null
      ? null
      : notFound !== undefined && submit.error instanceof ApiError && submit.error.status === 404
        ? notFound
        : errorMessage(submit.error, copy)

  return (
    <>
      {step === 'idle' ? (
        <Button
          ref={openRef}
          size="teacher"
          variant="secondary"
          aria-label={`${klass.name} 카드 보기·인쇄`}
          onClick={() => setStep('confirm')}
        >
          카드 보기·인쇄
        </Button>
      ) : (
        <span className={styles.confirm} role="group" aria-label={`${klass.name} 카드 보기 확인`}>
          <span className={styles.confirmText}>
            학생 개인 코드가 화면에 크게 보임. 교실 화면에 띄워 두었다면 끄고 열기
          </span>
          <Button size="teacher" onClick={() => void show()} disabled={submit.pending}>
            {submit.pending ? '불러오는 중' : '번호 보기'}
          </Button>
          <Button size="teacher" variant="secondary" onClick={cancel}>
            취소
          </Button>
        </span>
      )}
      {error !== null && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {inHistory && items !== null && (
        <CodeCardsDialog
          klass={klass}
          items={items}
          onClose={close}
          returnFocus={openRef}
          missingAction={missingAction}
        />
      )}
    </>
  )
}

/** 화면 전체를 덮는 카드 창. Esc·닫기로 닫고, 포커스는 "카드 보기·인쇄" 버튼으로 */
function CodeCardsDialog({
  klass,
  items,
  onClose,
  returnFocus,
  missingAction,
}: {
  klass: CardClass
  items: CardLookupItem[]
  onClose: () => void
  returnFocus: RefObject<HTMLButtonElement | null>
  missingAction?: (student: CardLookupItem, close: () => void) => ReactNode
}) {
  const titleId = useId()
  const cards = useCardPrint()
  const closeRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const backRef = useRef<HTMLButtonElement>(null)
  // 한 학생에게 다시 줄 때: 화면에 그 학생 QR을 크게(찍고 들어가기) 또는 그 학생 카드 1장만 인쇄
  const [qrStudent, setQrStudent] = useState<PersonalCodeItem | null>(null)
  const [printOnly, setPrintOnly] = useState<number | null>(null)
  const lastQrId = useRef<number | null>(null)
  const ready: PersonalCodeItem[] = []
  const missing: CardLookupItem[] = []
  for (const s of items) {
    if (s.personalCode === null) missing.push(s)
    else ready.push({ id: s.id, name: s.name, personalCode: s.personalCode })
  }
  const printed = printOnly === null ? ready : ready.filter((s) => s.id === printOnly)

  function printOne(studentId: number) {
    // 인쇄 창이 뜨기 전에 그 학생 카드만 그려져 있어야 한다. 인쇄 창이 닫히면 다시 모두
    flushSync(() => setPrintOnly(studentId))
    window.addEventListener('afterprint', () => setPrintOnly(null), { once: true })
    window.print()
  }

  // QR 화면에 들어가면 "목록으로"에, 나오면 그 학생의 QR 버튼에 포커스
  useEffect(() => {
    if (qrStudent !== null) {
      lastQrId.current = qrStudent.id
      backRef.current?.focus()
    } else if (lastQrId.current !== null) {
      panelRef.current?.querySelector<HTMLElement>(`[data-qr-for="${lastQrId.current}"]`)?.focus()
      lastQrId.current = null
    }
  }, [qrStudent])

  useEffect(() => {
    closeRef.current?.focus()
    // 닫을 때의 버튼을 쓴다 — 여는 동안 확인 줄이 "카드 보기·인쇄" 버튼으로 바뀌어 연 때의 값은 없다
    // eslint-disable-next-line react-hooks/exhaustive-deps
    return () => returnFocus.current?.focus()
  }, [returnFocus])

  // 열려 있는 동안 뒤 화면(명단)은 스크롤하지 않는다 — 스크롤바가 둘 생기지 않게. 닫으면 원래 값으로
  useEffect(() => {
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = before
    }
  }, [])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
      return
    }
    if (event.key !== 'Tab') return
    // Tab은 창 안에서만
    const focusable = [
      ...(panelRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href]') ?? []),
    ]
    if (focusable.length === 0) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      ref={panelRef}
      className={styles.overlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      onKeyDown={onKeyDown}
    >
      <div className={styles.top}>
        <h2 id={titleId} className={styles.title}>
          {klass.name} <span className={styles.titleSub}>학생 카드</span>
        </h2>
        <div className={styles.topActions}>
          {/* QR을 불러오는 동안(짧음)에는 QR 없는 카드가 인쇄되지 않게 막는다 */}
          <Button
            size="teacher"
            onClick={() => cards.print()}
            disabled={!cards.ready || ready.length === 0}
          >
            카드 인쇄 {ready.length}장
          </Button>
          <Button ref={closeRef} size="teacher" variant="secondary" onClick={onClose}>
            <X size={18} strokeWidth={2} aria-hidden />
            닫기
          </Button>
        </div>
      </div>
      {qrStudent !== null ? (
        <div className={styles.qrView}>
          <Button
            ref={backRef}
            size="teacher"
            variant="secondary"
            onClick={() => setQrStudent(null)}
          >
            <ArrowLeft size={18} strokeWidth={2} aria-hidden />
            목록으로
          </Button>
          {/* 인쇄 카드와 같은 모양 — 학생이 폰으로 QR을 찍거나 두 코드를 보고 친다 */}
          <StudentCardOnScreen klass={klass} student={qrStudent} qr={cards.qr} />
        </div>
      ) : (
        <div className={styles.body}>
          {missing.length > 0 && (
            <section className={styles.missing} aria-label="번호를 다시 볼 수 없는 학생">
              <p className={styles.missingTitle}>
                <TriangleAlert size={18} strokeWidth={2} aria-hidden />
                {missing.length}명은 번호를 불러오지 못해 카드에서 뺌. 카드가 필요하면 한 명씩
                재발급
              </p>
              <ul className={styles.missingList}>
                {missing.map((s) => (
                  <li key={s.id} className={styles.missingItem}>
                    <span>{s.name}</span>
                    {missingAction?.(s, onClose)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {items.length === 0 ? (
            <p className={styles.muted}>이 반에 학생 없음</p>
          ) : (
            ready.length > 0 && (
              <CodeTable
                caption="개인 코드"
                items={ready}
                actions={(s) => (
                  <div className={styles.rowActions}>
                    <Button
                      size="teacher"
                      variant="secondary"
                      aria-label={`${s.name} QR 보기`}
                      data-qr-for={s.id}
                      onClick={() => setQrStudent(s)}
                      disabled={cards.qr.status === 'loading'}
                    >
                      QR
                    </Button>
                    <Button
                      size="teacher"
                      variant="secondary"
                      aria-label={`${s.name} 카드 1장 인쇄`}
                      onClick={() => printOne(s.id)}
                      disabled={!cards.ready}
                    >
                      인쇄
                    </Button>
                  </div>
                )}
              />
            )
          )}
          <ul className={styles.rules}>
            <li>카드를 집에 두고 옴: 카드 다시 인쇄(번호 그대로)</li>
            <li>
              카드를 잃어버림·유출됨: 그 학생만 한 명 재발급(같은 번호로 다시 인쇄하면 잃어버린
              카드도 계속 쓸 수 있음)
            </li>
          </ul>
        </div>
      )}
      <PrintSheets groups={[{ key: 0, klass, items: printed }]} cards={cards} />
    </div>
  )
}
