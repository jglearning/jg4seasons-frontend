import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type SubmitEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Button } from '../../shared/ui/Button'
import { RadioGroup, type RadioOption } from '../../shared/ui/RadioGroup'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { Table, type Column } from '../../shared/ui/Table'
import { useSubmit } from '../../shared/useSubmit'
import {
  academyQuery,
  setWordTestSettings,
  wordTestSettingsQuery,
  type WordTestClass,
  type WordTestGrading,
  type WordTestSettings,
} from './systemApi'
import { classStatusLabel, WORD_TEST_COPY, wordTestSummary } from './systemCopy'
import styles from './System.module.css'

// O-05 학원 단어시험 설정(#231) — 켜기·채점 방식·쓰는 반을 PUT 한 번으로. 확인 창 없음.
// 꺼짐이면 방식·반을 잠그고 서버의 지난 방식과 그중 운영 중인 반을 보낸다(다시 켜면 그 설정이 남는다).
// 반은 운영 중인 반만 고르고, 순서는 서버 그대로. classIds null(학원 전체 — 예전 설정)은 안내만 하고
// 켜 둔 채 저장하려면 반을 고르게 한다(끄면 빈 목록). 저장 뒤에는 응답으로 다시 그린다
const GRADING_OPTIONS: RadioOption<WordTestGrading>[] = [
  { value: 'self', label: '스스로 채점', description: '학생이 정답을 보고 틀린 번호를 표시합니다' },
  { value: 'ai', label: 'AI 채점', description: '올린 사진을 AI가 읽어 채점합니다' },
  // #252, BE #163 — 학생이 책에 채점하고 앱에는 점수가 없다
  { value: 'view', label: '정답만 보기', description: '사진을 올리면 정답만 보여 줍니다' },
]

export function WordTestSettingsPage() {
  const id = Number(useParams().id)
  const detail = useQuery(academyQuery(id))
  const settings = useQuery(wordTestSettingsQuery(id))
  const name = detail.data?.academy.name

  return (
    <>
      <Link to={`/system/academies/${id}`} className={styles.back}>
        ← {name ?? '학원 상세'}
      </Link>
      {name !== undefined && settings.data ? (
        <WordTestForm key={id} id={id} academyName={name} settings={settings.data} />
      ) : (
        <StaffLoadState query={detail.isError ? detail : settings} />
      )}
    </>
  )
}

const isActive = (c: WordTestClass) => c.status === 'active'

/** 서버 값에서 체크 상태 — 운영 중인 반만(null이면 비움) */
function activeIds(settings: WordTestSettings): number[] {
  const ids = settings.classIds ?? []
  return settings.classes.filter((c) => isActive(c) && ids.includes(c.id)).map((c) => c.id)
}

