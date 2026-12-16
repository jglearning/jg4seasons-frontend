import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../api/errors'
import { Button } from '../../shared/ui/Button'
import { SelectField } from '../../shared/ui/SelectField'
import { Table, type Column } from '../../shared/ui/Table'
import { TextField } from '../../shared/ui/TextField'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { useSubmit } from '../../shared/useSubmit'
import { classesQuery, classOptionsQuery, type AdminClass } from './adminApi'
import { useManager } from './useManager'
import { ADMIN_COPY, RESTORE_COPY } from './adminCopy'
import { bookLabel } from '../../shared/books'
import { classStatusLabel, studentStatusLabel } from './format'
import {
  moveStudent,
  searchStudents,
  setStudentStatus,
  STUDENT_SEARCH_LIMIT,
  type StudentSearchItem,
} from './studentsApi'
import styles from './Admin.module.css'

// A-02 학생 관리 첫 화면 — 학생 찾기(ADM-05)와 반 고르기. 명단 API가 반 단위(03 §5.2)라 명단은 반을 먼저 고른다.
// 찾기는 학원 전체(퇴원 포함, POST /admin/students/search). 퇴원하면 서버가 반 소속을 끝내므로
// 되살리기(상태만) 뒤 반 넣기(이동)까지 해야 다시 들어온다. 둘 다 관리자만(교사는 서버 404, ADR 0056)
export function StudentsIndexPage() {
  const classes = useQuery(classesQuery)
  const { isAdmin } = useManager()

  const columns: Column<AdminClass>[] = [
    {
      key: 'name',
      header: '반 이름',
      cell: (c) => <Link to={`/admin/classes/${c.id}/students`}>{c.name}</Link>,
    },
    { key: 'book', header: '권', cell: (c) => bookLabel(c.bookCode, c.level.code, c.season) },
    { key: 'students', header: '학생', numeric: true, cell: (c) => `${c.studentCount}명` },
    { key: 'status', header: '상태', cell: (c) => classStatusLabel(c.status) },
  ]

  return (
    <>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>학생 관리</h1>
          <p className={styles.sub}>
            {isAdmin
              ? '반을 고르면 명단·추가·개인 코드 재발급. 퇴원한 학생은 학생 찾기에서'
              : '반을 고르면 명단·추가·개인 코드 재발급'}
          </p>
        </div>
      </div>
      <StudentSearch isAdmin={isAdmin} />
      <h2 className={styles.sectionTitle}>반 고르기</h2>
      {classes.data ? (
        <Table
          caption="반 고르기"
          columns={columns}
          rows={classes.data.items}
          rowKey={(c) => c.id}
          empty="만든 반 없음"
        />
      ) : (
        <StaffLoadState query={classes} />
      )}
    </>
  )
}

type RowAction = { kind: 'restore' | 'place'; student: StudentSearchItem }

