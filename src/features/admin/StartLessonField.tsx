import { useQuery } from '@tanstack/react-query'
import type { ReactNode, Ref } from 'react'
import { SelectField } from '../../shared/ui/SelectField'
import { TextField } from '../../shared/ui/TextField'
import { bookLessonsQuery } from './adminApi'
import { startLessonLabel } from './format'

// 시작 회차 칸(ADM-01, BE #173·#178) — 반 만들기(A-01)·명단 가져오기 새 반(A-05)이 같이 쓴다.
// 권의 회차 목록을 받으면 회차 고르기, 못 받으면 진도표 순서 번호를 적는 글자 칸(반 만들기를 막지 않는다 — 범위는 서버가 본다).
// 값은 어느 쪽이든 순서 번호 글자("7") — 서버가 준 number를 그대로 startLessonNumber로 보낸다.
// 보충 회차가 있는 권은 순서 번호와 Day 번호가 달라(K-B1 7번째 = 보충 1, 8번째 = Day 7) 항목에 둘을 같이 적는다

type StartLessonFieldProps = {
  id?: string
  bookCode: string
  /** 순서 번호 글자. 목록에 없는 값이면 고르기 칸은 빈 항목("고르기")을 보인다 */
  value: string
  onChange: (value: string) => void
  error?: ReactNode
  /** 글자 칸(목록을 못 받았을 때)에만 붙는 안내 */
  textHint?: ReactNode
  /** 글자 칸일 때의 input — 화면이 잘못된 값에서 초점을 옮길 때 */
  inputRef?: Ref<HTMLInputElement>
  'aria-invalid'?: true
  'aria-describedby'?: string
}

export function StartLessonField({
  id,
  bookCode,
  value,
  onChange,
  error,
  textHint,
  inputRef,
  ...aria
}: StartLessonFieldProps) {
  const lessons = useQuery(bookLessonsQuery(bookCode))
  // 넘기지 않은 aria 속성이 undefined로 덮어쓰지 않게(SelectField·TextField는 받은 속성이 자기 값을 덮는다)
  const ariaProps = Object.fromEntries(Object.entries(aria).filter(([, v]) => v !== undefined))

  if (bookCode !== '' && lessons.isError) {
    return (
      <TextField
        ref={inputRef}
        id={id}
        size="teacher"
        // 숫자 칸(type=number)은 휠·화살표로 값이 바뀐다 — 만든 뒤 못 바꾸는 값이라 글자 칸으로 받는다
        inputMode="numeric"
        autoComplete="off"
        label="시작 회차"
        hint={textHint}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required
        error={error}
        {...ariaProps}
      />
    )
  }

  const items = lessons.data?.items
  const waiting = bookCode === '' ? '권을 먼저 고르기' : '회차 목록 불러오는 중'
  const known = items?.some((l) => String(l.number) === value) ?? false
  return (
    <SelectField
      id={id}
      label="시작 회차"
      options={
        items === undefined
          ? [{ value: '', label: waiting }]
          : [
              ...(known ? [] : [{ value: '', label: '고르기' }]),
              ...items.map((l) => ({ value: String(l.number), label: startLessonLabel(l) })),
            ]
      }
      value={known ? value : ''}
      onChange={(e) => onChange(e.target.value)}
      disabled={items === undefined}
      required
      error={error}
      {...ariaProps}
    />
  )
}
