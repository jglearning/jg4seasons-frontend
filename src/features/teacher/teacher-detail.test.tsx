import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { resetAdminMock, STUDENT_MOCK } from '../../mocks/adminData'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { resetTeacherMock } from '../../mocks/teacherData'
import { renderRoutes } from '../../test/render'

// T-04 학생 상세·T-05 회차 상세·T-06 진도표(03 §4.3~§4.8, BE #28 계약의 목).
// 목 서버의 오늘은 12/19(토) — 겨울 그린 A반(12)은 화·목·토 수업, 5회(12/19)가 지금 회차

let sent: Array<{ method: string; path: string; body: unknown }>

beforeEach(() => {
  resetAuthMock()
  resetAdminMock()
  resetTeacherMock()
  setMockSession('teacher')
  sent = []
  server.events.on('request:start', async ({ request }) => {
    const path = new URL(request.url).pathname
    if (!path.startsWith('/api/v1/teacher') || request.method === 'GET') return
    const text = await request.clone().text()
    sent.push({ method: request.method, path, body: text ? JSON.parse(text) : null })
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

function renderAt(path: string) {
  return renderRoutes(routes, { initialEntries: [path] })
}

describe('T-03에서 들어가는 길', () => {
  it('학생 이름 → T-04, 회차 머리글 → T-05, 진도표 → T-06', async () => {
    renderAt('/teacher/classes/12')
    const table = await screen.findByRole('table', { name: '학생별 회차 청취 현황' })
    expect(within(table).getByRole('link', { name: '김민준' })).toHaveAttribute(
      'href',
      '/teacher/classes/12/students/301',
    )
    expect(within(table).getByRole('link', { name: /^Day 5 / })).toHaveAttribute(
      'href',
      '/teacher/classes/12/lessons/L2-B1-05',
    )
    expect(screen.getByRole('link', { name: '진도표' })).toHaveAttribute(
      'href',
      '/teacher/classes/12/sessions',
    )
  })

  it('반 카드에도 진도표 링크', async () => {
    renderAt('/teacher')
    expect(await screen.findByRole('link', { name: '겨울 그린 A반 진도표' })).toHaveAttribute(
      'href',
      '/teacher/classes/12/sessions',
    )
  })
})

describe('T-04 학생 상세', () => {
  it('머리글: 이름·학교·학년·마지막 로그인(한국 시간)', async () => {
    renderAt('/teacher/classes/12/students/301')
    expect(await screen.findByRole('heading', { name: '김민준', level: 1 })).toBeInTheDocument()
    expect(screen.getByText('A중 · 중1 · 마지막 로그인 11/6 18:00')).toBeInTheDocument()
    expect(await screen.findByRole('link', { name: '← 겨울 그린 A반 청취 현황' })).toHaveAttribute(
      'href',
      '/teacher/classes/12',
    )
  })

  it('회차마다 지문 표: 서버 값 그대로(들은 구간·재생/길이·재생 횟수·마지막 청취), 목소리는 들은 것만', async () => {
    renderAt('/teacher/classes/12/students/301')
    const headings = await screen.findAllByRole('heading', { level: 2 })
    // 서버가 준 순서(최근 먼저)
    expect(headings.map((h) => h.textContent)).toEqual([
      'Reading Day 5',
      'Reading Day 4',
      'Reading Day 3',
      'Reading Day 2',
      'Reading Day 1',
    ])

    const table = screen.getByRole('table', { name: 'Reading Day 5 지문 청취' })
    const rows = within(table).getAllByRole('row').slice(1)
    // 목소리 4개 × 지문 6 = 24 트랙 중 들은 것만: 지문 1(미국 여·영국 남), 지문 2(미국 남·미국 여),
    // 지문 3(섞어 완료 — 미국 여·영국 남 50%씩), 지문 4~6(미국 여)
    expect(rows).toHaveLength(9)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
      '지문 1 · 미국 여',
      '지문 1 · 영국 남',
      '지문 2 · 미국 여',
      '지문 2 · 미국 남',
      '지문 3 · 미국 여',
      '지문 3 · 영국 남',
      '지문 4 · 미국 여',
      '지문 5 · 미국 여',
      '지문 6 · 미국 여',
    ])
    // 모두 필수라 필수 칸은 없다
    expect(within(table).queryByRole('columnheader', { name: '필수' })).not.toBeInTheDocument()
    const first = rows[0]
    expect(first).toHaveTextContent('91%')
    expect(first).toHaveTextContent('완료')
    expect(first).toHaveTextContent('1:06 / 1:03')
    expect(first).toHaveTextContent('1회')
    expect(first).toHaveTextContent('12/19 21:10')
    expect(rows[1]).toHaveTextContent('35%')
    expect(rows[1]).not.toHaveTextContent('완료')

    const wordLine = screen.getAllByText('단어 카드 57 / 57')[0]
    expect(wordLine).toBeInTheDocument()
    expect(wordLine).not.toHaveTextContent('알아요')
  })

  it('진행 중 회차: 상태 알약 n / m, 하나도 안 들은 지문은 "안 들음" 한 줄', async () => {
    renderAt('/teacher/classes/12/students/303')
    const table = await screen.findByRole('table', { name: 'Reading Day 5 지문 청취' })
    const card = table.closest('section') as HTMLElement
    expect(within(card).getByText('진행 중 3 / 6')).toHaveAttribute('data-status', 'in_progress')
    const fourth = within(table).getByRole('row', { name: /지문 4 · 미국 여/ })
    expect(fourth).toHaveTextContent('40%')
    expect(fourth).not.toHaveTextContent('완료')
    const fifth = within(table).getByRole('row', { name: /지문 5 · 안 들음/ })
    expect(fifth).not.toHaveTextContent('0%')
    expect(within(table).queryByRole('row', { name: /지문 5 · 미국/ })).not.toBeInTheDocument()
    // 지문 2는 미국 남으로 완료, 미국 여는 절반
    expect(within(table).getByRole('row', { name: /지문 2 · 미국 남/ })).toHaveTextContent('완료')
    expect(within(table).getByRole('row', { name: /지문 2 · 미국 여/ })).toHaveTextContent('50%')
    expect(screen.getAllByText('단어 카드 20 / 57')[0]).toBeInTheDocument()
  })

  it('책 순서 회차(#295): 지문 줄을 교재 번호 순서·숫자로, 값은 그 지문의 것', async () => {
    // 목 Reading Day 2(L2-B1-02): 지문 no 1~6 = 교재 3·1·2·4·5·6번. 다 들은 학생
    renderAt('/teacher/classes/12/students/301')
    const table = await screen.findByRole('table', { name: 'Reading Day 2 지문 청취' })
    const rows = within(table).getAllByRole('row').slice(1)
    expect(rows.map((r) => within(r).getAllByRole('cell')[0].textContent)).toEqual([
      '지문 1 · 미국 여', // no 2
      '지문 1 · 미국 남',
      '지문 2 · 미국 여', // no 3(섞어 완료)
      '지문 2 · 영국 남',
      '지문 3 · 미국 여', // no 1
      '지문 3 · 영국 남',
      '지문 4 · 미국 여',
      '지문 5 · 미국 여',
      '지문 6 · 미국 여',
    ])
    // no 2는 미국 남으로 완료(92%), no 1은 미국 여로 완료(91%)
    expect(rows[1]).toHaveTextContent('92%')
    expect(rows[1]).toHaveTextContent('완료')
    expect(rows[4]).toHaveTextContent('91%')
    // 다른 회차(일반 제목)는 지문 번호 그대로
    const plain = within(screen.getByRole('table', { name: 'Reading Day 5 지문 청취' }))
      .getAllByRole('row')
      .slice(1)
    expect(within(plain[0]).getAllByRole('cell')[0]).toHaveTextContent('지문 1 · 미국 여')
    expect(plain[0]).toHaveTextContent('91%')
  })

  it('개인 코드 재발급: 확인 → 요청 → 새 코드는 화면에만(쿼리 캐시에 없음)', async () => {
    const user = userEvent.setup()
    const { client } = renderAt('/teacher/classes/12/students/301')
    await user.click(await screen.findByRole('button', { name: '개인 코드 재발급' }))

    const confirm = screen.getByRole('group', { name: '개인 코드 재발급 확인' })
    expect(confirm).toHaveTextContent('재발급하면 지금 개인 코드로는 들어갈 수 없습니다')
    // 확인 칸이 열리면 머리의 재발급 버튼은 숨는다
    expect(screen.queryByRole('button', { name: '개인 코드 재발급' })).not.toBeInTheDocument()
    expect(sent).toEqual([])

    await user.click(within(confirm).getByRole('button', { name: '재발급' }))
    const result = await screen.findByRole('status')
    const code = within(result).getByText(/^\d{4}$/).textContent ?? ''
    expect(result).toHaveTextContent(`김민준 새 개인 코드 ${code}`)
    expect(result).toHaveTextContent(
      "학생에게 바로 알려 주세요. 반 목록의 '카드 보기·인쇄'에서 다시 볼 수 있습니다",
    )
    // 결과 상자가 있어도 재발급 버튼은 상자 안이 아니라 제목과 같은 머리 줄에 다시 보인다
    const again = screen.getByRole('button', { name: '개인 코드 재발급' })
    expect(result).not.toContainElement(again)
    expect(again.parentElement).toContainElement(screen.getByRole('heading', { level: 1 }))
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/teacher/students/301/personal-code/regenerate',
        body: null,
      },
    ])
    expect(
      JSON.stringify(
        client
          .getQueryCache()
          .getAll()
          .map((q) => q.state.data),
      ),
    ).not.toContain(code)

    await user.click(within(result).getByRole('button', { name: '코드 닫기' }))
    expect(screen.queryByText(code)).not.toBeInTheDocument()
  })

  it('새 개인 코드를 적으면 그 번호로 재발급(본문 personalCode)', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/students/301')
    await user.click(await screen.findByRole('button', { name: '개인 코드 재발급' }))

    const confirm = screen.getByRole('group', { name: '개인 코드 재발급 확인' })
    const input = within(confirm).getByRole('textbox', { name: '새 개인 코드(선택)' })
    expect(input).toHaveAttribute('inputmode', 'numeric')
    expect(input).toHaveAttribute('maxlength', '4')
    expect(confirm).toHaveTextContent('비우면 자동 발급')
    await user.type(input, '0423')
    await user.click(within(confirm).getByRole('button', { name: '재발급' }))

    const result = await screen.findByRole('status')
    expect(result).toHaveTextContent('김민준 새 개인 코드 0423')
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/teacher/students/301/personal-code/regenerate',
        body: { personalCode: '0423' },
      },
    ])

    // 다시 열면 입력 칸은 비어 있다(평문을 남기지 않음)
    await user.click(screen.getByRole('button', { name: '개인 코드 재발급' }))
    expect(screen.getByRole('textbox', { name: '새 개인 코드(선택)' })).toHaveValue('')
  })

  it('409 PERSONAL_CODE_TAKEN: 칸 옆 문구, 결과 없음, 확인 칸 그대로', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/students/301')
    await user.click(await screen.findByRole('button', { name: '개인 코드 재발급' }))

    const confirm = screen.getByRole('group', { name: '개인 코드 재발급 확인' })
    const input = within(confirm).getByRole('textbox', { name: '새 개인 코드(선택)' })
    await user.type(input, STUDENT_MOCK.takenCode)
    await user.click(within(confirm).getByRole('button', { name: '재발급' }))

    expect(await within(confirm).findByText('이미 쓰는 개인 코드입니다')).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    expect(within(confirm).getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('형식 오류(400 personalCode)는 칸 옆에 서버 문구', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/students/301')
    await user.click(await screen.findByRole('button', { name: '개인 코드 재발급' }))

    const confirm = screen.getByRole('group', { name: '개인 코드 재발급 확인' })
    await user.type(within(confirm).getByRole('textbox', { name: '새 개인 코드(선택)' }), '12')
    await user.click(within(confirm).getByRole('button', { name: '재발급' }))

    expect(await within(confirm).findByText('숫자 4자리')).toBeInTheDocument()
    expect(within(confirm).getAllByRole('alert')).toHaveLength(1)
  })

  it('재발급 취소면 요청하지 않는다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/students/301')
    await user.click(await screen.findByRole('button', { name: '개인 코드 재발급' }))
    await user.click(screen.getByRole('button', { name: '취소' }))
    expect(screen.queryByRole('group', { name: '개인 코드 재발급 확인' })).not.toBeInTheDocument()
    expect(sent).toEqual([])
  })
})

