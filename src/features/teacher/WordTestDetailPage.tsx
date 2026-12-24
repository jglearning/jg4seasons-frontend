import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'
import { levelProps } from '../../shared/level'
import { SECTION_LABEL } from '../../shared/wordTestHub'
import { StaffLoadState } from '../../shared/ui/StaffLoadState'
import { StatusPill } from '../../shared/ui/StatusPill'
import { Table, type Column } from '../../shared/ui/Table'
import { koreaTime } from './format'
import { teacherClassesQuery } from './teacherApi'
import styles from './Teacher.module.css'
import {
  wordTestDetailQuery,
  type TeacherWordTestDetail,
  type TeacherWordTestItem,
} from './wordTestApi'
import { resultLook, SELF_GRADED, statusLook } from './wordTestFormat'
import type { WordTestBackState } from './WordTestMatrix'

// 단어시험 제출 상세(#175, 1단계 시연용) — 왼쪽 답안지 사진(눌러서 새 탭으로 크게), 오른쪽 문항별 정답·읽은 글자·결과.
// 조회만(정정·검토 없음). 점수·결과는 서버 값 그대로. 문항 순서는 서버 순서(번호순) — 사진과 번호로 맞춰 본다.
// 1280은 두 칸, 좁으면(768) 사진이 위·문항이 아래
const PHOTO_URL_REFRESH_MS = 4 * 60_000

export function WordTestDetailPage() {
  const params = useParams()
  const classId = Number(params.id)
  const submissionId = Number(params.submissionId)
  const classes = useQuery(teacherClassesQuery)
  const detail = useQuery({
    ...wordTestDetailQuery(submissionId),
    // 사진 보기 주소는 5분 서명 — 화면에 머무는 동안 만료 전에 새 주소(새 탭 링크도 늘 유효, #225)
    refetchInterval: (query) => (query.state.data?.imageUrl ? PHOTO_URL_REFRESH_MS : false),
  })
  const klass = classes.data?.items.find((c) => c.id === classId)
  const data = detail.data
  const fromMatrix = matrixBack(useLocation().state, classId)

  return (
    <div {...levelProps(klass?.level.colorHex)}>
      {fromMatrix ? (
        // T-03 단어시험 탭에서 왔으면 같은 탭·영역·묶음으로(#229)
        <Link to={fromMatrix.to} className={styles.back}>
          ← {`${klass?.name ?? fromMatrix.classTitle} 단어 채점 현황`.trim()}
        </Link>
      ) : (
        <Link
          to={
            data
              ? `/teacher/classes/${classId}/lessons/${data.lessonCode}`
              : `/teacher/classes/${classId}`
          }
          className={styles.back}
        >
          ←{' '}
          {data ? `${data.lessonCode} 회차 상세` : klass ? `${klass.name} 청취 현황` : '청취 현황'}
        </Link>
      )}
      {data ? (
        <DetailBody
          data={data}
          reloadImage={async () => (await detail.refetch()).data?.imageUrl ?? null}
        />
      ) : (
        <StaffLoadState query={detail} />
      )}
    </div>
  )
}

/** 링크 state(WordTestBackState)에서 돌아갈 곳 — 이 반의 매트릭스 주소일 때만 믿는다(다른 반·바깥 주소는 무시) */
function matrixBack(
  state: unknown,
  classId: number,
): WordTestBackState['wordTestBack'] | undefined {
  const back = (state as Partial<WordTestBackState> | null)?.wordTestBack
  if (typeof back?.to !== 'string' || typeof back.classTitle !== 'string') return undefined
  return back.to.startsWith(`/teacher/classes/${classId}?`) ? back : undefined
}

