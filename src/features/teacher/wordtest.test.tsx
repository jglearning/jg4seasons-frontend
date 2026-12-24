import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { mockActiveStudents, resetAdminMock } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { resetTeacherMock, TEACHER_MOCK } from '../../mocks/teacherData'
import {
  answerKeyItems,
  buildItems,
  resetWordTestMock,
  TEACHER_WORD_TEST_MOCK,
  teacherSubmissionId,
} from '../../mocks/wordTestData'
import { renderRoutes } from '../../test/render'

// T-05 아래 단어 채점 영역별 표와 제출 상세(#175 → #221).
// 목(L2-B1-05 — 영역 A·B·C, D는 문항 없음 404):
// - 스스로 채점(기본): (학생 i + 영역 순서) % 5 — 표시 끝 · 표시 끝(2번 고침) · 표시 대기 · 표시 끝(사진 지워짐) · 미제출.
//   표시 끝의 틀린 번호는 7·14·21·28(문항 수 안의 것만) — A 25 / 29, B 44 / 48, C 13 / 15
// - AI 채점: B만, 학생 i % 5 — 완료 · 완료(사진 지워짐) · 채점 중 · 실패 · 미제출

const CLASS = TEACHER_MOCK.classId
const LESSON = 'L2-B1-05'
const LESSON_PATH = `/teacher/classes/${CLASS}/lessons/${LESSON}`
const LIST = '*/api/v1/teacher/classes/:classId/word-tests'
let listCalls: string[]
let detailCalls: number

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  resetTeacherMock()
  resetWordTestMock()
  setMockSession('teacher')
  listCalls = []
  detailCalls = 0
  server.events.on('request:start', ({ request }) => {
    const url = new URL(request.url)
    if (url.pathname.endsWith('/word-tests')) listCalls.push(url.pathname + url.search)
    if (/\/teacher\/word-tests\/\d+$/.test(url.pathname)) detailCalls += 1
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

const students = () => mockActiveStudents(CLASS)
const region = () => screen.getByRole('region', { name: '단어 채점' })
const wordTable = () => within(region()).getByRole('table', { name: '학생별 단어 채점 영역 결과' })
const rowOf = (name: string) =>
  within(wordTable())
    .getAllByRole('row')
    .find((r) => within(r).queryByText(name) !== null) as HTMLElement
// 칸마다 글자를 그대로 비교(부분 문자열로 보면 상태 글자가 틀려도 통과한다)
const cells = (name: string) =>
  within(rowOf(name))
    .getAllByRole('cell')
    .map((c) => c.textContent)
const detailPath = (i: number, section: 'A' | 'B' | 'C' | 'D') =>
  `/teacher/classes/${CLASS}/word-tests/${teacherSubmissionId(students()[i].id, section)}`
const problem = (status: number, code: string, requestId = 'r') =>
  HttpResponse.json(
    { title: '오류', status, code, requestId },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )

function renderAt(path: string) {
  return renderRoutes(routes, { initialEntries: [path] })
}

async function renderTable() {
  renderAt(LESSON_PATH)
  await screen.findByRole('heading', { level: 2, name: /^단어 채점/ })
  return within(region()).findByRole('table', { name: '학생별 단어 채점 영역 결과' })
}

describe('T-05 단어 채점 영역별 표(스스로 채점)', () => {
  it('영역마다 조회해 학생 줄 × 영역 칸, 문항 없는 영역(404)은 칸을 빼고 제목 옆 안내', async () => {
    const table = await renderTable()
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent)
    expect(headers).toEqual(['학생', 'A 뜻 쓰기', 'B 철자 쓰기', 'C 짧은 글'])
    expect(within(region()).getByText('D 관련어: 이 회차 문항 없음')).toBeInTheDocument()
    expect(
      within(region()).getByText(
        '점수는 학생이 정답을 보고 스스로 표시한 것. 점수·알약을 누르면 제출 상세',
      ),
    ).toBeInTheDocument()
    // 네 영역은 동시에 나가 도착 순서가 섞인다
    expect([...listCalls].sort()).toEqual(
      ['A', 'B', 'C', 'D'].map(
        (s) => `/api/v1/teacher/classes/${CLASS}/word-tests?lessonCode=${LESSON}&section=${s}`,
      ),
    )
  })

  it('칸: 표시 끝은 점수 링크, 표시 대기는 알약 링크, 미제출은 알약만 — 이름은 학생 상세', async () => {
    await renderTable()
    const [s0, s1, s2, s3, s4] = students()
    expect(cells(s0.name)).toEqual([s0.name, '25 / 29', '44 / 48', '표시 대기'])
    expect(cells(s1.name)).toEqual([s1.name, '25 / 29', '표시 대기', '13 / 15'])
    expect(cells(s2.name)).toEqual([s2.name, '표시 대기', '44 / 48', '미제출'])
    expect(cells(s3.name)).toEqual([s3.name, '25 / 29', '미제출', '13 / 15'])
    expect(cells(s4.name)).toEqual([s4.name, '미제출', '44 / 48', '13 / 15'])

    const row0 = within(rowOf(s0.name))
    expect(row0.getByRole('link', { name: s0.name })).toHaveAttribute(
      'href',
      `/teacher/classes/${CLASS}/students/${s0.id}`,
    )
    expect(row0.getByRole('link', { name: '44 / 48' })).toHaveAttribute('href', detailPath(0, 'B'))
    expect(row0.getByRole('link', { name: '표시 대기' })).toHaveAttribute(
      'href',
      detailPath(0, 'C'),
    )
    // 미제출은 누를 곳이 없다(이름 링크만)
    expect(within(rowOf(s4.name)).getAllByRole('link')).toHaveLength(3)
  })

  it('한 영역만 실패(5xx)해도 묶음 전체에 안내와 다시 시도 — 다시 시도하면 표', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let fail = true
    server.use(
      http.get(LIST, ({ request }) => {
        const section = new URL(request.url).searchParams.get('section')
        return fail && section === 'C' ? problem(500, 'INTERNAL') : undefined
      }),
    )
    const user = userEvent.setup()
    renderAt(LESSON_PATH)
    const retry = await within(await screen.findByRole('region', { name: '단어 채점' })).findByRole(
      'button',
      { name: '다시 시도' },
      { timeout: 3000 },
    )
    expect(within(region()).getByRole('alert')).toBeInTheDocument()
    expect(within(region()).queryByRole('table')).not.toBeInTheDocument()

    fail = false
    await user.click(retry)
    expect(
      await within(region()).findByRole('table', { name: '학생별 단어 채점 영역 결과' }),
    ).toBeInTheDocument()
  })
})