/** 학원 전체 이름 찾기 + 퇴원 학생 되살리기·반 넣기. 결과는 쿼리 캐시가 아니라 이 화면 state(이름이 키가 되므로) */
function StudentSearch({ isAdmin }: { isAdmin: boolean }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [searched, setSearched] = useState<string | null>(null)
  const [results, setResults] = useState<StudentSearchItem[] | null>(null)
  const [action, setAction] = useState<RowAction | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const search = useSubmit(ADMIN_COPY)
  // 알림은 결과 표 위에 뜬다 — 긴 결과의 아래쪽 행에서 처리하면 화면 밖이라 포커스로 그 자리까지 스크롤(#259)
  const doneRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (done !== null) doneRef.current?.focus()
  }, [done])

  async function find(event: SubmitEvent) {
    event.preventDefault()
    const term = name.trim()
    if (term === '') return
    const items = await search.run(() => searchStudents(term))
    if (items === undefined) return
    setSearched(term)
    setResults(items)
    setAction(null)
    setDone(null)
  }

  /** 처리 뒤 같은 말로 다시 찾아 서버 값으로 행을 바꾼다. 실패하면 이전 표를 둔다 */
  async function reload() {
    void queryClient.invalidateQueries({ queryKey: ['admin'] })
    if (searched === null) return
    try {
      setResults(await searchStudents(searched))
    } catch {
      // 처리는 끝났다 — 표만 그대로. 다시 찾으면 바뀐 값이 보인다
    }
  }

  const columns: Column<StudentSearchItem>[] = [
    { key: 'name', header: '이름', cell: (s) => s.name },
    { key: 'school', header: '학교', cell: (s) => s.school ?? '' },
    { key: 'grade', header: '학년', cell: (s) => s.grade ?? '' },
    { key: 'status', header: '상태', cell: (s) => studentStatusLabel(s.status) },
    {
      key: 'class',
      header: '지금 반',
      cell: (s) =>
        s.class ? (
          <Link to={`/admin/classes/${s.class.id}/students`}>{s.class.name}</Link>
        ) : (
          <span className={styles.muted}>없음</span>
        ),
    },
  ]
  if (isAdmin) {
    columns.push({
      key: 'actions',
      header: '관리',
      cell: (s) => {
        const kind = s.status === 'inactive' ? 'restore' : s.class === null ? 'place' : null
        if (kind === null) return null
        return (
          <Button
            variant="secondary"
            size="teacher"
            aria-label={`${s.name} ${ACTION_TITLE[kind]}`}
            onClick={() => {
              setAction({ kind, student: s })
              setDone(null)
            }}
          >
            {ACTION_TITLE[kind]}
          </Button>
        )
      },
    })
  }

  const searchError = search.formError(['name'])
  return (
    <section className={styles.searchSection} aria-labelledby="student-search-title">
      <h2 id="student-search-title" className={styles.sectionTitle}>
        학생 찾기
      </h2>
      <form className={styles.searchForm} onSubmit={(e) => void find(e)} role="search">
        <TextField
          label="이름"
          size="teacher"
          value={name}
          maxLength={30}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
          // 교사는 담당 반에 지금 있는 학생만 온다(ADR 0056)
          hint={isAdmin ? '이름 일부. 퇴원한 학생 포함, 학원 전체' : '이름 일부. 내 반 학생만'}
          error={search.fieldError('name')}
        />
        <Button type="submit" size="teacher" disabled={search.pending || name.trim() === ''}>
          {search.pending ? '찾는 중' : '찾기'}
        </Button>
      </form>
      {searchError && (
        <p className={styles.formError} role="alert">
          {searchError}
        </p>
      )}

      {done && (
        <p ref={doneRef} tabIndex={-1} className={styles.done} role="status">
          {done}
        </p>
      )}

      {action && (
        <ActionPanel
          key={`${action.kind}-${action.student.id}`}
          action={action}
          onClose={() => setAction(null)}
          onStale={() => void reload()}
          onDone={(message) => {
            setAction(null)
            setDone(message)
            void reload()
          }}
        />
      )}

      {results && (
        <>
          <Table
            caption={`'${searched}' 찾은 학생`}
            columns={columns}
            rows={results}
            rowKey={(s) => s.id}
            empty="찾은 학생 없음"
          />
          {results.length >= STUDENT_SEARCH_LIMIT && (
            <p className={styles.licenseNote}>
              {STUDENT_SEARCH_LIMIT}명까지 표시합니다. 이름을 더 적어 주세요
            </p>
          )}
        </>
      )}
    </section>
  )
}

const ACTION_TITLE = { restore: '되살리기', place: '반 넣기' } as const

/** 한 학생의 되살리기·반 넣기 확인 칸(A-02 명단의 반 이동·퇴원 칸과 같은 모양) */
function ActionPanel({
  action,
  onClose,
  onStale,
  onDone,
}: {
  action: RowAction
  onClose: () => void
  /** 화면의 표가 서버와 달라졌을 때(이미 그 반) — 다시 찾기 */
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
  useEffect(() => {
    panelRef.current?.focus()
  }, [])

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
        <Button variant="secondary" size="teacher" onClick={onClose}>
          취소
        </Button>
      </div>
    </section>
  )
}
