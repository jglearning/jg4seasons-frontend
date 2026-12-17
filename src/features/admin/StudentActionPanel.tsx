import { useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/errors'
import { Button } from '../../shared/ui/Button'
import { SelectField } from '../../shared/ui/SelectField'
import { useSubmit } from '../../shared/useSubmit'
import { classOptionsQuery } from './adminApi'
import { ACTION_TITLE, RESTORE_COPY } from './adminCopy'
import { moveStudent, setStudentStatus } from './studentsApi'
import styles from './Admin.module.css'

export type StudentAction = {
  kind: 'restore' | 'place'
  student: { id: number; name: string }
}

/** 한 학생의 되살리기·반 넣기 확인 칸(A-02 명단의 반 이동·퇴원 칸과 같은 모양). 학생 찾기와 퇴원생 목록이 같이 쓴다 */
export function StudentActionPanel({
  action,
  intro,
  onClose,
  onStale,
  onDone,
}: {
  action: StudentAction
  /** 칸 맨 위 안내(방금 되살린 학생의 반 넣기로 이어질 때) */
  intro?: string
  onClose: () => void
  /** 화면의 표가 서버와 달라졌을 때(이미 그 반·퇴원생) — 다시 받기 */
  onStale: () => void
  onDone: (message: string) => void
}) {
  const { kind, student } = action
  // 넣을 곳은 학원의 진행 중 반(BE #165 고르기 목록)
  const classes = useQuery({ ...classOptionsQuery, enabled: kind === 'place' })
  const targets = classes.data?.items ?? []
  const [toClassId, setToClassId] = useState('')
  const submit = useSubmit(RESTORE_COPY)
  // 칸은 표 위에 열린다 — 누른 행 버튼에 포커스가 남으면 키보드·스크린 리더가 열린 줄 모른다
  const panelRef = useRef<HTMLElement>(null)
  // 취소하면 칸을 연 버튼으로 돌려준다 — 칸이 사라지며 포커스가 페이지 맨 앞으로 튀지 않게.
  // ??= 는 StrictMode가 effect를 두 번 실행할 때 칸 자신을 기억하지 않으려고
  const openerRef = useRef<Element | null>(null)
  useEffect(() => {
    openerRef.current ??= document.activeElement
    panelRef.current?.focus()
  }, [])

  function cancel() {
    onClose()
    if (openerRef.current instanceof HTMLElement) openerRef.current.focus()
  }

  async function confirm() {
    if (kind === 'restore') {
      const updated = await submit.run(() => setStudentStatus(student.id, 'active'))
      if (updated !== undefined) onDone(`${student.name} 되살림. 이어서 반 넣기를 해야 합니다`)
      return
    }
    const target = targets.find((c) => String(c.id) === toClassId)
    if (!target) return
    const moved = await submit.run(async () => {
      try {
        return await moveStudent(student.id, target.id)
      } catch (reason) {
        if (reason instanceof ApiError) {
          if (reason.code === 'CLASS_NOT_ACTIVE') {
            setToClassId('')
            void classes.refetch()
          }
          if (reason.code === 'ALREADY_IN_CLASS' || reason.code === 'STUDENT_INACTIVE') onStale()
        }
        throw reason
      }
    })
    if (moved !== undefined) onDone(`${student.name} → ${target.name} 넣음`)
  }

  const title = `${student.name} ${ACTION_TITLE[kind]}`
  const generalError = submit.formError(['toClassId'])
  return (
    <section ref={panelRef} tabIndex={-1} className={styles.panel} aria-label={title}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {intro && <p className={styles.notice}>{intro}</p>}
      {kind === 'restore' ? (
        <p className={styles.notice}>
          되살리면 다시 들어올 수 있지만 반에는 들어가지 않습니다. 이어서 반 넣기를 해야 합니다
        </p>
      ) : (
        <>
          <SelectField
            label="넣을 반"
            options={[
              { value: '', label: classes.data ? '반 고르기' : '반 목록 불러오는 중' },
              ...targets.map((c) => ({ value: String(c.id), label: c.name })),
            ]}
            value={toClassId}
            onChange={(e) => setToClassId(e.target.value)}
            error={submit.fieldError('toClassId')}
          />
          <p className={styles.muted}>넣은 뒤에는 그 반 가입 코드와 지금 개인 코드로 들어옵니다</p>
        </>
      )}
      {generalError && (
        <p className={styles.formError} role="alert">
          {generalError}
        </p>
      )}
      <div className={styles.actions}>
        <Button
          size="teacher"
          onClick={() => void confirm()}
          disabled={submit.pending || (kind === 'place' && toClassId === '')}
        >
          {submit.pending ? '처리 중' : ACTION_TITLE[kind]}
        </Button>
        <Button variant="secondary" size="teacher" onClick={cancel}>
          취소
        </Button>
      </div>
    </section>
  )
}
