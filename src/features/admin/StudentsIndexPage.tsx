import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { Link } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { Table, type Column } from '../../shared/ui/Table'
import { TextField } from '../../shared/ui/TextField'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { useSubmit } from '../../shared/useSubmit'
import { classesQuery, type AdminClass } from './adminApi'
import { useManager } from './useManager'
import { ACTION_TITLE, ADMIN_COPY } from './adminCopy'
import { bookLabel } from '../../shared/books'
import { classStatusLabel, studentStatusLabel } from './format'
import { StudentActionPanel, type StudentAction } from './StudentActionPanel'
import { searchStudents, STUDENT_SEARCH_LIMIT, type StudentSearchItem } from './studentsApi'
import { WithdrawnStudents } from './WithdrawnStudents'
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
              ? '반을 고르면 명단·추가·개인 코드 재발급. 퇴원한 학생은 학생 찾기나 퇴원생 목록에서'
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

/** 학원 전체 이름 찾기 + 퇴원 학생 되살리기·반 넣기 + 퇴원생 목록 열기. 찾기 결과는 쿼리 캐시가 아니라 이 화면 state(이름이 키가 되므로) */
function StudentSearch({ isAdmin }: { isAdmin: boolean }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState('')
  const [searched, setSearched] = useState<string | null>(null)
  const [results, setResults] = useState<StudentSearchItem[] | null>(null)
  const [action, setAction] = useState<StudentAction | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const [listOpen, setListOpen] = useState(false)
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
    <>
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
          {/* 목록은 관리자만(교사는 서버 403) */}
          {isAdmin && (
            <Button variant="secondary" size="teacher" onClick={() => setListOpen((open) => !open)}>
              {listOpen ? '퇴원생 목록 닫기' : '퇴원생 목록'}
            </Button>
          )}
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
          <StudentActionPanel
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
      {isAdmin && listOpen && (
        <WithdrawnStudents
          onChanged={() => {
            // 목록에서 처리한 학생이 위 찾기 결과·확인 칸에 옛 상태로 남지 않게
            setAction(null)
            setDone(null)
            void reload()
          }}
        />
      )}
    </>
  )
}
