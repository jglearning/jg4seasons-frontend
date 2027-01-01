import { useState, type SubmitEvent } from 'react'
import { ApiError } from '../../api/errors'
import { Button } from '../../shared/ui/Button'
import { TextField } from '../../shared/ui/TextField'
import { useSubmit } from '../../shared/useSubmit'
import { ADMIN_COPY } from './adminCopy'
import { updateStudent, type AdminStudent, type StudentEdit } from './studentsApi'
import { usePanelFocus } from './usePanelFocus'
import styles from './Admin.module.css'

const FIELDS = ['name', 'school', 'grade']

/**
 * 한 학생의 이름·학교·학년 수정 칸(A-02 명단의 반 이동·퇴원 칸과 같은 자리·같은 모양, #306).
 * 바뀐 칸만 보낸다 — 건드리지 않은 칸은 본문에서 빼고, 학교·학년을 비우면 ""(지움).
 * 이름 검사(1~30자, 공백만 거부)는 서버가 하고 칸 옆에 보인다
 */
export function StudentEditPanel({
  student,
  onClose,
  onStale,
  onDone,
}: {
  student: AdminStudent
  onClose: () => void
  /** 그 사이 퇴원·이동된 학생(404) — 명단 다시 받기 */
  onStale: () => void
  onDone: (message: string) => void
}) {
  const [name, setName] = useState(student.name)
  const [school, setSchool] = useState(student.school ?? '')
  const [grade, setGrade] = useState(student.grade ?? '')
  const submit = useSubmit(ADMIN_COPY)
  const { panelRef, returnFocus } = usePanelFocus()

  // 앞뒤 공백은 서버가 지운다 — 공백만 다른 것은 바뀐 것으로 치지 않는다
  const changes: StudentEdit = {}
  if (name.trim() !== student.name) changes.name = name.trim()
  if (school.trim() !== (student.school ?? '')) changes.school = school.trim()
  if (grade.trim() !== (student.grade ?? '')) changes.grade = grade.trim()
  const changed = Object.keys(changes).length > 0

  function cancel() {
    onClose()
    returnFocus()
  }

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    if (!changed) return
    const updated = await submit.run(async () => {
      try {
        return await updateStudent(student.id, changes)
      } catch (reason) {
        if (reason instanceof ApiError && reason.status === 404) onStale()
        throw reason
      }
    })
    // 이름은 서버가 다듬은 값으로
    if (updated !== undefined) onDone(`${updated.name} 정보 수정함`)
  }

  const title = `${student.name} 정보 수정`
  const generalError = submit.formError(FIELDS)
  return (
    <section ref={panelRef} tabIndex={-1} className={styles.panel} aria-label={title}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <form className={styles.panelForm} onSubmit={onSubmit} noValidate>
        <TextField
          size="teacher"
          label="이름"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={30}
          autoComplete="off"
          error={submit.fieldError('name')}
        />
        <TextField
          size="teacher"
          label="학교"
          value={school}
          onChange={(e) => setSchool(e.target.value)}
          maxLength={50}
          autoComplete="off"
          error={submit.fieldError('school')}
        />
        <TextField
          size="teacher"
          label="학년"
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          maxLength={10}
          autoComplete="off"
          error={submit.fieldError('grade')}
        />
        {generalError && (
          <p className={styles.formError} role="alert">
            {generalError}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="teacher" disabled={submit.pending || !changed}>
            {submit.pending ? '저장 중' : '저장'}
          </Button>
          <Button variant="secondary" size="teacher" onClick={cancel}>
            취소
          </Button>
        </div>
      </form>
    </section>
  )
}