function DetailBody({
  data,
  reloadImage,
}: {
  data: TeacherWordTestDetail
  reloadImage: () => Promise<string | null>
}) {
  const self = data.gradingMode === 'self'
  const graded = data.status === 'graded' && data.score !== null
  // 스스로 채점 결과는 "완료" 대신 "스스로 채점"(#221). 표시 전·AI 채점은 상태 그대로
  const look = self && graded ? SELF_GRADED : statusLook(data.status, data.gradingMode)
  const markNote = !self
    ? null
    : data.status === 'confirming'
      ? '학생 표시 전'
      : data.markEditCount !== null && data.markEditCount > 0
        ? `학생이 표시를 ${data.markEditCount}번 고침`
        : null
  return (
    <>
      <div className={styles.head}>
        <div>
          <h1 className={styles.title}>{data.student.name} 단어 채점</h1>
          <p className={styles.sub}>
            {data.lessonCode} · {SECTION_LABEL[data.section]} · {data.attemptNo}회째 ·{' '}
            {koreaTime(data.submittedAt)} 제출
          </p>
          {markNote !== null && <p className={styles.wordTestMarkNote}>{markNote}</p>}
        </div>
        <div className={styles.wordTestScore}>
          <StatusPill status={look.status}>{look.text}</StatusPill>
          {data.score !== null && (
            <span className={styles.wordTestScoreValue}>
              {data.score} / {data.total}
            </span>
          )}
        </div>
      </div>

      <div className={styles.wordTestDetail}>
        <Photo data={data} reload={reloadImage} />
        <div className={styles.wordTestItems}>
          <Items data={data} />
        </div>
      </div>
    </>
  )
}

/**
 * 답안지 사진. 못 불러오면 상세를 한 번 다시 받아 새 주소로 바꾸고(만료),
 * 그래도 안 되면 보관 기간 안내(지운 사진도 주소는 온다 — BE #132, #225)
 */
function Photo({
  data,
  reload,
}: {
  data: TeacherWordTestDetail
  reload: () => Promise<string | null>
}) {
  const [retried, setRetried] = useState(false)
  const [failed, setFailed] = useState(false)

  async function handleError(src: string) {
    if (retried) {
      setFailed(true)
      return
    }
    setRetried(true)
    const next = await reload()
    // 새 주소가 없거나 같은 주소면 img가 다시 불러오지 않으니 여기서 끝낸다
    if (next === null || next === src) setFailed(true)
  }

  // null = 사진 키가 없거나 보기 주소를 주지 않는 저장소(로컬). 보관 기간이 지나 지운 사진은 주소가 오고 열면 실패 → failed(#248)
  if (data.imageUrl === null || failed) {
    return (
      <div className={styles.wordTestPhotoEmpty}>
        <p className={styles.muted}>
          {failed
            ? '답안지 사진을 불러올 수 없습니다. 보관 기간이 지났을 수 있습니다.'
            : '볼 수 있는 답안지 사진이 없습니다.'}
        </p>
      </div>
    )
  }
  const src = data.imageUrl
  return (
    <figure className={styles.wordTestPhoto}>
      {/* 서명 주소라 새 탭에서 브라우저 그대로 크게 본다(확대 창 없이) */}
      <a href={src} target="_blank" rel="noopener noreferrer">
        <img
          src={src}
          alt={`${data.student.name} 답안지 사진, 새 탭에서 크게 보기`}
          onError={() => void handleError(src)}
        />
      </a>
      <figcaption className={styles.muted}>사진을 누르면 새 탭에서 크게 볼 수 있습니다.</figcaption>
    </figure>
  )
}