describe('T-05 회차 상세', () => {
  it('그 반 진도표에 없는 회차(시작 회차 앞 회차 등)는 404 문구만 — 다시 시도 없음(BE #173)', async () => {
    renderAt('/teacher/classes/12/lessons/L2-B1-99')

    expect(await screen.findByRole('alert')).toHaveTextContent('회차를 찾을 수 없습니다')
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('학생 × 지문 열(목소리 4개를 한 칸에), 칸은 완료 ✓ · 들은 구간 % · 안 들음 —', async () => {
    renderAt('/teacher/classes/12/lessons/L2-B1-05')
    expect(
      await screen.findByRole('heading', { name: 'Reading Day 5', level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByText('12/19 (토) 수업 · L2-B1-05')).toBeInTheDocument()

    const table = screen.getByRole('table', { name: 'Reading Day 5 학생별 지문 완료' })
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((h) => h.textContent)
    expect(headers).toEqual([
      '학생',
      '상태',
      '지문 1',
      '지문 2',
      '지문 3',
      '지문 4',
      '지문 5',
      '지문 6',
    ])

    const pill = (label: string) => within(table).getByText(label).parentElement as HTMLElement
    // 칸은 서버 지문 요약(rows[].passages, BE #63) — 목소리 이름 없이 지문의 완료·들은 구간
    expect(pill('김민준 지문 1 완료 · 91%')).toHaveAttribute('data-status', 'completed')
    expect(pill('박지호 지문 2 완료 · 92%')).toHaveAttribute('data-status', 'completed')
    // 지문 3은 목소리를 섞어 완료(목 — 어느 목소리도 완료 아님) → 서버 지문 요약대로 ✓
    expect(pill('박지호 지문 3 완료 · 100%')).toHaveAttribute('data-status', 'completed')
    const partial = pill('박지호 지문 4 들은 구간 40%')
    expect(partial).toHaveAttribute('data-status', 'in_progress')
    expect(partial).toHaveTextContent('40%')
    expect(pill('박지호 지문 5 안 들음')).toHaveAttribute('data-status', 'open')

    const row = within(table).getByRole('row', { name: /박지호/ })
    expect(within(row).getByText('진행 중')).toHaveAttribute('data-status', 'in_progress')
    expect(within(row).getByRole('link', { name: '박지호' })).toHaveAttribute(
      'href',
      '/teacher/classes/12/students/303',
    )
  })

  it('지문 칸은 서버 passages 그대로 — 목소리를 섞어 완료(byTrack 모두 미완료)해도 ✓, %는 지문 coverage', async () => {
    const tracks = [1, 2, 3].flatMap((passageNo) =>
      (['us_w', 'uk_m'] as const).map((variant, i) => ({
        trackId: 9000 + passageNo * 10 + i,
        kind: 'passage' as const,
        passageNo,
        variant,
        required: true,
      })),
    )
    server.use(
      http.get('*/api/v1/teacher/classes/:classId/lessons/:code', () =>
        HttpResponse.json({
          lesson: { code: 'L2-B1-05', title: 'Reading Day 5', scheduledDate: '2026-12-19' },
          tracks,
          rows: [
            {
              student: { id: 301, name: '김민준' },
              status: 'in_progress',
              // 지문 1: 두 목소리 50%씩 — 합쳐서 완료 / 지문 2: 기준보다 낮아도 서버가 완료면 완료 / 지문 3: 합쳐 70%
              byTrack: {
                '9010': { coverage: 0.5, completed: false },
                '9011': { coverage: 0.5, completed: false },
                '9020': { coverage: 0.6, completed: false },
                '9030': { coverage: 0.4, completed: false },
                '9031': { coverage: 0.3, completed: false },
              },
              passages: [
                { no: 1, title: 'Passage 1', coverage: 1, completed: true },
                { no: 2, title: 'Passage 2', coverage: 0.6, completed: true },
                { no: 3, title: 'Passage 3', coverage: 0.7, completed: false },
              ],
            },
          ],
        }),
      ),
    )
    renderAt('/teacher/classes/12/lessons/L2-B1-05')
    const table = await screen.findByRole('table', { name: 'Reading Day 5 학생별 지문 완료' })
    const pill = (label: string) => within(table).getByText(label).parentElement as HTMLElement

    expect(pill('김민준 지문 1 완료 · 100%')).toHaveAttribute('data-status', 'completed')
    expect(pill('김민준 지문 2 완료 · 60%')).toHaveAttribute('data-status', 'completed')
    expect(pill('김민준 지문 3 들은 구간 70%')).toHaveTextContent('70%')
  })

  describe('책 순서 회차(#295) — 모든 지문 제목이 "교재 n번": 열 순서·이름을 교재 번호로', () => {
    /** 지문 no 1~3 = 교재 3·1·2번(네이비 꼴). 김민준: no 1 완료 100%, no 2 들은 구간 60%, no 3 안 들음 */
    function useBookLesson(titles: string[], withRows = true) {
      const tracks = [1, 2, 3].map((passageNo) => ({
        trackId: 9000 + passageNo * 10,
        kind: 'passage' as const,
        passageNo,
        variant: 'us_w',
        required: true,
      }))
      const coverage = [1, 0.6, 0]
      server.use(
        http.get('*/api/v1/teacher/classes/:classId/lessons/:code', () =>
          HttpResponse.json({
            lesson: { code: 'L2-B1-05', title: 'Reading Day 5', scheduledDate: '2026-12-19' },
            tracks,
            rows: withRows
              ? [
                  {
                    student: { id: 301, name: '김민준' },
                    status: 'in_progress',
                    byTrack: {},
                    passages: titles.map((title, i) => ({
                      no: i + 1,
                      title,
                      coverage: coverage[i],
                      completed: coverage[i] === 1,
                    })),
                  },
                ]
              : [],
          }),
        ),
      )
    }
    const table = () => screen.findByRole('table', { name: 'Reading Day 5 학생별 지문 완료' })
    const passageHeaders = async () =>
      within(await table())
        .getAllByRole('columnheader')
        .slice(2)
        .map((h) => h.textContent)
    /** 김민준 줄의 지문 칸을 왼쪽부터 — 읽는 이름 */
    const cells = async () =>
      within(within(await table()).getByRole('row', { name: /김민준/ }))
        .getAllByText(/^김민준 지문/)
        .map((el) => el.textContent)

    it('열은 교재 번호 순서, 칸은 그 지문의 값(지문 1 = 교재 1번 = no 2)', async () => {
      useBookLesson(['교재 3번', '교재 1번', '교재 2번'])
      renderAt('/teacher/classes/12/lessons/L2-B1-05')
      expect(await passageHeaders()).toEqual(['지문 1', '지문 2', '지문 3'])
      expect(await cells()).toEqual([
        '김민준 지문 1 들은 구간 60%', // no 2
        '김민준 지문 2 안 들음', // no 3
        '김민준 지문 3 완료 · 100%', // no 1
      ])
    })

    it('교재 번호가 지문 번호 범위 밖이어도 그 숫자로(교재 7·5·6번)', async () => {
      useBookLesson(['교재 7번', '교재 5번', '교재 6번'])
      renderAt('/teacher/classes/12/lessons/L2-B1-05')
      expect(await passageHeaders()).toEqual(['지문 5', '지문 6', '지문 7'])
      expect(await cells()).toEqual([
        '김민준 지문 5 들은 구간 60%',
        '김민준 지문 6 안 들음',
        '김민준 지문 7 완료 · 100%',
      ])
    })

    it('일부만 "교재 n번"이면 받은 순서·지문 번호 그대로', async () => {
      useBookLesson(['교재 3번', '교재 1번', 'Extra Reading'])
      renderAt('/teacher/classes/12/lessons/L2-B1-05')
      expect(await passageHeaders()).toEqual(['지문 1', '지문 2', '지문 3'])
      expect(await cells()).toEqual([
        '김민준 지문 1 완료 · 100%',
        '김민준 지문 2 들은 구간 60%',
        '김민준 지문 3 안 들음',
      ])
    })

    it('교재 번호가 겹치면 받은 순서·지문 번호 그대로', async () => {
      useBookLesson(['교재 2번', '교재 2번', '교재 1번'])
      renderAt('/teacher/classes/12/lessons/L2-B1-05')
      expect(await cells()).toEqual([
        '김민준 지문 1 완료 · 100%',
        '김민준 지문 2 들은 구간 60%',
        '김민준 지문 3 안 들음',
      ])
    })

    it('학생이 없는 반은 제목을 알 수 없어 지문 번호 열 그대로', async () => {
      useBookLesson(['교재 3번', '교재 1번', '교재 2번'], false)
      renderAt('/teacher/classes/12/lessons/L2-B1-05')
      expect(await passageHeaders()).toEqual(['지문 1', '지문 2', '지문 3'])
      expect(within(await table()).getByText('학생이 없습니다')).toBeInTheDocument()
    })
  })

  it('수업일이 null이면(진도표에 휴강 행만) 날짜 대신 "수업일 없음"', async () => {
    server.use(
      http.get('*/api/v1/teacher/classes/:classId/lessons/:code', () =>
        HttpResponse.json({
          lesson: { code: 'L2-B1-05', title: 'Reading Day 5', scheduledDate: null },
          tracks: [],
          rows: [],
        }),
      ),
    )
    renderAt('/teacher/classes/12/lessons/L2-B1-05')
    expect(
      await screen.findByRole('heading', { name: 'Reading Day 5', level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByText('수업일 없음 · L2-B1-05')).toBeInTheDocument()
  })
})

describe('T-06 진도표', () => {
  const table = () => screen.findByRole('table', { name: '진도표' })

  it('24회 목록, 지난·예정 수업은 날짜·휴강·메모(휴강 행은 메모만)', async () => {
    renderAt('/teacher/classes/12/sessions')
    const t = await table()
    expect(within(t).getAllByRole('row')).toHaveLength(1 + 24)
    expect(
      await screen.findByRole('heading', { name: '겨울 그린 A반 진도표', level: 1 }),
    ).toBeInTheDocument()

    const first = within(t).getByRole('row', { name: /^1회/ })
    expect(first).toHaveTextContent('12/10 (목)')
    expect(first).toHaveTextContent('지난 수업')
    // 지난 수업도 날짜·휴강(BE #117)
    expect(within(first).getByRole('button', { name: '1회 날짜 바꾸기' })).toBeInTheDocument()
    expect(within(first).getByRole('button', { name: '1회 휴강' })).toBeInTheDocument()
    expect(within(first).getByRole('button', { name: '1회 메모' })).toBeInTheDocument()

    const fifth = within(t).getByRole('row', { name: /^5회/ })
    expect(fifth).toHaveTextContent('예정')
    expect(within(fifth).getByRole('button', { name: '5회 날짜 바꾸기' })).toBeInTheDocument()
    expect(within(fifth).getByRole('button', { name: '5회 휴강' })).toBeInTheDocument()
    expect(within(fifth).getByRole('button', { name: '5회 메모' })).toBeInTheDocument()
  })

  // TCH-05 지난 행 편집(BE #117, ADR 0049) — 회차가 다시 잠기거나 한꺼번에 열리는 경우는 서버 경고가 없어 패널 안내로
  const PAST_DATE_NOTICE = '새 날짜가 오늘 이후면 이 회차는 새 날짜가 될 때까지 학생에게 잠깁니다'
  const PAST_SHIFT_NOTICE = '다음 수업 날짜 이후로 옮기려면 ‘이후 수업도 같이 밀기’를 켜야 하며'
  const PULL_NOTICE =
    '같이 밀면 이후 수업이 새 날짜의 다음 수업일부터 차례로 다시 잡힙니다. 날짜가 오늘 이전이 된 회차는 학생에게 바로 열립니다'
  const PAST_CANCEL_NOTICE =
    '이미 열린 회차도 밀린 날짜가 오늘 이후가 되면 그날까지 학생에게 다시 잠깁니다'

  it('지난 수업 날짜 바꾸기: 다시 잠김 안내, 앞으로 당기며 밀 때만 한꺼번에 열림 안내', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '4회 날짜 바꾸기' }))
    const panel = screen.getByRole('region', { name: '4회 날짜 바꾸기' })

    expect(panel).toHaveTextContent(PAST_DATE_NOTICE)
    expect(panel).toHaveTextContent(PAST_SHIFT_NOTICE)
    expect(panel).not.toHaveTextContent(PULL_NOTICE)

    // 지금 날짜(12/17)보다 앞 + 밀기 켬 → 한꺼번에 열림 안내
    fireEvent.change(within(panel).getByLabelText('새 날짜'), { target: { value: '2026-12-16' } })
    expect(panel).toHaveTextContent(PULL_NOTICE)
    // 입력에 따라 나타나는 안내는 늘 있는 알림 자리(aria-live) 안에
    expect(within(panel).getByText(PULL_NOTICE).closest('[aria-live="polite"]')).not.toBeNull()
    // 밀기를 끄면 뒤 회차는 그대로라 안내를 내린다
    await user.click(within(panel).getByLabelText('이후 수업도 같이 밀기'))
    expect(panel).not.toHaveTextContent(PULL_NOTICE)

    await user.click(within(panel).getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('status')).toHaveTextContent('4회 날짜를 12/16 (수)로 바꿈')
    expect(sent).toEqual([
      {
        method: 'PATCH',
        path: '/api/v1/teacher/classes/12/sessions/4',
        body: { scheduledDate: '2026-12-16', shiftFollowing: false },
      },
    ])
    expect(within(await table()).getByRole('row', { name: /^4회/ })).toHaveTextContent('12/16 (수)')
  })

  it('예정 수업 날짜 바꾸기에는 다시 잠김 안내가 없다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 날짜 바꾸기' }))
    const panel = screen.getByRole('region', { name: '6회 날짜 바꾸기' })

    expect(panel).not.toHaveTextContent(PAST_DATE_NOTICE)
    expect(panel).not.toHaveTextContent(PAST_SHIFT_NOTICE)
    fireEvent.change(within(panel).getByLabelText('새 날짜'), { target: { value: '2026-12-23' } })
    expect(panel).not.toHaveTextContent(PULL_NOTICE)
  })

  it('지난 수업 휴강: 다시 잠김 안내 → 요청 → 응답 진도표', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '2회 휴강' }))
    const panel = screen.getByRole('region', { name: '2회 휴강' })

    expect(panel).toHaveTextContent(PAST_CANCEL_NOTICE)
    await user.click(within(panel).getByRole('button', { name: '휴강하기' }))

    expect(await screen.findByRole('status')).toHaveTextContent('2회(Reading Day 2) 휴강함')
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/teacher/classes/12/sessions/2/cancel',
        body: { shiftFollowing: true },
      },
    ])
    expect(within(await table()).getByRole('row', { name: /^2회/ })).toHaveTextContent('휴강')
  })

  it('예정 수업 휴강에는 지난 수업 안내가 없다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '5회 휴강' }))
    expect(screen.getByRole('region', { name: '5회 휴강' })).not.toHaveTextContent(
      PAST_CANCEL_NOTICE,
    )
  })

  it('휴강: 확인 칸 → 요청(shiftFollowing true) → 응답 진도표 그대로(휴강 행 + 뒤로 밀림)', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '5회 휴강' }))

    const panel = screen.getByRole('region', { name: '5회 휴강' })
    // 표 위에 열리므로 제목으로 포커스가 온다(아래 행에서 눌러도 보이게)
    expect(within(panel).getByRole('heading', { name: '5회 휴강' })).toHaveFocus()
    expect(panel).toHaveTextContent('이 회차부터 뒤 수업 날짜가 모두 다음 수업일로 밀립니다')
    await user.type(within(panel).getByLabelText('메모(휴강 이유)'), ' 내신 ')
    await user.click(within(panel).getByRole('button', { name: '휴강하기' }))

    expect(await screen.findByRole('status')).toHaveTextContent('5회(Reading Day 5) 휴강함')
    expect(sent).toEqual([
      {
        method: 'POST',
        path: '/api/v1/teacher/classes/12/sessions/5/cancel',
        body: { note: '내신', shiftFollowing: true },
      },
    ])
    const t = await table()
    expect(within(t).getAllByRole('row')).toHaveLength(1 + 25)
    const cancelled = within(t).getByRole('row', { name: /^5회/ })
    expect(cancelled).toHaveTextContent('휴강')
    expect(cancelled).toHaveTextContent('내신')
    // 휴강 행은 메모만(서버가 휴강 행 메모도 받음)
    expect(
      within(cancelled)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['5회 메모'])
    // 휴강 행은 회색 배경(흐린 행)이고 줄 긋기 없음 — 회차는 다음 행으로 옮겨 갔을 뿐
    expect(cancelled.className).toMatch(/muted/)
    expect(cancelled.querySelector('s, del')).toBeNull()
    const moved = within(t).getByRole('row', { name: /^6회/ })
    expect(moved).not.toHaveAttribute('class')
    expect(moved).toHaveTextContent('12/22 (화)')
    expect(moved).toHaveTextContent('Reading Day 5')
    expect(screen.queryByRole('region', { name: '5회 휴강' })).not.toBeInTheDocument()

    // 매트릭스로 가면 머리글은 회차 번호 — Day 5 열이 밀린 날짜(12/22), 휴강 행은 열이 없다
    await user.click(await screen.findByRole('link', { name: '← 겨울 그린 A반 청취 현황' }))
    const matrix = await screen.findByRole('table', { name: '학생별 회차 청취 현황' })
    const headers = within(matrix)
      .getAllByRole('columnheader')
      .map((h) => h.textContent)
    expect(headers.slice(1, 6)).toEqual([
      'Day 1 12/10',
      'Day 2 12/12',
      'Day 3 12/15',
      'Day 4 12/17 지금 회차',
      'Day 5 12/22',
    ])
    // 휴강 행이 seq를 하나 차지해 25행 — 마지막 행(seq 25)이 든 4번째 묶음 탭이 생긴다.
    // 탭 이름은 seq 순서 번호(겨울 4)가 아니라 그 묶음 회차의 서버 묶음 이름(BE #179) —
    // 밀린 회차는 제 묶음 이름 그대로라 가운데 두 탭은 묶음 둘이 걸친다. 작은 글자는 실제 회차
    const tabs = within(await screen.findByRole('group', { name: '회차 묶음' }))
      .getAllByRole('button')
      .map((b) => b.textContent)
    expect(tabs).toEqual([
      '겨울 11~7회',
      '겨울 1 · 겨울 28~15회',
      '겨울 2 · 겨울 316~23회',
      '겨울 324회',
    ])
  })

  it('휴강에서 있던 메모를 비우면 빈 글자(메모 없음)로, 그대로면 note를 빼고 보낸다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 메모' }))
    await user.type(screen.getByLabelText('메모'), '시험 주간')
    await user.click(screen.getByRole('button', { name: '저장' }))
    await screen.findByRole('status')

    await user.click(within(await table()).getByRole('button', { name: '6회 휴강' }))
    const input = screen.getByLabelText('메모(휴강 이유)')
    expect(input).toHaveValue('시험 주간')
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: '휴강하기' }))
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]?.body).toEqual({ note: '', shiftFollowing: true })
    await vi.waitFor(() =>
      expect(screen.getByRole('row', { name: /^6회/ })).not.toHaveTextContent('시험 주간'),
    )
  })

  it('휴강 행 메모는 note만 보낸다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '5회 휴강' }))
    await user.click(screen.getByRole('button', { name: '휴강하기' }))
    await screen.findByRole('status')

    await user.click(within(await table()).getByRole('button', { name: '5회 메모' }))
    await user.type(screen.getByLabelText('메모'), '학교 행사')
    await user.click(screen.getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('status')).toHaveTextContent('5회 메모 저장함')
    expect(sent[1]).toEqual({
      method: 'PATCH',
      path: '/api/v1/teacher/classes/12/sessions/5',
      body: { note: '학교 행사' },
    })
    const row = within(await table()).getByRole('row', { name: /^5회/ })
    expect(row).toHaveTextContent('휴강')
    expect(row).toHaveTextContent('학교 행사')
  })

  it('교재 사용 기간이 아니면 메모만 바꿔도 서버 거절(403 LICENSE_INACTIVE) 문구를 보인다', async () => {
    server.use(
      http.patch('*/api/v1/teacher/classes/12/sessions/:seq', () =>
        HttpResponse.json(
          { code: 'LICENSE_INACTIVE', title: '사용 기간이 아니에요', status: 403 },
          { status: 403, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 메모' }))
    await user.type(screen.getByLabelText('메모'), '시험 주간')
    await user.click(screen.getByRole('button', { name: '저장' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('사용 기간이 아니에요')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('날짜 바꾸기: 이후 수업 밀기 기본 켬, 응답대로 다시 그림', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 날짜 바꾸기' }))

    const panel = screen.getByRole('region', { name: '6회 날짜 바꾸기' })
    expect(within(panel).getByLabelText('이후 수업도 같이 밀기')).toBeChecked()
    fireEvent.change(within(panel).getByLabelText('새 날짜'), { target: { value: '2026-12-23' } })
    await user.click(within(panel).getByRole('button', { name: '저장' }))

    expect(await screen.findByRole('status')).toHaveTextContent('6회 날짜를 12/23 (수)로 바꿈')
    expect(sent).toEqual([
      {
        method: 'PATCH',
        path: '/api/v1/teacher/classes/12/sessions/6',
        // 메모를 건드리지 않았으면 note를 보내지 않는다("" = 지움이라)
        body: { scheduledDate: '2026-12-23', shiftFollowing: true },
      },
    ])
    const t = await table()
    expect(within(t).getByRole('row', { name: /^6회/ })).toHaveTextContent('12/23 (수)')
    // 뒤 수업은 새 날짜의 다음 수업일(목)부터 차례로 — 서버 규칙(BE #42), 목도 같게
    expect(within(t).getByRole('row', { name: /^7회/ })).toHaveTextContent('12/24 (목)')
  })

  it('밀기를 끄면 shiftFollowing false로 보낸다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 날짜 바꾸기' }))
    const panel = screen.getByRole('region', { name: '6회 날짜 바꾸기' })
    await user.click(within(panel).getByLabelText('이후 수업도 같이 밀기'))
    fireEvent.change(within(panel).getByLabelText('새 날짜'), { target: { value: '2026-12-23' } })
    await user.click(within(panel).getByRole('button', { name: '저장' }))
    await screen.findByRole('status')
    expect(sent[0]?.body).toEqual({ scheduledDate: '2026-12-23', shiftFollowing: false })
  })

  it('날짜 오류(400 scheduledDate)는 날짜 칸 옆에 하나만 — 패널은 열린 채', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 날짜 바꾸기' }))
    const panel = screen.getByRole('region', { name: '6회 날짜 바꾸기' })
    const input = within(panel).getByLabelText('새 날짜')

    // 반 시작일(12/10)보다 앞 — 시작일은 교사 API에 없어 날짜 칸 min 대신 서버 문구(BE #117)
    fireEvent.change(input, { target: { value: '2026-12-01' } })
    await user.click(within(panel).getByRole('button', { name: '저장' }))
    expect(
      await within(panel).findByText('반 시작일(2026-12-10)보다 앞 날짜는 고를 수 없어요'),
    ).toBeInTheDocument()
    expect(input).toHaveAttribute('aria-invalid', 'true')
    // 칸 옆 문구 하나만(폼 아래에 같은 오류를 또 보이지 않음)
    expect(within(panel).getAllByRole('alert')).toHaveLength(1)

    // 앞 수업(5회 12/19)과 같은 날 — 서버는 순서 위반도 scheduledDate 칸 오류로 준다
    fireEvent.change(input, { target: { value: '2026-12-19' } })
    await user.click(within(panel).getByRole('button', { name: '저장' }))
    expect(await within(panel).findByText('앞 수업보다 뒤 날짜로 골라 주세요')).toBeInTheDocument()
    expect(within(panel).getAllByRole('alert')).toHaveLength(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('지난 수업 메모 저장은 note만 보낸다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '2회 메모' }))
    const panel = screen.getByRole('region', { name: '2회 메모' })
    await user.type(within(panel).getByLabelText('메모'), '보강 필요')
    await user.click(within(panel).getByRole('button', { name: '저장' }))
    expect(await screen.findByRole('status')).toHaveTextContent('2회 메모 저장함')
    expect(sent[0]?.body).toEqual({ note: '보강 필요' })
    expect(within(await table()).getByRole('row', { name: /^2회/ })).toHaveTextContent('보강 필요')
  })

  it('메모를 비우고 저장하면 빈 글자로 지운다(null 아님)', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '2회 메모' }))
    await user.type(screen.getByLabelText('메모'), '보강 필요')
    await user.click(screen.getByRole('button', { name: '저장' }))
    await screen.findByRole('status')

    await user.click(within(await table()).getByRole('button', { name: '2회 메모' }))
    const input = screen.getByLabelText('메모')
    expect(input).toHaveValue('보강 필요')
    await user.clear(input)
    await user.click(screen.getByRole('button', { name: '저장' }))
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]?.body).toEqual({ note: '' })
    await vi.waitFor(() =>
      expect(screen.getByRole('row', { name: /^2회/ })).not.toHaveTextContent('보강 필요'),
    )
  })

  it('날짜 바꾸기에서 메모를 고치면 note도 같이, 휴강은 메모가 비면 note를 빼고 보낸다', async () => {
    const user = userEvent.setup()
    renderAt('/teacher/classes/12/sessions')
    await user.click(within(await table()).getByRole('button', { name: '6회 날짜 바꾸기' }))
    const panel = screen.getByRole('region', { name: '6회 날짜 바꾸기' })
    fireEvent.change(within(panel).getByLabelText('새 날짜'), { target: { value: '2026-12-23' } })
    await user.type(within(panel).getByLabelText(/메모/), '시험 주간')
    await user.click(within(panel).getByRole('button', { name: '저장' }))
    await screen.findByRole('status')
    expect(sent[0]?.body).toEqual({
      scheduledDate: '2026-12-23',
      shiftFollowing: true,
      note: '시험 주간',
    })

    await user.click(within(await table()).getByRole('button', { name: '7회 휴강' }))
    await user.click(screen.getByRole('button', { name: '휴강하기' }))
    await vi.waitFor(() => expect(sent).toHaveLength(2))
    expect(sent[1]?.body).toEqual({ shiftFollowing: true })
  })
})
