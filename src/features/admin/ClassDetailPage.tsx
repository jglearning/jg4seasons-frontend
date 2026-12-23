import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ApiError } from '../../api/errors'
import { shortDate } from '../../shared/dates'
import { errorMessage } from '../../shared/errorMessage'
import { Button, ButtonLink } from '../../shared/ui/Button'
import { CheckboxGroup } from '../../shared/ui/CheckboxGroup'
import { SelectField } from '../../shared/ui/SelectField'
import { TextField } from '../../shared/ui/TextField'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import {
  bookLessonsQuery,
  changeWeekdays,
  classQuery,
  regenerateAccessCode,
  teacherOptionsQuery,
  updateClass,
  type AdminClass,
  type ClassStatus,
  type ClassUpdate,
} from './adminApi'
import { ADMIN_COPY } from './adminCopy'
import { bookLabel } from '../../shared/books'
import {
  CLASS_STATUS_OPTIONS,
  classStatusLabel,
  koreaDateTime,
  startLessonLabel,
  WEEKDAY_OPTIONS,
  weekdaysText,
} from './format'
import { useSubmit } from '../../shared/useSubmit'
import { useManager } from './useManager'
import { usePanelFocus } from './usePanelFocus'
import styles from './Admin.module.css'

// A-01 반 상세(GET·PATCH /admin/classes/{id}, 가입 코드 재발급 ADM-03).
// 권·개강일·시작 회차는 바꿀 수 없다(서버가 400) — 보이기만. 요일은 따로 바꾼다(WeekdaysChange, BE #182).
// 바꿀 수 있는 칸은 바뀐 것만 보낸다
const FIELDS = ['name', 'status', 'teacherIds']

export function ClassDetailPage() {
  const id = Number(useParams().id)
  const detail = useQuery(classQuery(id))

  return (
    <>
      <Link to="/admin/classes" className={styles.back}>
        ← 반 관리
      </Link>
      {detail.data ? (
        <ClassBody key={detail.data.id} data={detail.data} />
      ) : (
        <StaffLoadState query={detail} />
      )}
    </>
  )
}

function ClassBody({ data }: { data: AdminClass }) {
  const [changing, setChanging] = useState(false)
  const [changed, setChanged] = useState(false)
  const changedRef = useRef<HTMLParagraphElement>(null)
  // 변경 칸이 사라지면 포커스가 페이지 맨 앞으로 튄다 — 완료 알림으로 옮긴다
  useEffect(() => {
    if (changed) changedRef.current?.focus()
  }, [changed])

  return (
    <>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{data.name}</h1>
          <p className={styles.sub}>
            {classStatusLabel(data.status)} · 학생 {data.studentCount}명
          </p>
        </div>
        <ButtonLink to={`/admin/classes/${data.id}/students`} variant="secondary" size="teacher">
          학생 명단
        </ButtonLink>
      </div>
      <dl className={styles.facts}>
        <dt>권</dt>
        <dd>{bookLabel(data.bookCode, data.level.code, data.season)}</dd>
        <dt>개강일</dt>
        <dd>{data.startDate}</dd>
        <dt>수업 요일</dt>
        <dd className={styles.factAction}>
          {weekdaysText(data.weekdays)}
          {/* 칸이 열려도 남긴다 — 취소하면 포커스가 이 버튼으로 돌아온다 */}
          <Button
            variant="secondary"
            size="teacher"
            aria-expanded={changing}
            onClick={() => {
              setChanged(false)
              setChanging(true)
            }}
          >
            요일 변경
          </Button>
        </dd>
        <dt>시작 회차</dt>
        <dd>
          <StartLesson bookCode={data.bookCode} number={data.startLessonNumber} />
        </dd>
      </dl>
      {changing && (
        <WeekdaysChange
          data={data}
          onCancel={() => setChanging(false)}
          onDone={() => {
            setChanging(false)
            setChanged(true)
          }}
        />
      )}
      {changed && (
        <p ref={changedRef} tabIndex={-1} className={styles.done} role="status">
          수업 요일을 변경했습니다. 바뀐 수업 날짜는{' '}
          <Link to={`/teacher/classes/${data.id}/sessions`}>진도표</Link>에서 확인할 수 있습니다
        </p>
      )}
      <AccessCode data={data} />
      <ClassForm data={data} />
    </>
  )
}