function WordTestForm({
  id,
  academyName,
  settings,
}: {
  id: number
  academyName: string
  settings: WordTestSettings
}) {
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(settings.enabled)
  const [grading, setGrading] = useState(settings.grading)
  const [selected, setSelected] = useState(() => activeIds(settings))
  const [missing, setMissing] = useState(false)
  const [saved, setSaved] = useState(false)
  const submit = useSubmit(WORD_TEST_COPY)
  const formRef = useRef<HTMLFormElement>(null)

  // 서버 오류 뒤 포커스는 저장 버튼(보내는 동안 비활성화되어 포커스가 body로 빠진다)
  useEffect(() => {
    if (submit.error === null) return
    formRef.current?.querySelector<HTMLElement>('button[type="submit"]')?.focus()
  }, [submit.error])

  const firstClassBox = () =>
    formRef.current?.querySelector<HTMLInputElement>('input[data-class]:not(:disabled)')

  function touched() {
    setSaved(false)
    submit.reset()
  }

  function toggleEnabled(next: boolean) {
    setEnabled(next)
    // 끄면 고치던 방식·반을 서버 값으로 — 끈 채로 보내는 값도 서버 값이다
    if (!next) {
      setGrading(settings.grading)
      setSelected(activeIds(settings))
      setMissing(false)
    }
    touched()
  }

  function toggleClass(classId: number, on: boolean) {
    // 체크 순서와 상관없이 서버 순서로 보낸다
    const next = settings.classes
      .map((c) => c.id)
      .filter((cid) => (cid === classId ? on : selected.includes(cid)))
    setSelected(next)
    if (next.length > 0) setMissing(false)
    touched()
  }

  async function onSubmit(event: SubmitEvent) {
    event.preventDefault()
    if (submit.pending) return
    if (enabled && selected.length === 0) {
      setMissing(true)
      setSaved(false)
      firstClassBox()?.focus()
      return
    }
    // 꺼짐이면 selected는 끌 때 되돌린 서버 값의 운영 중인 반이다 — 서버 classIds를 그대로 보내지 않는다
    // (null은 PUT 400, 다른 학원 반 id가 섞여 있으면 404 — BE #143)
    const body = { enabled, grading: enabled ? grading : settings.grading, classIds: selected }
    // 값을 안 바꾸고 다시 저장할 때 지난 "저장했습니다"가 이번 결과처럼 남지 않게
    setSaved(false)
    const result = await submit.run(() => setWordTestSettings(id, body))
    if (result === undefined) return
    queryClient.setQueryData(wordTestSettingsQuery(id).queryKey, result)
    setEnabled(result.enabled)
    setGrading(result.grading)
    setSelected(activeIds(result))
    setSaved(true)
  }

  // 지금 설정에 든 운영 중이 아닌 반(종강·보관·목록에 없는 반) — 저장하면 빠진다
  const dropped = (settings.classIds ?? []).filter(
    (cid) => !settings.classes.some((c) => c.id === cid && isActive(c)),
  ).length
  const activeCount = settings.classes.filter(isActive).length

  const columns: Column<WordTestClass>[] = [
    {
      key: 'select',
      header: <span className={styles.srOnly}>선택</span>,
      cell: (c) => (
        <input
          type="checkbox"
          className={styles.rowCheck}
          data-class=""
          aria-label={`${c.name} 선택`}
          checked={selected.includes(c.id)}
          onChange={(e) => toggleClass(c.id, e.target.checked)}
          disabled={!enabled || !isActive(c)}
          aria-invalid={missing || undefined}
          aria-describedby={missing ? 'word-test-classes-error' : undefined}
        />
      ),
    },
    { key: 'name', header: '반', cell: (c) => c.name },
    {
      key: 'status',
      header: '상태',
      cell: (c) =>
        isActive(c) ? (
          classStatusLabel(c.status)
        ) : (
          <span className={styles.muted}>{classStatusLabel(c.status)}</span>
        ),
    },
    { key: 'students', header: '학생 수', cell: (c) => `${c.studentCount}명` },
  ]

  const error = submit.formError([])

  return (
    <>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>단어 채점 설정</h1>
          <p className={styles.sub}>
            {academyName} · {wordTestSummary(settings)}
          </p>
        </div>
      </div>
      <p className={styles.panel}>
        켜 둔 반 학생에게만 채점 탭이 보입니다. 꺼 두면 모든 반에서 보이지 않습니다.
      </p>
      {settings.enabled && settings.classIds === null && (
        <p className={styles.notice}>
          지금은 학원 전체 반에 열려 있습니다. 저장하려면 쓸 반을 고르세요.
        </p>
      )}

      <form ref={formRef} className={styles.wideForm} onSubmit={onSubmit} noValidate>
        <div>
          <label className={styles.check}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => toggleEnabled(e.target.checked)}
            />
            단어 채점 켜기
          </label>
          {!enabled && (
            <p className={styles.note}>꺼져 있는 동안 채점 방식과 반은 바꿀 수 없습니다</p>
          )}
        </div>

        <div>
          <RadioGroup
            legend="채점 방식"
            options={GRADING_OPTIONS}
            value={grading}
            onChange={(next) => {
              setGrading(next)
              touched()
            }}
            disabled={!enabled}
          />
          {/* 서버는 이미 낸 제출을 그때 방식으로 둔다(BE #143) */}
          <p className={styles.note}>채점 방식을 바꾸면 새로 올리는 사진부터 적용됩니다</p>
        </div>

        <section aria-labelledby="word-test-classes-title">
          <h2 id="word-test-classes-title" className={styles.sectionTitle}>
            쓰는 반<span className={styles.tag}>운영 중 반 {activeCount}개</span>
          </h2>
          {dropped > 0 && (
            <p className={styles.notice}>운영 중이 아닌 반 {dropped}개는 저장하면 빠집니다</p>
          )}
          <div className={styles.classTable}>
            <Table
              caption="쓰는 반"
              columns={columns}
              rows={settings.classes}
              rowKey={(c) => c.id}
              empty="반 없음"
            />
          </div>
          {missing && (
            <p id="word-test-classes-error" className={styles.classError} role="alert">
              반을 하나 이상 고르세요
            </p>
          )}
        </section>

        {error && (
          <p className={styles.formError} role="alert">
            {error}
          </p>
        )}
        <div className={styles.actions}>
          <Button type="submit" size="teacher" disabled={submit.pending}>
            저장
          </Button>
          <p className={styles.done} role="status">
            {saved ? '저장했습니다' : undefined}
          </p>
        </div>
      </form>
    </>
  )
}
