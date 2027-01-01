import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useParams } from 'react-router'
import { ApiError } from '../../api/errors'
import { Button, ButtonLink } from '../../shared/ui/Button'
import { SelectField } from '../../shared/ui/SelectField'
import { TextField } from '../../shared/ui/TextField'
import { Table, type Column } from '../../shared/ui/Table'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { classesQuery, classOptionsQuery, classQuery, type AdminClass } from './adminApi'
import { useManager } from './useManager'
import { ADMIN_COPY } from './adminCopy'
import { CodeCards } from '../../shared/ui/CodeCards'
import { CodeCardsAction } from '../../shared/ui/CodeCardsDialog'
import { koreaShortDateTime, studentStatusLabel } from './format'
import {
  classPersonalCodes,
  moveStudent,
  regenerateChosenPersonalCode,
  regeneratePersonalCodes,
  setStudentStatus,
  studentsQuery,
  type AdminStudent,
  type PersonalCodeItem,
} from './studentsApi'
import { useSubmit } from '../../shared/useSubmit'
import { usePanelFocus } from './usePanelFocus'
import { StudentEditPanel } from './StudentEditPanel'
import styles from './Admin.module.css'

// A-02 학생 명단(03 §5.2): 명단 표, 반 카드 보기·인쇄(재발급 없이 지금 번호, BE #158), 여러 명 개인 코드 재발급
// (AUTH-05 묶음 — 카드·명단 유출 대응용), 정보 수정(이름·학교·학년, #306)·반 이동·퇴원(ADM-06 최소).
// 명단은 지금 이 반 학생만 온다(BE #30) — 퇴원하면 명단에서 빠진다. 되살리기는 학생 관리 첫 화면의 학생 찾기(ADM-05).
// 확인창 대신 화면 안에서 한 번 더 누른다(A-01 가입 코드 재발급과 같은 방식).
// 교사도 담당 반 명단을 본다(TCH-11) — 끝난 반의 카드·학생 추가·재발급은 서버가 404라 숨긴다
export function StudentsPage() {
  const classId = Number(useParams().id)
  const klass = useQuery(classQuery(classId))
  const roster = useQuery(studentsQuery(classId))

  return (
    <>
      <Link to={`/admin/classes/${classId}`} className={styles.back}>
        ← {klass.data?.name ?? '반 상세'}
      </Link>
      {klass.data && roster.data ? (
        <Roster klass={klass.data} students={roster.data.items} />
      ) : (
        <StaffLoadState query={klass.isError ? klass : roster} />
      )}
    </>
  )
}

type PanelAction = { kind: 'move' | 'withdraw'; student: AdminStudent }
type RowAction = PanelAction | { kind: 'edit'; student: AdminStudent }

