import { X } from 'lucide-react'
import { useEffect, useId, useRef, type KeyboardEvent } from 'react'
import styles from './PhotoViewer.module.css'

// 사진 크게 보기(#220, 와이어프레임 W-4 ⑥) — 앱 안 전체 화면에 사진 하나, 오른쪽 위 닫기, 아래 안내 한 줄.
// 확대는 브라우저의 손가락 확대(viewport가 막지 않는다)를 그대로 쓴다 — 확대 코드를 따로 두지 않는다.
// 열리면 닫기 버튼에 포커스, Esc로 닫힘, 닫히면 연 자리로.
// 사진을 못 불러오는 경우는 여는 쪽(작은 사진)에서 가른다 — 못 불러온 사진은 이 화면을 열지 않는다
type Props = {
  open: boolean
  src: string
  alt: string
  hint: string
  onClose: () => void
}

export function PhotoViewer(props: Props) {
  if (!props.open) return null
  return <OpenViewer {...props} />
}

function OpenViewer({ src, alt, hint, onClose }: Props) {
  const hintId = useId()
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.focus()
    return () => opener?.focus?.()
  }, [])

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Escape') {
      event.stopPropagation()
      onClose()
    }
    // 누를 것이 닫기 하나라 Tab은 그 자리에
    if (event.key === 'Tab') {
      event.preventDefault()
      closeRef.current?.focus()
    }
  }

  return (
    <div
      className={styles.viewer}
      role="dialog"
      aria-modal="true"
      aria-label={alt}
      aria-describedby={hintId}
      onKeyDown={onKeyDown}
    >
      <button
        ref={closeRef}
        type="button"
        className={styles.close}
        aria-label="닫기"
        onClick={onClose}
      >
        <X size={24} strokeWidth={2.2} aria-hidden />
      </button>
      <div className={styles.frame}>
        <img src={src} alt={alt} className={styles.photo} />
      </div>
      <p id={hintId} className={styles.hint}>
        {hint}
      </p>
    </div>
  )
}
