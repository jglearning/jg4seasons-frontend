import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type SubmitEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { CheckboxGroup } from '../../shared/ui/CheckboxGroup'
import { SelectField } from '../../shared/ui/SelectField'
import { TextField } from '../../shared/ui/TextField'
import { createClass, teacherOptionsQuery } from './adminApi'
import { useManager } from './useManager'
import { BOOK_OPTIONS } from '../../shared/books'
import { hasSupplementLessons, parseStartLesson, WEEKDAY_OPTIONS } from './format'
import { StartLessonField } from './StartLessonField'
import { useSubmit } from '../../shared/useSubmit'
import { ADMIN_COPY } from './adminCopy'
import styles from './Admin.module.css'

// A-01 반 만들기(ADM-01, POST /admin/classes). 서버가 시작 회차부터 권 끝까지의 진도표와 가입 코드를 만든다.
// 권·개강일·시작 회차는 만든 뒤 바꿀 수 없다(새 반으로) — 화면에 미리 알린다. 요일은 반 상세에서 바꾼다(BE #182).
// 시작 회차(BE #173)는 진도표 순서 번호 — 권의 회차 목록(BE #178)에서 고른다(StartLessonField).
// 목록을 못 받으면 숫자로 적고 화면은 1 이상 정수만 본다. 서버 400 문구는 어느 쪽이든 칸 아래에.
// 교사가 만들면 서버가 자기를 담당으로 넣는다(BE #165) — 자기는 고르기 목록에서 빼고 고정 줄로 보인다
const FIELDS = ['name', 'bookCode', 'startDate', 'startLessonNumber', 'weekdays', 'teacherIds']

export function ClassNewPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const teachers = useQuery(teacherOptionsQuery)
  const { isAdmin, self } = useManager()
  const [name, setName] = useState('')
  const [bookCode, setBookCode] = useState('')
  const [startDate, setStartDate] = useState('')
  const [weekdays, setWeekdays] = useState<number[]>([])
  const [teacherIds, setTeacherIds] = useState<number[]>([])
  const [startLesson, setStartLesson] = useState('1')
  // 보내기 전에 화면이 막은 시작 회차(빈 값·1 미만·소수). 칸을 고치면 지운다
  const [startLessonInvalid, setStartLessonInvalid] = useState(false)
  const startLessonRef = useRef<HTMLInputElement>(null)
  const submit = useSubmit(ADMIN_COPY)

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    const startLessonNumber = parseStartLesson(startLesson)
    if (startLessonNumber === undefined) {
      setStartLessonInvalid(true)
      startLessonRef.current?.focus()
      return
    }
    const created = await submit.run(
      () =>
        createClass({
          name: name.trim(),
          bookCode,
          startDate,
          startLessonNumber,
          weekdays: [...weekdays].sort((a, b) => a - b),
          teacherIds: [...teacherIds].sort((a, b) => a - b),
        }),
      { lockOnSuccess: true },
    )
    if (created === undefined) return
    void queryClient.invalidateQueries({ queryKey: ['admin'] })
    // 만든 반의 가입 코드를 바로 보여 준다
    navigate(`/admin/classes/${created.id}`)
  }

  // 고르기 목록은 활성 교사·관리자만 온다(BE #165)
  const lockedSelf = isAdmin ? undefined : self
  const teacherOptions = (teachers.data?.items ?? [])
    .filter((t) => t.id !== lockedSelf?.id)
    .map((t) => ({ value: t.id, label: t.name }))
  const generalError = submit.formError(FIELDS)

  return (
    <>
      <Link to="/admin/classes" className={styles.back}>
        ← 반 관리
      </Link>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>반 만들기</h1>
          <p className={styles.sub}>권·개강일·시작 회차는 만든 뒤 바꿀 수 없음</p>
        </div>
      </div>
      <form className={styles.form} onSubmit={onSubmit} noValidate>
        <TextField
          size="teacher"
          label="반 이름"
          placeholder="겨울 그린 A반"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={50}
          required
          error={submit.fieldError('name')}
        />
        <SelectField
          label="권"
          options={[{ value: '', label: '고르기' }, ...BOOK_OPTIONS]}
          value={bookCode}
          onChange={(e) => {
            setBookCode(e.target.value)
            // 회차는 권마다 다르다 — 권을 바꾸면 첫 회차로
            setStartLesson('1')
            setStartLessonInvalid(false)
          }}
          required
          error={submit.fieldError('bookCode')}
        />
        <TextField
          size="teacher"
          type="date"
          label="개강일"
          hint="이날이 수업 요일이면 1회차"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          required
          error={submit.fieldError('startDate')}
        />
        <StartLessonField
          inputRef={startLessonRef}
          bookCode={bookCode}
          textHint={
            hasSupplementLessons(bookCode)
              ? '회차 목록을 불러오지 못해 번호로 입력. 이 권은 보충 회차가 끼어 있어 교재의 Day 번호와 다름 — 보충 회차도 세어 진도표 순서로'
              : '회차 목록을 불러오지 못해 번호로 입력. 교재 중간부터 시작하는 반만 변경'
          }
          value={startLesson}
          onChange={(value) => {
            setStartLesson(value)
            setStartLessonInvalid(false)
          }}
          error={
            startLessonInvalid
              ? '시작 회차는 1 이상의 숫자'
              : submit.fieldError('startLessonNumber')
          }
        />
        <CheckboxGroup
          legend="수업 요일"
          options={WEEKDAY_OPTIONS}
          selected={weekdays}
          onChange={setWeekdays}
          error={submit.fieldError('weekdays')}
        />
        {lockedSelf && (
          <p className={styles.notice}>담당 교사에 나({lockedSelf.name})는 자동으로 들어감</p>
        )}
        <CheckboxGroup
          legend={lockedSelf ? '함께 담당할 교사' : '담당 교사'}
          options={teacherOptions}
          selected={teacherIds}
          onChange={setTeacherIds}
          empty={teachers.data ? '활성 교사가 없습니다' : '교사 목록 불러오는 중'}
          error={submit.fieldError('teacherIds')}
        />
        {generalError && (
          <p className={styles.formError} role="alert">
            {generalError}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="teacher" disabled={submit.pending}>
            {submit.pending ? '만드는 중' : '만들기'}
          </Button>
        </div>
      </form>
    </>
  )
}