function Roster({ klass, students }: { klass: AdminClass; students: AdminStudent[] }) {
  const queryClient = useQueryClient()
  const [selected, setSelected] = useState<number[]>([])
  const [confirming, setConfirming] = useState(false)
  const [issued, setIssued] = useState<PersonalCodeItem[] | null>(null)
  const [action, setAction] = useState<RowAction | null>(null)
  const [done, setDone] = useState<string | null>(null)
  const regen = useSubmit(ADMIN_COPY)
  const { isAdmin } = useManager()
  // 평문 개인 코드가 나가는 것(카드·학생 추가·재발급) — 교사는 진행 중 담당 반만(BE #165)
  const codesAllowed = isAdmin || klass.status === 'active'
  // 알림은 명단 표 위에 뜬다 — 아래쪽 행에서 처리하면 화면 밖이라 반응이 없어 보였다(#259). 포커스로 그 자리까지 스크롤
  const doneRef = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    if (done !== null) doneRef.current?.focus()
  }, [done])

  const active = students.filter((s) => s.status === 'active')
  // 퇴원했거나 다른 반으로 간 학생은 선택에서 뺀다
  const selectedActive = selected.filter((id) => active.some((s) => s.id === id))

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: ['admin'] })
  }

  function toggle(id: number, on: boolean) {
    setSelected((before) => (on ? [...before, id] : before.filter((x) => x !== id)))
    // 확인 중 선택이 바뀌면 번호 칸이 새로 뜬다(RegenConfirm의 key) — 앞 선택의 칸 오류도 지운다
    regen.reset()
  }

  // 번호를 정할 수 있는 것은 한 명일 때뿐 — 한 명 재발급(4.8)만 번호를 받는다(여러 명 5.3은 늘 무작위)
  const only =
    selectedActive.length === 1 ? active.find((s) => s.id === selectedActive[0]) : undefined

  async function regenerate(chosen: string) {
    // 번호 칸에 보일 오류(이미 쓰는 번호·형식)면 확인 칸을 닫지 않는다 — 서버는 아무것도 바꾸지 않았고 번호만 고치면 된다
    let codeRejected = false
    const items = await regen.run(async (): Promise<PersonalCodeItem[]> => {
      if (only === undefined || chosen === '')
        return regeneratePersonalCodes(klass.id, selectedActive)
      try {
        const personalCode = await regenerateChosenPersonalCode(only.id, chosen)
        return [{ id: only.id, name: only.name, personalCode }]
      } catch (reason) {
        codeRejected =
          reason instanceof ApiError &&
          (reason.code === 'PERSONAL_CODE_TAKEN' ||
            reason.fieldErrors.some((e) => e.field === 'personalCode'))
        throw reason
      }
    })
    if (!codeRejected) setConfirming(false)
    if (items === undefined) return
    setIssued(items)
    setSelected([])
    setDone(null)
    refresh()
  }

  // 번호 칸에 보인 오류는 확인 칸 아래에 다시 적지 않는다
  const regenError = regen.formError(['personalCode'], CODE_FIELD_CODES)

  function openAction(next: RowAction) {
    setAction(next)
    setDone(null)
  }

  const columns: Column<AdminStudent>[] = [
    {
      key: 'select',
      header: '선택',
      cell: (s) =>
        codesAllowed && s.status === 'active' ? (
          <input
            type="checkbox"
            className={styles.rowCheck}
            aria-label={`${s.name} 선택`}
            checked={selectedActive.includes(s.id)}
            onChange={(e) => toggle(s.id, e.target.checked)}
          />
        ) : null,
    },
    { key: 'name', header: '이름', cell: (s) => s.name },
    { key: 'school', header: '학교', cell: (s) => s.school ?? '' },
    { key: 'grade', header: '학년', cell: (s) => s.grade ?? '' },
    {
      key: 'issued',
      header: '코드 발급',
      cell: (s) => (s.codeIssuedAt ? koreaShortDateTime(s.codeIssuedAt) : '없음'),
    },
    {
      key: 'login',
      header: '최근 접속',
      cell: (s) => (s.lastLoginAt ? koreaShortDateTime(s.lastLoginAt) : '없음'),
    },
    { key: 'status', header: '상태', cell: (s) => studentStatusLabel(s.status) },
    {
      key: 'actions',
      header: '관리',
      cell: (s) =>
        s.status === 'active' ? (
          <div className={styles.rowActions}>
            <Button
              variant="secondary"
              size="teacher"
              aria-label={`${s.name} 정보 수정`}
              onClick={() => openAction({ kind: 'edit', student: s })}
            >
              정보 수정
            </Button>
            <Button
              variant="secondary"
              size="teacher"
              aria-label={`${s.name} 반 이동`}
              onClick={() => openAction({ kind: 'move', student: s })}
            >
              반 이동
            </Button>
            <Button
              variant="secondary"
              size="teacher"
              aria-label={`${s.name} 퇴원`}
              onClick={() => openAction({ kind: 'withdraw', student: s })}
            >
              퇴원
            </Button>
          </div>
        ) : null,
    },
  ]

  return (
    <>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{klass.name} 학생 명단</h1>
          <p className={styles.sub}>재원 {active.length}명</p>
        </div>
        {codesAllowed && (
          <div className={styles.headActions}>
            <CodeCardsAction
              classId={klass.id}
              klass={klass}
              load={() => classPersonalCodes(klass.id)}
              copy={ADMIN_COPY}
              onOpen={() => {
                setIssued(null)
                setDone(null)
              }}
              // 관리자는 한 명 재발급 화면이 없다 — 창을 닫고 그 학생을 골라 둔다(재발급은 아래 확인을 거쳐)
              missingAction={(s, close) => (
                <Button
                  variant="secondary"
                  size="teacher"
                  aria-label={`${s.name} 재발급하러 명단에서 선택`}
                  onClick={() => {
                    close()
                    setSelected([s.id])
                    setConfirming(false)
                  }}
                >
                  명단에서 선택
                </Button>
              )}
            />
            <ButtonLink
              to={`/admin/classes/${klass.id}/students/new`}
              size="teacher"
              className={styles.headAdd}
            >
              학생 추가
            </ButtonLink>
          </div>
        )}
      </div>

      {issued && (
        <CodeCards title={`재발급 결과 ${issued.length}명`} klass={klass} items={issued} />
      )}

      {done && (
        <p ref={doneRef} tabIndex={-1} className={styles.done} role="status">
          {done}
        </p>
      )}

      {action?.kind === 'edit' && (
        <StudentEditPanel
          key={`edit-${action.student.id}`}
          student={action.student}
          onClose={() => setAction(null)}
          onStale={refresh}
          onDone={(message) => {
            setIssued(null)
            setAction(null)
            setDone(message)
            refresh()
            // 이름·학교는 교사 화면(매트릭스·학생 상세·회차 상세) 응답에도 들어 있다
            void queryClient.invalidateQueries({ queryKey: ['teacher'] })
          }}
        />
      )}
      {action && action.kind !== 'edit' && (
        <ActionPanel
          key={`${action.kind}-${action.student.id}`}
          action={action}
          klass={klass}
          onClose={() => setAction(null)}
          onDone={(message) => {
            // 결과 상자는 닫기 버튼 없이, 명단에서 다른 처리가 끝나면 사라진다(인쇄 전에 실수로 닫지 않게 — 11/8)
            setIssued(null)
            setAction(null)
            setDone(message)
            refresh()
          }}
        />
      )}

      {codesAllowed && (
        <div className={styles.toolbar} role="group" aria-label="선택한 학생">
          <span>선택 {selectedActive.length}명</span>
          {/* 재발급 확인 중에는 숨긴다 — 확인 문구와 "N명 재발급"만 남긴다(11/8 와이어프레임) */}
          {!confirming && (
            <Button
              variant="secondary"
              size="teacher"
              onClick={() =>
                setSelected(selectedActive.length === active.length ? [] : active.map((s) => s.id))
              }
              disabled={active.length === 0}
            >
              {selectedActive.length === active.length && active.length > 0
                ? '선택 해제'
                : '재원 전체 선택'}
            </Button>
          )}
          {!confirming && (
            <Button
              variant="secondary"
              size="teacher"
              onClick={() => {
                regen.reset()
                setConfirming(true)
              }}
              disabled={selectedActive.length === 0}
            >
              개인 코드 재발급(유출 대응)
            </Button>
          )}
        </div>
      )}
      {codesAllowed && confirming && (
        <RegenConfirm
          // 선택이 바뀌면 새로 띄운다 — 적어 둔 번호가 다른 학생에게 가지 않게
          key={selectedActive.join(',')}
          count={selectedActive.length}
          single={only !== undefined}
          pending={regen.pending}
          codeError={regen.fieldError('personalCode', CODE_FIELD_CODES)}
          onConfirm={(chosen) => void regenerate(chosen)}
          onCancel={() => {
            regen.reset()
            setConfirming(false)
          }}
        />
      )}
      {regenError && (
        <p className={styles.formError} role="alert">
          {regenError}
        </p>
      )}

      <Table
        caption="학생 명단"
        columns={columns}
        rows={students}
        rowKey={(s) => s.id}
        empty="등록한 학생 없음"
      />
    </>
  )
}