/**
 * 시작 회차 "8 · Reading Day 7부터" — 반 만들기의 고르기 항목과 같은 글자(BE #178).
 * 진도표 순서 번호는 보충 회차가 있는 권에서 교재 번호와 달라, 회차 목록을 받기 전·못 받았을 때는 "8번째 회차부터"
 */
function StartLesson({ bookCode, number }: { bookCode: string; number: number }) {
  const lessons = useQuery(bookLessonsQuery(bookCode))
  const lesson = lessons.data?.items.find((l) => l.number === number)
  return lesson ? `${startLessonLabel(lesson)}부터` : `${number}번째 회차부터`
}

/**
 * 수업 요일 변경(BE #182, PUT /admin/classes/{id}/weekdays). 요일과 기준 날짜를 보내면 서버가
 * 기준 날짜부터의 수업 행을 새 요일로 다시 놓는다(그 전 행·휴강 행은 그대로).
 * 바뀔 날짜를 화면에서 미리 계산하지 않는다 — 다시 놓는 규칙은 서버에만 있고, 결과는 진도표에서 본다.
 * 진도표 여러 행이 한 번에 바뀌므로 보내기 전에 화면 안에서 한 번 더 누른다
 */
function WeekdaysChange({
  data,
  onCancel,
  onDone,
}: {
  data: AdminClass
  onCancel: () => void
  onDone: () => void
}) {
  const queryClient = useQueryClient()
  const [weekdays, setWeekdays] = useState<number[]>(data.weekdays)
  // 빈 값에서 시작 — 오늘을 채워 두면 오늘 수업 행도 옮겨져 오늘 회차가 닫힐 수 있다
  const [fromDate, setFromDate] = useState('')
  // "변경"을 한 번 누른 뒤부터 빈 칸을 알린다
  const [tried, setTried] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const submit = useSubmit(ADMIN_COPY)
  const { panelRef, returnFocus } = usePanelFocus()
  const sorted = [...weekdays].sort((a, b) => a - b)

  // 칸을 고치면 확인을 처음부터 — 확인 글과 보낼 값이 달라지지 않게
  function editing() {
    setConfirming(false)
    submit.reset()
  }

  function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    setTried(true)
    if (weekdays.length === 0 || fromDate === '') return
    setConfirming(true)
  }

  async function change() {
    const updated = await submit.run(() => changeWeekdays(data.id, { weekdays: sorted, fromDate }))
    setConfirming(false)
    if (updated === undefined) return
    queryClient.setQueryData(classQuery(data.id).queryKey, updated)
    void queryClient.invalidateQueries({ queryKey: ['admin', 'classes'], exact: true })
    // 응답에는 반 정보만 온다 — 날짜가 바뀐 진도표·매트릭스 등 이 반의 교사 쿼리를 다시 받는다
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'classes'], exact: true })
    void queryClient.invalidateQueries({ queryKey: ['teacher', 'classes', data.id] })
    onDone()
  }

  function cancel() {
    onCancel()
    returnFocus()
  }

  // 서버는 요일 값 하나가 틀리면 weekdays[n]으로 알린다 — 요일 칸에 묶어 보인다
  const serverWeekdays =
    submit.error instanceof ApiError
      ? submit.error.fieldErrors.find(
          (e) => e.field === 'weekdays' || e.field.startsWith('weekdays['),
        )?.message
      : undefined
  const weekdaysError =
    tried && weekdays.length === 0 ? '수업 요일을 하나 이상 골라 주세요' : serverWeekdays
  const fromDateError =
    tried && fromDate === '' ? '기준 날짜를 골라 주세요' : submit.fieldError('fromDate')
  const generalError = serverWeekdays ? undefined : submit.formError(['fromDate'])

  return (
    <section
      ref={panelRef}
      tabIndex={-1}
      className={`${styles.panel} ${styles.panelNarrow}`}
      aria-labelledby="weekdays-title"
    >
      <h2 id="weekdays-title" className={styles.sectionTitle}>
        수업 요일 변경
      </h2>
      <form className={styles.panelForm} onSubmit={onSubmit} noValidate>
        <CheckboxGroup
          legend="새 수업 요일"
          options={WEEKDAY_OPTIONS}
          selected={weekdays}
          onChange={(next) => {
            setWeekdays(next)
            editing()
          }}
          error={weekdaysError}
        />
        <TextField
          size="teacher"
          type="date"
          label="기준 날짜"
          hint="이 날짜의 수업부터 새 요일로 옮깁니다. 그 전 수업과 휴강은 그대로입니다"
          min={data.startDate}
          value={fromDate}
          onChange={(e) => {
            setFromDate(e.target.value)
            editing()
          }}
          required
          error={fromDateError}
        />
        <p className={styles.muted}>
          요일은 저장하는 즉시 바뀝니다. 기준 날짜 전 수업을 뒤로 밀 때도 새 요일로 계산합니다
        </p>
        {generalError && (
          <p className={styles.formError} role="alert">
            {generalError}
          </p>
        )}
        {confirming ? (
          <div className={styles.confirm} role="group" aria-label="요일 변경 확인">
            <p className={styles.confirmText}>
              <span>
                새 수업 요일 {weekdaysText(sorted)}, {shortDate(fromDate)} 수업부터 진도표 날짜가
                바뀝니다
              </span>
              <span>바뀐 날짜는 되돌리기 버튼이 없습니다. 다시 바꾸려면 요일 변경을 한 번 더</span>
            </p>
            <Button size="teacher" onClick={() => void change()} disabled={submit.pending}>
              {submit.pending ? '변경 중' : '변경'}
            </Button>
            <Button variant="secondary" size="teacher" onClick={() => setConfirming(false)}>
              다시 고르기
            </Button>
          </div>
        ) : (
          <div className={styles.actions}>
            <Button type="submit" size="teacher">
              변경
            </Button>
            <Button variant="secondary" size="teacher" onClick={cancel}>
              취소
            </Button>
          </div>
        )}
      </form>
    </section>
  )
}

