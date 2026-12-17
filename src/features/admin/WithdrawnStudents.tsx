import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Button } from '../../shared/ui/Button'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { Table, type Column } from '../../shared/ui/Table'
import { ACTION_TITLE } from './adminCopy'
import { koreaDateTime } from './format'
import { StudentActionPanel, type StudentAction } from './StudentActionPanel'
import { withdrawnQuery, WITHDRAWN_PAGE_SIZE, type WithdrawnStudent } from './studentsApi'
import styles from './Admin.module.css'

/**
 * A-02 퇴원생 목록(ADM-06, BE #167) — 관리자만. 되살리면 그 학생이 목록에서 빠지므로
 * 같은 칸을 바로 반 넣기로 바꾼다(이름을 다시 찾지 않게). onChanged는 목록·찾기 결과를 서버 값으로 다시 받는다
 */
export function WithdrawnStudents({ onChanged }: { onChanged: () => void }) {
  const [page, setPage] = useState(0)
  const list = useQuery({ ...withdrawnQuery(page), placeholderData: keepPreviousData })
  const [action, setAction] = useState<(StudentAction & { intro?: string }) | null>(null)
  const [done, setDone] = useState<string | null>(null)

  // 열기 버튼·쪽 버튼은 목록 밖이나 아래에 있다 — 제목으로 포커스를 옮겨 목록 처음이 보이게(#259와 같은 방식)
  const titleRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    titleRef.current?.focus()
  }, [])
  const doneRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (done !== null) doneRef.current?.focus()
  }, [done])

  const total = list.data?.total
  const lastPage = Math.max(0, Math.ceil((total ?? 0) / WITHDRAWN_PAGE_SIZE) - 1)
  // 마지막 쪽의 마지막 학생을 되살리면 그 쪽이 없어진다 → 남은 마지막 쪽으로. 방금 받은 값일 때만 판단
  if (total !== undefined && !list.isFetching && !list.isError && page > lastPage) setPage(lastPage)

  function goTo(next: number) {
    setPage(next)
    setAction(null)
    setDone(null)
    titleRef.current?.focus()
  }

  const unknown = <span className={styles.muted}>모름</span>
  const columns: Column<WithdrawnStudent>[] = [
    { key: 'name', header: '이름', cell: (s) => s.name },
    { key: 'school', header: '학교', cell: (s) => s.school ?? '' },
    { key: 'grade', header: '학년', cell: (s) => s.grade ?? '' },
    {
      key: 'withdrawnAt',
      header: '퇴원 시각',
      cell: (s) => (s.withdrawnAt === null ? unknown : koreaDateTime(s.withdrawnAt)),
    },
    { key: 'withdrawnBy', header: '퇴원시킨 사람', cell: (s) => s.withdrawnBy?.name ?? unknown },
    {
      key: 'actions',
      header: '관리',
      cell: (s) => (
        <Button
          variant="secondary"
          size="teacher"
          aria-label={`${s.name} ${ACTION_TITLE.restore}`}
          onClick={() => {
            setAction({ kind: 'restore', student: { id: s.id, name: s.name } })
            setDone(null)
          }}
        >
          {ACTION_TITLE.restore}
        </Button>
      ),
    },
  ]

  return (
    <section className={styles.searchSection} aria-labelledby="withdrawn-title">
      <h2 id="withdrawn-title" ref={titleRef} tabIndex={-1} className={styles.sectionTitle}>
        {total === undefined ? '퇴원생' : `퇴원생 ${total}명`}
      </h2>

      {done && (
        <p ref={doneRef} tabIndex={-1} className={styles.done} role="status">
          {done}
        </p>
      )}

      {action && (
        <StudentActionPanel
          key={`${action.kind}-${action.student.id}`}
          action={action}
          intro={action.intro}
          onClose={() => {
            setAction(null)
            // 이미 되살린 뒤의 취소 — 목록에서는 빠졌으니 어디서 이어 하는지 알린다
            if (action.kind === 'place')
              setDone(`${action.student.name} 되살림. 반은 학생 찾기에서 넣을 수 있습니다`)
          }}
          onStale={onChanged}
          onDone={(message) => {
            if (action.kind === 'restore') {
              setAction({
                kind: 'place',
                student: action.student,
                intro: '되살렸습니다. 이어서 넣을 반을 고르세요',
              })
            } else {
              setAction(null)
              setDone(message)
            }
            onChanged()
          }}
        />
      )}

      {list.data ? (
        <Table
          caption="퇴원생 목록"
          columns={columns}
          rows={list.data.items}
          rowKey={(s) => s.id}
          empty={page > 0 ? '불러오는 중' : '퇴원한 학생 없음'}
        />
      ) : (
        <StaffLoadState query={list} />
      )}

      {(page > 0 || lastPage > 0) && (
        <div className={styles.pager} role="group" aria-label="퇴원생 목록 쪽 이동">
          <Button
            variant="secondary"
            size="teacher"
            disabled={page === 0}
            onClick={() => goTo(page - 1)}
          >
            이전
          </Button>
          {total !== undefined && (
            <span>
              {page + 1} / {lastPage + 1}
            </span>
          )}
          <Button
            variant="secondary"
            size="teacher"
            disabled={list.isPlaceholderData || page >= lastPage}
            onClick={() => goTo(page + 1)}
          >
            다음
          </Button>
        </div>
      )}
    </section>
  )
}