/** 번호 칸 옆에 보일 code — 그 밖의 오류는 확인 칸 아래에 */
const CODE_FIELD_CODES = ['PERSONAL_CODE_TAKEN']

/**
 * 개인 코드 재발급 확인. 한 명이면 번호를 정할 수 있다(비우면 자동 발급) — 여러 명은 늘 자동 발급이라
 * 누르기 전에 알린다(#282). 적은 번호는 이 칸의 지역 state에만 두고, 선택이 바뀌거나 취소하면 칸과 함께 사라진다
 */
function RegenConfirm({
  count,
  single,
  pending,
  codeError,
  onConfirm,
  onCancel,
}: {
  count: number
  single: boolean
  pending: boolean
  codeError: ReactNode
  onConfirm: (chosen: string) => void
  onCancel: () => void
}) {
  const [chosen, setChosen] = useState('')
  return (
    <div className={styles.panel} role="group" aria-label="개인 코드 재발급 확인">
      {single ? (
        <>
          <p className={styles.notice}>재발급하면 지금 개인 코드로는 들어갈 수 없습니다</p>
          <TextField
            size="teacher"
            label="새 개인 코드(선택)"
            hint="숫자 4자리. 비우면 자동 발급"
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            inputMode="numeric"
            maxLength={4}
            autoComplete="off"
            error={codeError}
          />
        </>
      ) : (
        <>
          <p className={styles.notice}>
            카드를 잃어버렸거나 명단이 유출됐을 때만. 옛 코드로 들어온 기기는 로그아웃됨
          </p>
          <p className={styles.muted}>
            여러 명은 번호를 정할 수 없고 모두 자동 발급됩니다. 번호를 정하려면 한 명만 선택하세요
          </p>
        </>
      )}
      <div className={styles.actions}>
        <Button
          size="teacher"
          onClick={() => onConfirm(single ? chosen : '')}
          disabled={pending || count === 0}
        >
          {pending ? '재발급 중' : `${count}명 재발급`}
        </Button>
        <Button variant="secondary" size="teacher" onClick={onCancel}>
          취소
        </Button>
      </div>
    </div>
  )
}