/** 가입 코드 보기·재발급 — 확인창 대신 화면 안에서 한 번 더 누른다 */
function AccessCode({ data }: { data: AdminClass }) {
  const queryClient = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const submit = useSubmit(ADMIN_COPY)

  async function regenerate() {
    const result = await submit.run(() => regenerateAccessCode(data.id))
    setConfirming(false)
    if (result === undefined) return
    queryClient.setQueryData<AdminClass>(classQuery(data.id).queryKey, (before) =>
      before ? { ...before, ...result } : before,
    )
    void queryClient.invalidateQueries({ queryKey: ['admin', 'classes'], exact: true })
  }

  return (
    <section className={styles.section} aria-labelledby="access-code-title">
      <h2 id="access-code-title" className={styles.sectionTitle}>
        가입 코드
      </h2>
      <div className={styles.codeBox}>
        <span className={styles.code}>{data.accessCode}</span>
        <span className={styles.codeMeta}>발급 {koreaDateTime(data.codeIssuedAt)}</span>
        {confirming ? (
          <div className={styles.confirm} role="group" aria-label="재발급 확인">
            {/* 옛 코드는 인쇄물에도 있다 — 카드는 개인 코드를 발급한 직후에만 인쇄되므로 다시 뽑으려면 개인 코드 재발급(#137) */}
            <p className={styles.confirmText}>
              <span>새 코드로 바꾸면 옛 코드로는 들어올 수 없음(이미 들어온 학생은 그대로)</span>
              <span>
                인쇄한 학생 카드·반 QR도 못 쓰게 됨 — 카드는 학생 명단에서 개인 코드를 재발급해 다시
                인쇄
              </span>
            </p>
            <Button size="teacher" onClick={() => void regenerate()} disabled={submit.pending}>
              {submit.pending ? '재발급 중' : '재발급'}
            </Button>
            <Button variant="secondary" size="teacher" onClick={() => setConfirming(false)}>
              취소
            </Button>
          </div>
        ) : (
          <Button variant="secondary" size="teacher" onClick={() => setConfirming(true)}>
            재발급
          </Button>
        )}
      </div>
      {submit.error !== null && (
        <p className={styles.formError} role="alert">
          {errorMessage(submit.error, ADMIN_COPY)}
        </p>
      )}
    </section>
  )
}

