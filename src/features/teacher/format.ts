import type { MatrixCell, MatrixSession, SessionItem } from './teacherApi'
import type { Status } from '../../shared/ui/StatusPill'
import { lessonCircleNo, lessonNoLabel, voiceLabel } from '../../shared/lessonLabel'

// 교사 화면 글자. 날짜·상태는 서버 값을 글자로만 바꾼다(열림·밀림·완료를 판단하지 않음).
// 학원 날짜 "12/19 (토)"는 shared/dates.ts(관리자·운영자 화면과 같이 씀)

/** T-03 매트릭스 묶음 하나 = 진도표 seq 8개 */
export const GROUP_SIZE = 8

export type MatrixGroup = {
  /** 묶음 번호 1..n */
  id: number
  /**
   * 탭 이름 — 그 묶음 행에 든 회차의 서버 묶음 이름 "겨울 3"(BE #179, 학생 화면과 같은 값).
   * 한 묶음에 교재 묶음 둘이 걸치면 "겨울 1 · 겨울 2", 서버 이름을 모르면 "묶음 2"
   */
  label: string
  /** 탭 아래 작은 글자 — 그 묶음에 든 회차 범위 "7~14회" */
  sub: string
}

type GroupRow = Pick<SessionItem, 'seq' | 'status'> & {
  lesson: Pick<SessionItem['lesson'], 'code' | 'groupLabel'>
}

/**
 * T-03 묶음 탭 1..n — n = 진도표(4.5) 마지막 seq를 8로 나눠 올림.
 * 휴강 행도 seq를 차지해(BE #42) 행이 24를 넘을 수 있고 블랙은 28회, 시작 회차가 있는 반(BE #173)은
 * 24보다 적다(시작 17이면 8행 = 묶음 하나). 이름과 작은 글자는 seq가 아니라 그 묶음 행의 실제 회차(휴강 행 제외)에서 —
 * 탭이 정하는 것은 조회 범위(seq)이고 교재 묶음은 회차의 속성이라, 시작 회차가 있거나 휴강 후 밀기를 한 반은 둘이 어긋난다.
 * 진도표를 못 받았으면 묶음 3개에 seq 범위(받는 중에는 화면이 탭을 그리지 않는다)
 */
export function matrixGroups(rows: readonly GroupRow[] | undefined): MatrixGroup[] {
  const count = rows === undefined ? 3 : Math.ceil((rows.at(-1)?.seq ?? 0) / GROUP_SIZE)
  return Array.from({ length: count }, (_, i) => {
    const from = i * GROUP_SIZE + 1
    const to = from + GROUP_SIZE - 1
    const held = (rows ?? []).filter(
      (r) => r.seq >= from && r.seq <= to && r.status !== 'cancelled',
    )
    const first = held[0]?.lesson.code
    const last = held.at(-1)?.lesson.code
    const labels = [...new Set(held.map((r) => r.lesson.groupLabel))]
    return {
      id: i + 1,
      label: labels.length === 0 ? `묶음 ${i + 1}` : labels.join(' · '),
      sub: first === undefined || last === undefined ? `${from}~${to}회` : lessonRange(first, last),
    }
  })
}

/** "7~14회" · 한 회차면 "17회" · 보충 회차가 끝에 걸리면 "5회~보충 1" */
function lessonRange(first: string, last: string): string {
  if (first === last) return lessonNoLabel(first)
  const [a, b] = [lessonCircleNo(first), lessonCircleNo(last)]
  if (/^\d+$/.test(a) && /^\d+$/.test(b)) return `${a}~${b}회`
  return `${lessonNoLabel(first)}~${lessonNoLabel(last)}`
}

/** "2026-12-19" → "12/19" (매트릭스 머리글) */
export function monthDay(date: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(date)
  return m === null ? date : `${Number(m[1])}/${Number(m[2])}`
}

const KOREA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Seoul',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

/** 서버 UTC 시각 → 한국 시간 "12/19 19:12" */
export function koreaTime(iso: string): string {
  const parts = Object.fromEntries(KOREA.formatToParts(new Date(iso)).map((p) => [p.type, p.value]))
  return `${Number(parts.month)}/${Number(parts.day)} ${parts.hour}:${parts.minute}`
}

/** 밀리초 → "1:05" (재생 시간·길이 표시) */
export function playTime(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/** 서버 청취율 0~1 → "94%"(교사 화면만 퍼센트) */
export function percent(coverage: number): string {
  return `${Math.round(coverage * 100)}%`
}

/** "지문 1 · 미국 여". 목소리가 아닌 값이 오면 받은 글자 그대로 */
export function trackName(passageNo: number, variant: string): string {
  return `지문 ${passageNo} · ${voiceLabel(variant) ?? variant}`
}

/** 트랙을 지문별로 모은다(서버 순서 그대로 — 지문 no → 목소리) */
export function groupByPassage<T extends { passageNo: number }>(
  tracks: readonly T[],
): Array<{ passageNo: number; tracks: T[] }> {
  const groups: Array<{ passageNo: number; tracks: T[] }> = []
  for (const track of tracks) {
    const last = groups.at(-1)
    if (last?.passageNo === track.passageNo) last.tracks.push(track)
    else groups.push({ passageNo: track.passageNo, tracks: [track] })
  }
  return groups
}

type LessonStatus = 'not_started' | 'in_progress' | 'completed'

/** 회차 상태 알약(서버 status·requiredDone 그대로) */
export function lessonLook(
  status: LessonStatus,
  requiredDone: number,
  requiredTotal: number,
): { status: Status; text: string } {
  if (status === 'completed') return { status: 'completed', text: '완료' }
  if (status === 'in_progress')
    return { status: 'in_progress', text: `진행 중 ${requiredDone} / ${requiredTotal}` }
  return { status: 'open', text: '미시작' }
}

export type CellLook = {
  status: Status
  /** 칸에 보이는 글자(완료는 아이콘이라 빈 글자) */
  text: string
  /** 낭독 글자(학생·회차 이름은 부르는 쪽이 앞에 붙인다) */
  label: string
}

/**
 * 매트릭스 칸 모양. 순서: 수업 전(서버 opened=false) → 밀림(서버 overdue) → 완료·진행·미시작.
 * 휴강 행은 열로 오지 않는다. 열린 회차는 학생마다 칸이 항상 오지만(BE #28) 혹시 없으면 미시작으로 그린다
 */
export function cellLook(session: MatrixSession, cell: MatrixCell | undefined): CellLook {
  if (!session.opened) return { status: 'locked', text: '', label: '수업 전' }
  const progress = cell === undefined ? '' : ` ${cell.requiredDone} / ${cell.requiredTotal}`
  if (cell?.overdue === true) {
    const detail = cell.status === 'in_progress' ? `진행 중${progress}` : '미시작'
    return { status: 'overdue', text: '밀림', label: `밀림, ${detail}` }
  }
  if (cell?.status === 'completed') return { status: 'completed', text: '', label: '완료' }
  if (cell?.status === 'in_progress')
    return {
      status: 'in_progress',
      text: `${cell.requiredDone}/${cell.requiredTotal}`,
      label: `진행 중${progress}`,
    }
  return { status: 'open', text: '—', label: '미시작' }
}
