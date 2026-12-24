import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { mockActiveStudents, resetAdminMock } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { resetTeacherMock, TEACHER_MOCK } from '../../mocks/teacherData'
import {
  resetWordTestMock,
  TEACHER_WORD_TEST_MOCK,
  teacherSubmissionId,
  WORD_TEST_MOCK,
} from '../../mocks/wordTestData'
import { renderRoutes } from '../../test/render'
import { classWordTestMatrixQuery, type WordTestMatrix } from './wordTestApi'

// T-03 단어 채점 탭(#229). 목 서버의 오늘은 12/19 — 겨울 그린 A반 Day 1~5 열림, 6부터 수업 전.
// 목(B 영역, 학생 i): Day 2는 시험지 없음(hasTest false), Day 1은 AI 채점 제출(i+1)%5 — 완료·완료·채점 중·실패·안 냄,
// Day 3~5는 스스로 채점 (i + 회차 자리 + 영역 순서)%5 — 표시 끝·표시 끝·표시 대기·표시 끝·안 냄.
// B 표시 끝은 44/48(틀린 번호 4개), C는 13/15

const CLASS = TEACHER_MOCK.classId
const MATRIX = `/teacher/classes/${CLASS}`
const WT = '*/api/v1/teacher/classes/:classId/word-tests/matrix'
let wordTestUrls: string[]
let listeningUrls: string[]

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  resetTeacherMock()
  resetWordTestMock()
  setMockSession('teacher')
  wordTestUrls = []
  listeningUrls = []
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url)
    if (url.pathname.endsWith('/word-tests/matrix')) wordTestUrls.push(url.search)
    else if (url.pathname.endsWith('/matrix')) listeningUrls.push(url.search)
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

const students = () => mockActiveStudents(CLASS)
const GREEN_A = {
  id: CLASS,
  name: '겨울 그린 A반',
  level: { code: 'L2', nameKo: '그린', colorHex: '#1F7A4F' },
}
const renderAt = (path: string) => renderRoutes(routes, { initialEntries: [path] })
const wordTable = (section = 'B 철자 쓰기') =>
  screen.findByRole('table', { name: `학생별 회차 단어 채점 ${section} 결과` })
const viewButton = (name: '듣기' | '단어 채점') => screen.findByRole('button', { name })
/** 낭독 글자로 칸을 찾는다(보이는 글자의 부모 = 알약 또는 링크) */
const cellOf = (label: string) => screen.getByText(label).parentElement as HTMLElement