function ClassForm({ data }: { data: AdminClass }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const teachers = useQuery(teacherOptionsQuery)
  const { isAdmin, self } = useManager()
  const [name, setName] = useState(data.name)
  const [status, setStatus] = useState<ClassStatus>(data.status)
  const [allowFuture, setAllowFuture] = useState(data.allowFutureLessons)
  const assigned = data.teachers.map((t) => t.id)
  const [teacherIds, setTeacherIds] = useState<number[]>(assigned)
  const [saved, setSaved] = useState(false)
  const submit = useSubmit(ADMIN_COPY)

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    setSaved(false)
    const body: ClassUpdate = {}
    if (name.trim() !== data.name) body.name = name.trim()
    if (status !== data.status) body.status = status
    if (allowFuture !== data.allowFutureLessons) body.allowFutureLessons = allowFuture
    if (!sameIds(teacherIds, assigned)) body.teacherIds = [...teacherIds].sort((a, b) => a - b)
    if (Object.keys(body).length === 0) return
    if (leavingSelf) {
      // 저장 뒤 이 반은 404 — 반 관리 목록으로(넘어가기 전 다시 보내지 않게 잠금 유지)
      const left = await submit.run(() => updateClass(data.id, body), { lockOnSuccess: true })
      if (left === undefined) return
      // 화면을 먼저 떠난 뒤 이 반 캐시를 지운다(떠나기 전에 지우면 다시 받아 404)
      await navigate('/admin/classes')
      queryClient.removeQueries({ queryKey: classQuery(data.id).queryKey })
      void queryClient.invalidateQueries({ queryKey: ['admin'] })
      return
    }
    const updated = await submit.run(() => updateClass(data.id, body))
    if (updated === undefined) return
    queryClient.setQueryData(classQuery(data.id).queryKey, updated)
    void queryClient.invalidateQueries({ queryKey: ['admin'] })
    setSaved(true)
  }

  // 고르기 목록은 활성 교사·관리자만 온다(BE #165). 이미 담당인데 목록에 없는 교사(비활성)는 반 정보의 이름으로 남긴다(서버가 그대로 받음)
  const active = teachers.data?.items ?? []
  const teacherOptions = [
    ...active.map((t) => ({ value: t.id, label: t.name })),
    ...data.teachers
      .filter((t) => !active.some((a) => a.id === t.id))
      .map((t) => ({ value: t.id, label: `${t.name}(비활성)` })),
  ]
  // 교사가 담당에서 자기를 빼면 저장 뒤 이 반에 다시 못 들어온다(서버 404)
  const leavingSelf =
    !isAdmin && self !== undefined && assigned.includes(self.id) && !teacherIds.includes(self.id)
  const generalError = submit.formError(FIELDS)

  return (
    <section className={styles.section} aria-labelledby="class-edit-title">
      <h2 id="class-edit-title" className={styles.sectionTitle}>
        반 정보 수정
      </h2>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <TextField
          size="teacher"
          label="반 이름"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={50}
          required
          error={submit.fieldError('name')}
        />
        <SelectField
          label="상태"
          options={CLASS_STATUS_OPTIONS}
          value={status}
          onChange={(e) => setStatus(e.target.value as ClassStatus)}
          error={submit.fieldError('status')}
        />
        {status !== 'active' && (
          <p className={styles.muted}>운영 중이 아니면 이 반 가입 코드로 들어올 수 없음</p>
        )}
        <label className={styles.check}>
          <input
            type="checkbox"
            checked={allowFuture}
            onChange={(e) => setAllowFuture(e.target.checked)}
          />
          아직 수업하지 않은 회차도 미리 듣기 허용
        </label>
        <CheckboxGroup
          legend="담당 교사"
          options={teacherOptions}
          selected={teacherIds}
          onChange={setTeacherIds}
          empty={teachers.data ? '활성 교사가 없습니다' : '교사 목록 불러오는 중'}
          error={submit.fieldError('teacherIds')}
        />
        {leavingSelf && (
          <p className={styles.notice} role="status">
            저장하면 이 반이 내 목록에서 사라짐. 되돌리려면 관리자에게 요청해야 함
          </p>
        )}
        {generalError && (
          <p className={styles.formError} role="alert">
            {generalError}
          </p>
        )}
        {saved && (
          <p className={styles.muted} role="status">
            저장됨
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="teacher" disabled={submit.pending}>
            {submit.pending ? '저장 중' : '저장'}
          </Button>
        </div>
      </form>
    </section>
  )
}

function sameIds(a: number[], b: number[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id))
}