function Items({ data }: { data: TeacherWordTestDetail }) {
  // 정답만 보기(#252, BE #163): 학생이 책에 채점해 앱에는 점수·칸별 결과가 없다 — 사진만
  if (data.gradingMode === 'view' || data.status === 'submitted') {
    return <p className={styles.notice}>정답만 보기 방식이라 칸별 결과가 없습니다.</p>
  }
  if (data.gradingMode === 'self') return <SelfItems data={data} />
  if (data.status !== 'graded' || data.score === null) {
    return <p className={styles.notice}>{NOT_GRADED[data.status] ?? NOT_GRADED.confirming}</p>
  }
  const items = data.items ?? []
  // 판단 못 함(unclear)과 모르는 결과 값 — 표에서 "확인 필요"로 보이는 문항 수(표시용)
  const unclear = items.filter(
    (item) => item.result !== 'correct' && item.result !== 'wrong' && item.result !== 'blank',
  ).length
  const columns: Column<TeacherWordTestItem>[] = [
    { key: 'no', header: '번호', numeric: true, cell: (r) => r.no },
    { key: 'prompt', header: '뜻', cell: (r) => r.prompt },
    { key: 'answer', header: '정답', cell: (r) => <span lang="en">{r.answer}</span> },
    {
      key: 'written',
      header: '읽은 글자',
      cell: (r) =>
        r.written === '' ? (
          <span className={styles.muted}>(빈칸)</span>
        ) : (
          <span lang="en">{r.written}</span>
        ),
    },
    {
      key: 'result',
      header: '결과',
      cell: (r) => {
        const look = resultLook(r.result)
        return <StatusPill status={look.status}>{look.text}</StatusPill>
      },
    },
  ]
  return (
    <>
      {unclear > 0 && (
        <p className={styles.notice}>
          확인 필요 {unclear}문항은 글자가 흐려 채점하지 못했습니다. 사진을 보고 판단해 주세요.
        </p>
      )}
      <Table
        caption="문항별 정답과 읽은 글자"
        columns={columns}
        rows={items}
        rowKey={(r) => r.no}
        empty="문항이 없습니다"
      />
    </>
  )
}

/** 문제 칸 머리 — A 문제는 영어 단어, B·D는 우리말 뜻·문제. C는 문제 글이 없어 칸을 뺀다(#221) */
const PROMPT_HEADER: Partial<Record<TeacherWordTestDetail['section'], string>> = {
  A: '단어',
  B: '뜻',
  D: '문제',
}

// 스스로 채점 제출(#221) — 번호 / 문제 / 정답 / 학생 표시. 문항은 graded일 때만 온다(표시 전이면 안내만).
// 학생 표시는 서버 result 그대로(correct·wrong). 읽은 글자 칸·확인 필요 안내는 없다
function SelfItems({ data }: { data: TeacherWordTestDetail }) {
  if (data.status !== 'graded' || data.items === undefined) {
    return (
      <p className={styles.notice}>
        {data.status === 'confirming'
          ? '학생이 아직 틀린 번호를 표시하지 않았습니다.'
          : (NOT_GRADED[data.status] ?? NOT_GRADED.confirming)}
      </p>
    )
  }
  // A는 정답이 우리말, 나머지는 영어
  const answerLang = data.section === 'A' ? undefined : 'en'
  const promptLang = data.section === 'A' ? 'en' : undefined
  const promptHeader = PROMPT_HEADER[data.section]
  const columns: Column<TeacherWordTestItem>[] = [
    { key: 'no', header: '번호', numeric: true, cell: (r) => r.no },
    ...(promptHeader === undefined
      ? []
      : [
          {
            key: 'prompt',
            header: promptHeader,
            cell: (r: TeacherWordTestItem) => <span lang={promptLang}>{r.prompt}</span>,
          },
        ]),
    { key: 'answer', header: '정답', cell: (r) => <span lang={answerLang}>{r.answer}</span> },
    {
      key: 'mark',
      header: '학생 표시',
      cell: (r) => {
        const look = resultLook(r.result)
        return <StatusPill status={look.status}>{look.text}</StatusPill>
      },
    },
  ]
  return (
    <Table
      caption="문항별 정답과 학생 표시"
      columns={columns}
      rows={data.items}
      rowKey={(r) => r.no}
      empty="문항이 없습니다"
    />
  )
}

const NOT_GRADED: Partial<Record<string, string>> = {
  pending: '아직 채점하고 있습니다. 잠시 뒤에 다시 확인해 주세요.',
  grading: '아직 채점하고 있습니다. 잠시 뒤에 다시 확인해 주세요.',
  failed: '사진을 채점하지 못했습니다. 학생이 다시 찍어 올려야 합니다.',
  confirming: '채점 결과를 확인하고 있습니다.',
  graded: '채점은 끝났지만 점수를 받지 못했습니다.',
}