describe('T-05 단어 채점 묶음 숨김', () => {
  it('기능이 꺼진 학원(404 FEATURE_DISABLED)이면 묶음을 통째로 숨기고 기존 표는 그대로, 경고 없음', async () => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    renderAt(`/teacher/classes/${CLASS}/lessons/${TEACHER_WORD_TEST_MOCK.disabledLessonCode}`)
    expect(await screen.findByRole('table', { name: /학생별 지문 완료/ })).toBeInTheDocument()
    await vi.waitFor(() => expect(listCalls).toHaveLength(4))
    await vi.waitFor(() =>
      expect(screen.queryByRole('heading', { name: /^단어 채점/ })).not.toBeInTheDocument(),
    )
    expect(screen.queryByText('불러오는 중')).not.toBeInTheDocument()
    expect(warned).not.toHaveBeenCalled()
  })

  // #177: 단어 채점 API가 아직 운영에 없을 때(code 없는 404)·시험지 없는 회차(NOT_FOUND)도 숨긴다 — 기록은 남긴다
  it.each([
    [
      'NOT_FOUND',
      () => problem(404, 'NOT_FOUND', 'r404'),
      { code: 'NOT_FOUND', requestId: 'r404' },
    ],
    [
      'code 없는 404(백엔드 배포 전)',
      () =>
        new HttpResponse('<html>Not Found</html>', {
          status: 404,
          headers: { 'Content-Type': 'text/html' },
        }),
      { code: undefined, requestId: undefined },
    ],
  ])('네 영역이 모두 404 %s면 묶음을 숨기고 경고를 남긴다', async (_, respond, logged) => {
    const warned = vi.spyOn(console, 'warn').mockImplementation(() => {})
    server.use(http.get(LIST, respond))
    renderAt(LESSON_PATH)
    expect(await screen.findByRole('table', { name: /학생별 지문 완료/ })).toBeInTheDocument()
    await vi.waitFor(() =>
      expect(warned).toHaveBeenCalledWith('[wordtest] teacher list 404 — hidden', logged),
    )
    expect(screen.queryByRole('heading', { name: /^단어 채점/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('T-05 단어 채점 표(AI 채점)', () => {
  beforeEach(() => {
    TEACHER_WORD_TEST_MOCK.gradingMode = 'ai'
  })

  it('채점 끝은 점수 링크, 채점 중·실패는 상태 알약 링크, 표 아래 스스로 채점 안내 없음', async () => {
    await renderTable()
    const correct = buildItems(48).filter((item) => item.result === 'correct').length
    const [graded, noImage, grading, failed, none] = students()
    expect(cells(graded.name)).toEqual([graded.name, `${correct} / 48`])
    expect(cells(noImage.name)).toEqual([noImage.name, `${correct} / 48`])
    expect(cells(grading.name)).toEqual([grading.name, '채점 중'])
    expect(cells(failed.name)).toEqual([failed.name, '실패'])
    expect(cells(none.name)).toEqual([none.name, '미제출'])
    expect(within(rowOf(failed.name)).getByRole('link', { name: '실패' })).toHaveAttribute(
      'href',
      detailPath(3, 'B'),
    )
    expect(within(region()).queryByText(/스스로 표시한 것/)).not.toBeInTheDocument()
  })
})

describe('단어 채점 제출 상세(스스로 채점)', () => {
  it('표에서 점수를 누르면 상세: 머리·스스로 채점 알약·점수·고친 횟수·문항 표(번호/뜻/정답/학생 표시)', async () => {
    const user = userEvent.setup()
    await renderTable()
    const [s0] = students()
    await user.click(within(rowOf(s0.name)).getByRole('link', { name: '44 / 48' }))

    expect(
      await screen.findByRole('heading', { level: 1, name: `${s0.name} 단어 채점` }),
    ).toBeInTheDocument()
    expect(screen.getByText(/L2-B1-05 · 철자 쓰기 · 1회째 · 12\/19 19:10 제출/)).toBeInTheDocument()
    expect(screen.getByText('스스로 채점')).toBeInTheDocument()
    expect(screen.queryByText('완료')).not.toBeInTheDocument()
    expect(screen.getByText('44 / 48')).toBeInTheDocument()
    expect(screen.getByText('학생이 표시를 2번 고침')).toBeInTheDocument()

    const items = screen.getByRole('table', { name: '문항별 정답과 학생 표시' })
    expect(
      within(items)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['번호', '뜻', '정답', '학생 표시'])
    const rows = within(items).getAllByRole('row')
    expect(rows).toHaveLength(48 + 1)
    const key = answerKeyItems('B', 48)
    const row = (no: number) =>
      within(rows[no])
        .getAllByRole('cell')
        .map((c) => c.textContent)
    expect(row(7)).toEqual(['7', key[6].prompt, key[6].answer, '틀림'])
    expect(row(1)).toEqual(['1', key[0].prompt, key[0].answer, '맞음'])
    expect(screen.queryByText(/읽은 글자|확인 필요/)).not.toBeInTheDocument()
  })

  it('고친 횟수 0번이면 그 줄이 없다 — A는 문제 칸 "단어", 정답은 우리말', async () => {
    renderAt(detailPath(0, 'A'))
    const items = await screen.findByRole('table', { name: '문항별 정답과 학생 표시' })
    expect(screen.getByText(/L2-B1-05 · 뜻 쓰기 ·/)).toBeInTheDocument()
    expect(screen.queryByText(/학생이 표시를/)).not.toBeInTheDocument()
    expect(
      within(items)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['번호', '단어', '정답', '학생 표시'])
    const key = answerKeyItems('A', 29)
    expect(within(items).getByText(key[0].prompt)).toHaveAttribute('lang', 'en')
    expect(within(items).getByText(key[0].answer)).not.toHaveAttribute('lang')
  })

  it('C는 문제 칸 없이 번호/정답/학생 표시', async () => {
    renderAt(detailPath(1, 'C'))
    const items = await screen.findByRole('table', { name: '문항별 정답과 학생 표시' })
    expect(
      within(items)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['번호', '정답', '학생 표시'])
  })

  it('표시 전(confirming): "표시 대기" 알약, "학생 표시 전", 안내만(문항 표 없음)', async () => {
    renderAt(detailPath(0, 'C'))
    expect(await screen.findByText('학생 표시 전')).toBeInTheDocument()
    expect(screen.getByText('표시 대기')).toBeInTheDocument()
    expect(screen.getByText('학생이 아직 틀린 번호를 표시하지 않았습니다.')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})

describe('단어 채점 제출 상세(AI 채점)', () => {
  beforeEach(() => {
    TEACHER_WORD_TEST_MOCK.gradingMode = 'ai'
  })

  it('머리·완료·점수·사진(새 탭)·문항 표(읽은 글자), 돌아가기는 회차 상세', async () => {
    const [graded] = students()
    renderAt(detailPath(0, 'B'))
    expect(
      await screen.findByRole('heading', { level: 1, name: `${graded.name} 단어 채점` }),
    ).toBeInTheDocument()
    expect(screen.getByText(/L2-B1-05 · 철자 쓰기 · 1회째 · 12\/19 19:10 제출/)).toBeInTheDocument()
    expect(screen.getByText('완료')).toBeInTheDocument()
    expect(screen.queryByText('스스로 채점')).not.toBeInTheDocument()
    const correct = buildItems(48).filter((item) => item.result === 'correct').length
    expect(screen.getByText(`${correct} / 48`)).toBeInTheDocument()

    const photo = screen.getByRole('img', {
      name: `${graded.name} 답안지 사진, 새 탭에서 크게 보기`,
    })
    expect(photo).toHaveAttribute('src', TEACHER_WORD_TEST_MOCK.image)
    const photoLink = photo.closest('a')
    expect(photoLink).toHaveAttribute('href', TEACHER_WORD_TEST_MOCK.image)
    expect(photoLink).toHaveAttribute('target', '_blank')
    expect(photoLink).toHaveAttribute('rel', 'noopener noreferrer')

    const items = screen.getByRole('table', { name: '문항별 정답과 읽은 글자' })
    expect(within(items).getAllByRole('row')).toHaveLength(48 + 1)
    expect(screen.getByRole('link', { name: `← ${LESSON} 회차 상세` })).toHaveAttribute(
      'href',
      LESSON_PATH,
    )
  })

  it('문항 줄: 틀림은 정답과 읽은 글자, 빈칸은 (빈칸), 판단 못 함은 "확인 필요"와 안내', async () => {
    renderAt(detailPath(0, 'B'))
    const items = await screen.findByRole('table', { name: '문항별 정답과 읽은 글자' })
    const rows = within(items).getAllByRole('row')
    const expected = buildItems(48)
    const row = (no: number) =>
      within(rows[no])
        .getAllByRole('cell')
        .map((c) => c.textContent)

    const wrong = expected[6] // 7번
    expect(row(7)).toEqual(['7', wrong.prompt, wrong.answer, wrong.written, '틀림'])
    expect(row(11)).toEqual(['11', expected[10].prompt, expected[10].answer, '(빈칸)', '안 씀'])
    expect(row(13)[4]).toBe('확인 필요')
    expect(row(13)[2]).toBe(expected[12].answer) // 교사는 unclear에도 정답(`BE #75`)
    expect(row(1)[4]).toBe('맞음')
    const unclear = expected.filter((item) => item.result === 'unclear').length
    expect(
      screen.getByText(
        `확인 필요 ${unclear}문항은 글자가 흐려 채점하지 못했습니다. 사진을 보고 판단해 주세요.`,
      ),
    ).toBeInTheDocument()
  })

  // imageUrl null = 사진 키 없음·로컬 저장소(지운 사진은 주소가 오고 열면 실패 — 아래 보관 기간 안내, #248)
  it('사진 주소가 없으면(null) 안내 글, 사진·링크 없음', async () => {
    renderAt(detailPath(1, 'B'))
    expect(await screen.findByText('볼 수 있는 답안지 사진이 없습니다.')).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(screen.getByRole('table', { name: '문항별 정답과 읽은 글자' })).toBeInTheDocument()
  })

  it.each([
    [2, '채점 중', '아직 채점하고 있습니다. 잠시 뒤에 다시 확인해 주세요.'],
    [3, '실패', '사진을 채점하지 못했습니다. 학생이 다시 찍어 올려야 합니다.'],
  ])('채점이 끝나지 않은 제출(%i번 학생)은 상태와 안내, 문항 표 없음', async (i, status, text) => {
    renderAt(detailPath(i, 'B'))
    expect(await screen.findByText(text)).toBeInTheDocument()
    expect(screen.getByText(status)).toBeInTheDocument()
    expect(screen.queryByRole('table', { name: '문항별 정답과 읽은 글자' })).not.toBeInTheDocument()
  })

  it('사진을 못 불러오면 상세를 한 번 다시 받아 새 주소로, 새 주소도 안 되면 보관 기간 안내(#225)', async () => {
    const [graded] = students()
    renderAt(detailPath(0, 'B'))
    const name = `${graded.name} 답안지 사진, 새 탭에서 크게 보기`
    const photo = await screen.findByRole('img', { name })
    expect(detailCalls).toBe(1)

    TEACHER_WORD_TEST_MOCK.image = '/mock-image/answer-sheet.svg?v=2'
    fireEvent.error(photo)
    await waitFor(() =>
      expect(screen.getByRole('img', { name })).toHaveAttribute(
        'src',
        '/mock-image/answer-sheet.svg?v=2',
      ),
    )
    // 새 탭 링크도 새 주소
    expect(screen.getByRole('img', { name }).closest('a')).toHaveAttribute(
      'href',
      '/mock-image/answer-sheet.svg?v=2',
    )
    expect(detailCalls).toBe(2)

    fireEvent.error(screen.getByRole('img', { name }))
    expect(
      await screen.findByText('답안지 사진을 불러올 수 없습니다. 보관 기간이 지났을 수 있습니다.'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    expect(detailCalls).toBe(2)
    expect(screen.getByRole('table', { name: '문항별 정답과 읽은 글자' })).toBeInTheDocument()
  })

  it('다시 받아도 같은 주소면 한 번만 받고 안내', async () => {
    renderAt(detailPath(0, 'B'))
    fireEvent.error(await screen.findByRole('img', { name: /답안지 사진/ }))
    expect(
      await screen.findByText('답안지 사진을 불러올 수 없습니다. 보관 기간이 지났을 수 있습니다.'),
    ).toBeInTheDocument()
    expect(detailCalls).toBe(2)
  })

  it('화면에 머무는 동안 4분마다 상세를 다시 받는다(사진 주소 5분) — 사진이 없으면 받지 않는다', async () => {
    vi.useFakeTimers()
    renderAt(detailPath(0, 'B'))
    let waited = 0
    while (screen.queryByRole('img', { name: /답안지 사진/ }) === null && waited < 5000) {
      await vi.advanceTimersByTimeAsync(50)
      waited += 50
    }
    expect(detailCalls).toBe(1)
    await vi.advanceTimersByTimeAsync(4 * 60_000 - waited - 500)
    expect(detailCalls).toBe(1)
    await vi.advanceTimersByTimeAsync(1000)
    expect(detailCalls).toBe(2)
  })

  it('사진이 없는 제출은 4분이 지나도 다시 받지 않는다', async () => {
    vi.useFakeTimers()
    renderAt(detailPath(1, 'B'))
    let waited = 0
    while (screen.queryByText('볼 수 있는 답안지 사진이 없습니다.') === null && waited < 5000) {
      await vi.advanceTimersByTimeAsync(50)
      waited += 50
    }
    // 기다리기가 상한에 닿아 끝난 것이 아니라 사진 없는 상세가 그려진 뒤인지
    expect(screen.getByText('볼 수 있는 답안지 사진이 없습니다.')).toBeInTheDocument()
    await vi.advanceTimersByTimeAsync(5 * 60_000)
    expect(detailCalls).toBe(1)
  })

  it('없는 제출(404)은 서버 문구', async () => {
    renderAt(`/teacher/classes/${CLASS}/word-tests/1`)
    expect(await screen.findByText('제출을 찾을 수 없습니다')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
  })
})

// 정답만 보기(#252, BE #163) — 목: (학생 i + 영역 순서) % 3 — 0·1 제출함(submitted) · 2 미제출
describe('정답만 보기 제출', () => {
  beforeEach(() => {
    TEACHER_WORD_TEST_MOCK.gradingMode = 'view'
  })

  it('T-05 표: "제출함" 알약 링크(완료 모양), 표 아래 정답만 보기 안내, 스스로 채점 안내 없음', async () => {
    await renderTable()
    const [s0, s1] = students()
    expect(cells(s0.name)).toEqual([s0.name, '제출함', '제출함', '미제출'])
    expect(cells(s1.name)).toEqual([s1.name, '제출함', '미제출', '제출함'])
    const link = within(rowOf(s0.name)).getAllByRole('link', { name: '제출함' })[0]
    expect(link).toHaveAttribute('href', detailPath(0, 'A'))
    expect(within(link).getByText('제출함')).toHaveAttribute('data-status', 'completed')
    expect(within(region()).getByText(/제출함은 정답만 보기 제출/)).toBeInTheDocument()
    expect(within(region()).queryByText(/스스로 표시한 것/)).not.toBeInTheDocument()
  })

  it('상세: "제출함" 알약·점수 없음·사진, 칸별 결과 대신 안내(문항 표 없음)', async () => {
    renderAt(detailPath(0, 'B'))
    expect(
      await screen.findByText('정답만 보기 방식이라 칸별 결과가 없습니다.'),
    ).toBeInTheDocument()
    expect(screen.getByText('제출함')).toHaveAttribute('data-status', 'completed')
    expect(screen.queryByText(/ \/ \d+$/)).not.toBeInTheDocument()
    expect(screen.queryByText('학생 표시 전')).not.toBeInTheDocument()
    expect(screen.getByRole('img', { name: /답안지 사진/ })).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })
})