const ACTION_TITLE = { move: '반 이동', withdraw: '퇴원' } as const

/** 한 학생의 반 이동·퇴원 확인 칸 */
function ActionPanel({
  action,
  klass,
  onClose,
  onDone,
}: {
  action: PanelAction
  klass: AdminClass
  onClose: () => void
  onDone: (message: string) => void
}) {
  const { kind, student } = action
  const { isAdmin } = useManager()
  // 옮길 곳은 학원의 진행 중 반 전체(BE #165 고르기 목록). 교사의 classesQuery는 담당 반만이라 "내 반인가"를 가르는 데만
  const options = useQuery({ ...classOptionsQuery, enabled: kind === 'move' })
  const mine = useQuery({ ...classesQuery, enabled: kind === 'move' && !isAdmin })
  const targets = (options.data?.items ?? []).filter((c) => c.id !== klass.id)
  const [toClassId, setToClassId] = useState('')
  const submit = useSubmit(ADMIN_COPY)
  const { panelRef, returnFocus } = usePanelFocus()

  function cancel() {
    onClose()
    returnFocus()
  }

  async function confirm() {
    if (kind === 'move') {
      const target = targets.find((c) => String(c.id) === toClassId)
      if (!target) return
      const moved = await submit.run(() => moveStudent(student.id, target.id))
      if (moved !== undefined) onDone(`${student.name} → ${target.name} 이동함`)
      return
    }
    const updated = await submit.run(() => setStudentStatus(student.id, 'inactive'))
    if (updated !== undefined) onDone(`${student.name} 퇴원 처리함`)
  }

  const title = `${student.name} ${ACTION_TITLE[kind]}`
  const generalError = submit.formError(['toClassId'])
  // 교사가 담당 아닌 반으로 옮기면 그 뒤 이 학생은 404(BE #165)
  const leavingMine =
    !isAdmin &&
    toClassId !== '' &&
    mine.data !== undefined &&
    !mine.data.items.some((c) => String(c.id) === toClassId)
  return (
    <section ref={panelRef} tabIndex={-1} className={styles.panel} aria-label={title}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      {kind === 'move' && (
        <SelectField
          label="옮길 반"
          options={[
            { value: '', label: options.data ? '반 고르기' : '반 목록 불러오는 중' },
            ...targets.map((c) => ({ value: String(c.id), label: c.name })),
          ]}
          value={toClassId}
          onChange={(e) => setToClassId(e.target.value)}
          error={submit.fieldError('toClassId')}
        />
      )}
      {kind === 'withdraw' && (
        <p className={styles.notice}>
          {isAdmin
            ? '퇴원하면 명단에서 빠지고 이 학생은 들어올 수 없음(듣기 기록은 남음). 되돌리려면 학생 관리의 학생 찾기에서 관리자가 되살리고 반에 다시 넣어야 함'
            : '퇴원하면 이 학생은 들어올 수 없고 내 목록에서 사라짐(듣기 기록은 남음). 다른 반에도 있으면 그 반에서도 빠짐. 되돌리려면 관리자에게 요청해야 함'}
        </p>
      )}
      {kind === 'move' && <p className={styles.muted}>옮긴 뒤에는 옮긴 반 가입 코드로 들어옴</p>}
      {leavingMine && (
        <p className={styles.notice} role="status">
          내 반이 아니라 옮긴 뒤에는 이 학생을 다시 옮길 수 없음. 되돌리려면 그 반 담당 교사나
          관리자에게 요청해야 함
        </p>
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
          disabled={submit.pending || (kind === 'move' && toClassId === '')}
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
