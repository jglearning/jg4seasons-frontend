import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import { Button } from './Button'
import styles from './ConfirmSheet.module.css'

// 학생 화면 확인 시트(#220, 와이어프레임 W-4 ④⑦·W-5 ③) — 아래에서 올라오는 흰 시트에 제목·설명과 버튼 둘.
// 모양·키보드는 VoiceSheet와 같다: 뒤는 어둡게, 열리면 주 버튼에 포커스, Tab은 시트 안에서만,
// Esc·바깥 누르기는 onDismiss(보통 "취소" 쪽), 닫히면 연 자리(직전 포커스)로 돌아간다.
// 주 버튼이 무엇을 하는지는 부르는 쪽이 정한다(예: 뒤로 확인은 주 "계속 표시하기" = 머물기)
export type ConfirmAction = { label: string; onClick: () => void }

type Props = {
  open: boolean
  title: string
  detail?: string
  primary: ConfirmAction
  secondary: ConfirmAction
  /** Esc·바깥 누르기 */
  onDismiss: () => void
}

export function ConfirmSheet(props: Props) {
  if (!props.open) return null
  return <OpenSheet {...props} />
}

function OpenSheet({ title, detail, primary, secondary, onDismiss }: Props) {
  const titleId = useId()
  const detailId = useId()
  const sheetRef = useRef<HTMLDivElement>(null)
  const primaryRef = useRef<HTMLButtonElement>(null)

  // 열릴 때 주 버튼에 포커스, 닫힐 때 연 자리로
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    primaryRef.current?.focus()
    return () => opener?.focus?.()
  }, [])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onDismiss()
      return
    }
    if (event.key !== 'Tab') return
    const focusable = [...(sheetRef.current?.querySelectorAll<HTMLElement>('button') ?? [])]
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
    <div className={styles.layer}>
      <div className={styles.backdrop} onClick={onDismiss} aria-hidden />
      <div
        ref={sheetRef}
        className={styles.sheet}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={detail === undefined ? undefined : detailId}
        onKeyDown={onKeyDown}
      >
        <span className={styles.grip} aria-hidden />
        <div className={styles.head}>
          <h2 id={titleId} className={styles.title}>
            {title}
          </h2>
          {detail !== undefined && (
            <p id={detailId} className={styles.detail}>
              {detail}
            </p>
          )}
        </div>
        <div className={styles.actions}>
          <Button ref={primaryRef} block onClick={primary.onClick}>
            {primary.label}
          </Button>
          <Button variant="secondary" block onClick={secondary.onClick}>
            {secondary.label}
          </Button>
        </div>
      </div>
    </div>
  )
}