describe('T-03 단어 채점 탭 — 전환', () => {
  it('처음은 듣기, 단어 채점 표를 미리 받아 전환을 보이고 누르면 같은 응답으로 그린다', async () => {
    const user = userEvent.setup()
    const { router } = renderAt(MATRIX)
    await screen.findByRole('table', { name: '학생별 회차 청취 현황' })
    expect(await viewButton('듣기')).toHaveAttribute('aria-pressed', 'true')
    expect(wordTestUrls).toEqual(['?section=B'])

    await user.click(await viewButton('단어 채점'))
    await wordTable()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      '겨울 그린 A반 단어 채점 현황',
    )
    expect(await screen.findByRole('button', { name: /^B/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(router.state.location.search).toBe('?view=wordTest')
    // 미리 받은 응답을 쓰고 다시 부르지 않는다, 듣기 표도 다시 부르지 않는다
    expect(wordTestUrls).toEqual(['?section=B'])
    expect(listeningUrls).toEqual([''])
    // 듣기 칩 대신 단어 채점 칩(서버 summary)
    const summary = screen.getByRole('list', { name: '지금 회차 요약' })
    expect(
      within(summary)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['현재 Reading Day 5 · 12/19 (토)', 'B 낸 학생 15 / 18', '표시 대기 4'])
  })

  it('영역을 바꾸면 그 영역으로 다시 요청하고 주소에 남긴다', async () => {
    const user = userEvent.setup()
    const { router } = renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    await user.click(await screen.findByRole('button', { name: /^C/ }))
    await wordTable('C 짧은 글')
    expect(wordTestUrls).toEqual(['?section=B', '?section=C'])
    expect(router.state.location.search).toBe('?view=wordTest&section=C')

    // 묶음을 바꾸면 영역은 그대로 그 범위
    // 묶음 탭은 진도표 응답 뒤에 생긴다 — 표보다 늦을 수 있어 기다린다
    await user.click(await screen.findByRole('button', { name: /겨울 2/ }))
    expect(await screen.findByText('Day 9')).toBeInTheDocument()
    expect(wordTestUrls).toContain('?section=C&fromSeq=9&toSeq=16')
    expect(router.state.location.search).toBe('?view=wordTest&section=C&group=2')
  })

  it('주소 쿼리(보기·영역·묶음)로 시작하면 그 탭·영역·묶음', async () => {
    renderAt(`${MATRIX}?view=wordTest&section=D&group=2`)
    await wordTable('D 관련어')
    expect(await screen.findByRole('button', { name: /^D/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await screen.findByRole('button', { name: /겨울 2/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await viewButton('단어 채점')).toHaveAttribute('aria-pressed', 'true')
    expect(wordTestUrls).toEqual(['?section=D&fromSeq=9&toSeq=16'])
    // 단어 채점 보기에서는 듣기 표를 부르지 않는다
    expect(listeningUrls).toEqual([])
  })

  it('학원 단어 채점이 꺼져 있으면(404 FEATURE_DISABLED) 전환 없이 듣기, 주소의 view도 지운다', async () => {
    WORD_TEST_MOCK.featureEnabled = false
    const { router } = renderAt(`${MATRIX}?view=wordTest&section=C`)
    await screen.findByRole('table', { name: '학생별 회차 청취 현황' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('겨울 그린 A반 청취 현황')
    expect(screen.queryByRole('group', { name: '보기' })).toBeNull()
    expect(screen.queryByRole('group', { name: '단어 채점 영역' })).toBeNull()
    expect(router.state.location.search).toBe('?section=C')
  })

  it('단어 채점 표를 못 받으면 오류 안내만, 칸 범례는 없다(#240)', async () => {
    const user = userEvent.setup()
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    expect(screen.getByRole('list', { name: '칸 모양 설명' })).toBeInTheDocument()

    server.use(http.get(WT, () => HttpResponse.json({ title: '서버 오류' }, { status: 500 })))
    await user.click(await screen.findByRole('button', { name: /^C/ }))
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: '칸 모양 설명' })).not.toBeInTheDocument()
  })

  it('summary가 null이면(지금 회차가 범위 밖·시험 없음) 단어 채점 칩 없이 지금 회차만', async () => {
    server.use(
      http.get(WT, () =>
        HttpResponse.json({
          class: GREEN_A,
          sessions: [],
          students: [],
          cells: {},
          summary: null,
        } satisfies WordTestMatrix),
      ),
    )
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    // 반 목록(칩의 지금 회차)은 목 지연 뒤에 온다
    const summary = await screen.findByRole('list', { name: '지금 회차 요약' })
    expect(
      within(summary)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['현재 Reading Day 5 · 12/19 (토)'])
  })
})

describe('T-03 단어 채점 탭 — 칸', () => {
  it('점수·표시 대기·채점 중·실패·안 냄·시험 없음·수업 전을 서버 값 그대로', async () => {
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    const [s0, s1, s2, s3] = students()
    const label = (name: string, day: number, text: string) =>
      `${name} Reading Day ${day} B 철자 쓰기 ${text}`

    // 점수(채점 끝) — 글자 링크
    expect(cellOf(label(s0.name, 4, '44/48'))).toHaveTextContent('44/48')
    expect(cellOf(label(s0.name, 5, '44/48')).tagName).toBe('A')
    expect(
      screen.getByText(new RegExp(`^${s0.name} Reading Day 1 B 철자 쓰기 \\d+/48$`)),
    ).toBeInTheDocument()
    // 그 밖의 제출 — 상태 알약 링크
    expect(cellOf(label(s1.name, 5, '표시 대기'))).toHaveAttribute('data-status', 'in_progress')
    expect(cellOf(label(s1.name, 1, '채점 중'))).toHaveTextContent('채점 중')
    expect(cellOf(label(s2.name, 1, '실패'))).toHaveAttribute('data-status', 'overdue')
    // 시험이 있는데 안 냄 — "—"
    expect(cellOf(label(s0.name, 3, '안 냄'))).toHaveTextContent('—')
    expect(cellOf(label(s3.name, 1, '안 냄'))).toHaveAttribute('data-status', 'open')
    // 이 영역 시험 없음(hasTest false)·수업 전(opened false) — 빈 회색 알약
    expect(cellOf(label(s0.name, 2, '문항 없음'))).toHaveAttribute('data-status', 'locked')
    expect(cellOf(label(s0.name, 2, '문항 없음'))).not.toHaveTextContent('—')
    expect(cellOf(label(s0.name, 6, '수업 전'))).toHaveAttribute('data-status', 'locked')
  })

  it('제출이 있는 칸만 상세 링크(학생·회차·영역을 읽는 이름)', async () => {
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    const [s0, s1] = students()
    expect(
      screen.getByRole('link', { name: `${s0.name} Reading Day 4 B 철자 쓰기 44/48` }),
    ).toHaveAttribute(
      'href',
      `/teacher/classes/${CLASS}/word-tests/${teacherSubmissionId(s0.id, 'B', 'L2-B1-04')}`,
    )
    expect(
      screen.getByRole('link', { name: `${s1.name} Reading Day 5 B 철자 쓰기 표시 대기` }),
    ).toHaveAttribute(
      'href',
      `/teacher/classes/${CLASS}/word-tests/${teacherSubmissionId(s1.id, 'B', 'L2-B1-05')}`,
    )
    // 안 냄·시험 없음은 링크가 아니다
    expect(
      screen.queryByRole('link', { name: `${s0.name} Reading Day 3 B 철자 쓰기 안 냄` }),
    ).toBeNull()
    expect(
      screen.queryByRole('link', { name: `${s0.name} Reading Day 2 B 철자 쓰기 문항 없음` }),
    ).toBeNull()
  })

  it('수업 전 회차(opened false)라도 제출이 있으면 제출을 보이고, 제출 없는 학생(빈 객체)은 수업 전', async () => {
    // 날짜를 뒤로 민 회차 — 서버는 opened·hasTest와 상관없이 제출이 있으면 칸을 준다(`BE #141`)
    server.use(
      http.get(WT, () =>
        HttpResponse.json({
          class: GREEN_A,
          sessions: [
            {
              seq: 6,
              lesson: {
                code: 'L2-B1-06',
                number: 6,
                title: 'Reading Day 6',
                module: 1,
                groupLabel: '겨울 1',
              },
              scheduledDate: '2026-12-22',
              status: 'scheduled',
              isCurrent: false,
              opened: false,
              hasTest: true,
            },
          ],
          students: [
            { id: 901, name: '가나', grade: null, school: null },
            { id: 902, name: '다라', grade: null, school: null },
          ],
          cells: {
            '901': {
              'L2-B1-06': {
                id: 7001,
                status: 'graded',
                gradingMode: 'self',
                score: 40,
                total: 48,
                attemptNo: 1,
                submittedAt: '2026-12-12T10:00:00+09:00',
              },
            },
            '902': {},
          },
          summary: null,
        } satisfies WordTestMatrix),
      ),
    )
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    expect(
      screen.getByRole('link', { name: '가나 Reading Day 6 B 철자 쓰기 40/48' }),
    ).toHaveAttribute('href', `/teacher/classes/${CLASS}/word-tests/7001`)
    expect(cellOf('다라 Reading Day 6 B 철자 쓰기 수업 전')).toHaveAttribute(
      'data-status',
      'locked',
    )
  })

  it('칸 → 제출 상세 → "← 반 단어 채점 현황"이 같은 탭·영역·묶음으로', async () => {
    const user = userEvent.setup()
    const { router } = renderAt(`${MATRIX}?view=wordTest&section=C`)
    await wordTable('C 짧은 글')
    const s0 = students()[0]
    await user.click(screen.getByRole('link', { name: `${s0.name} Reading Day 4 C 짧은 글 13/15` }))

    const back = await screen.findByRole('link', { name: '← 겨울 그린 A반 단어 채점 현황' })
    expect(back).toHaveAttribute('href', `${MATRIX}?view=wordTest&section=C&group=1`)
    expect(await screen.findByText('13 / 15', { exact: false })).toBeInTheDocument()

    await user.click(back)
    await wordTable('C 짧은 글')
    expect(router.state.location.search).toBe('?view=wordTest&section=C&group=1')
    expect(await screen.findByRole('button', { name: /^C/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await screen.findByRole('button', { name: /겨울 1/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('상세에 링크 state 없이 들어오면(T-05·주소 직접) 뒤로는 회차 상세 그대로', async () => {
    renderAt(`${MATRIX}/word-tests/${teacherSubmissionId(students()[0].id, 'B')}`)
    expect(await screen.findByRole('link', { name: '← L2-B1-05 회차 상세' })).toHaveAttribute(
      'href',
      `${MATRIX}/lessons/L2-B1-05`,
    )
  })
})

describe('T-03 단어 채점 탭 — 쿼리 키', () => {
  it('숫자 id·영역·범위만(학생 이름 없음)', () => {
    expect(classWordTestMatrixQuery(12, 'B', undefined).queryKey).toEqual([
      'teacher',
      'classes',
      12,
      'wordTestMatrix',
      'B',
      'current',
    ])
    expect(classWordTestMatrixQuery(12, 'A', { fromSeq: 9, toSeq: 16 }).queryKey).toEqual([
      'teacher',
      'classes',
      12,
      'wordTestMatrix',
      'A',
      '9-16',
    ])
  })
})

// 정답만 보기(#252, BE #163) — 목: Day 1은 AI 채점 그대로, Day 3~5가 정답만 보기(제출함·안 냄)
describe('T-03 단어 채점 탭 — 정답만 보기', () => {
  it('제출함 칸은 완료 모양 알약 링크, 범례에 "제출함" 줄', async () => {
    TEACHER_WORD_TEST_MOCK.gradingMode = 'view'
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    const submitted = screen.getAllByText(/ Reading Day [345] B 철자 쓰기 제출함$/)
    expect(submitted.length).toBeGreaterThan(0)
    const pill = submitted[0].parentElement as HTMLElement
    expect(pill).toHaveAttribute('data-status', 'completed')
    expect(pill).toHaveTextContent('제출함')
    expect(pill.closest('a')).not.toBeNull()
    const legend = screen.getByRole('list', { name: '칸 모양 설명' })
    expect(within(legend).getByText(/정답만 보기 제출/)).toBeInTheDocument()
  })

  it('정답만 보기 제출이 없으면 범례에 "제출함" 줄 없음', async () => {
    renderAt(`${MATRIX}?view=wordTest`)
    await wordTable()
    const legend = screen.getByRole('list', { name: '칸 모양 설명' })
    expect(within(legend).queryByText(/정답만 보기 제출/)).not.toBeInTheDocument()
  })
})
