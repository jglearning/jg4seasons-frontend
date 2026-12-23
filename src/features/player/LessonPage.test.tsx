import { onlineManager } from '@tanstack/react-query'
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { delay, http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { routes } from '../../app/routes'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { buildLessonDetail, LESSON_MOCK, resetLessonMock } from '../../mocks/lessonData'
import { server } from '../../mocks/node'
import { hold } from '../../test/hold'
import { renderRoutes } from '../../test/render'
import { formatHeardAmount } from './heardAmount'
import { mapRanges } from './voiceMap'

// jsdom은 오디오를 재생하지 못한다 — 재생 위치·상태를 요소에 직접 두고 이벤트를 흉내 낸다(브라우저 순서대로)
type FakeAudio = HTMLAudioElement & {
  currentTime: number
  paused: boolean
  ended: boolean
  duration: number
}

let beacon: ReturnType<typeof vi.fn<(url: string, body: Blob) => boolean>>
let play: ReturnType<typeof vi.spyOn>
// keepalive는 MSW가 요청을 다시 만들며 잃는다 — sendFlush 단위 테스트(flushApi.test)에서 본다
let flushBodies: Array<Record<string, unknown>>

beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
  resetLessonMock()
  setMockSession('student')
  vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {})
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {})
  play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  beacon = vi.fn(() => true)
  Object.defineProperty(Navigator.prototype, 'sendBeacon', {
    value: beacon,
    configurable: true,
    writable: true,
  })
  flushBodies = []
  server.events.on('request:start', async ({ request }) => {
    if (new URL(request.url).pathname.endsWith('/listening/flush')) {
      flushBodies.push(JSON.parse(await request.clone().text()))
    }
  })
})

afterEach(() => {
  server.events.removeAllListeners()
  delete (Navigator.prototype as { sendBeacon?: unknown }).sendBeacon
  delete (navigator as { mediaSession?: unknown }).mediaSession
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
  vi.unstubAllGlobals()
})

function renderLesson(code: string = LESSON_MOCK.code, options: { strict?: boolean } = {}) {
  return renderRoutes(routes, { initialEntries: [`/lessons/${code}`], ...options })
}

function audio(): FakeAudio {
  const element = document.querySelector('audio') as FakeAudio
  if (!Object.getOwnPropertyDescriptor(element, 'currentTime')) {
    for (const [key, value] of Object.entries({
      currentTime: 0,
      paused: true,
      ended: false,
      duration: NaN,
    })) {
      Object.defineProperty(element, key, { value, writable: true })
    }
  }
  return element
}

function fire(target: EventTarget, type: string) {
  act(() => {
    target.dispatchEvent(new Event(type))
  })
}

/** from초부터 to초까지 듣는다(멈추지 않음) */
function listen(from: number, to: number) {
  const element = audio()
  element.currentTime = from
  element.paused = false
  element.ended = false
  fire(element, 'playing')
  element.currentTime = to
  fire(element, 'timeupdate')
}

/** 재생 중에 위치가 바뀌었다(timeupdate) */
function reach(seconds: number) {
  const element = audio()
  element.currentTime = seconds
  fire(element, 'timeupdate')
}

/** 지금 트랙을 끝까지(브라우저처럼 pause → ended) */
function finish(at: number) {
  const element = audio()
  element.currentTime = at
  fire(element, 'timeupdate')
  element.paused = true
  element.ended = true
  fire(element, 'pause')
  fire(element, 'ended')
}

/** 음원 정보가 왔다(loadedmetadata) */
function metadata(seconds: number) {
  const element = audio()
  element.duration = seconds
  fire(element, 'loadedmetadata')
}

async function beaconBody(index: number) {
  return JSON.parse(await beacon.mock.calls[index][1].text())
}

type VoiceCode = 'us_w' | 'us_m' | 'uk_w' | 'uk_m'
/** 지문 no의 그 목소리 문장 시각(초) — 목과 같은 값 */
const startOf = (no: number, s: number, variant: VoiceCode = 'us_w') =>
  LESSON_MOCK.timings(no, variant)[s - 1][0] / 1000
const seconds = (no: number, variant: VoiceCode = 'us_w') =>
  LESSON_MOCK.durationMs(no, variant) / 1000

/** 화면이 뜨기를 기다리고, 오디오 요소를 흉내 낼 준비를 한다(jsdom은 currentTime 쓰기를 무시한다) */
async function heading() {
  const found = await screen.findByRole('heading', { name: 'Reading Day 5' })
  audio()
  return found
}
/** 문장 상자(버튼) — 이름은 "문장 n[ · 들음], 영어 문장" */
const sentence = (no: number) =>
  screen.getByRole('button', { name: new RegExp(`^문장 ${no}( ·|,)`) })
const sentences = () => screen.getAllByRole('button', { name: /^문장 \d+( ·|,)/ })
const heardNos = () =>
  screen
    .queryAllByRole('button', { name: /^문장 \d+ · 들음,/ })
    .map((b) => Number(/문장 (\d+) · 들음,/.exec(b.textContent ?? '')?.[1]))
/** 듣기 카드(지금 지문) */
const player = () => screen.getByRole('region', { name: /^지문 \d+ 듣기$/ })
const rates = () => screen.getByRole('group', { name: '속도' })
/** 음성 버튼 — 이름은 늘 지금 고른 음성 */
const voiceButton = () => screen.getByRole('button', { name: /^음성 고르기, 지금 / })
/** 음성 시트를 열어 그 음성을 고르고 "이 음성으로 듣기" */
async function chooseVoice(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(voiceButton())
  const sheet = screen.getByRole('dialog', { name: '음성 고르기' })
  await user.click(within(sheet).getByRole('radio', { name: new RegExp(`^${label}`) }))
  await user.click(within(sheet).getByRole('button', { name: '이 음성으로 듣기' }))
}
/** 서버가 "지문을 다 들었다"(6 / 6)고 주는 회차 — 복습이 열린다. 지문 5의 트랙 값은 그대로(첫 화면은 지문 5) */
function reviewOpenMock() {
  server.use(
    http.get('*/api/v1/student/lessons/:code', () => {
      const detail = buildLessonDetail(LESSON_MOCK.code)
      detail.completion.passagesDone = detail.completion.passagesTotal
      detail.completion.status = 'completed'
      return HttpResponse.json(detail)
    }),
  )
}
/** 복습 본문을 펼친다(열려 있을 때) */
function openReview() {
  act(() => {
    screen.getByRole('button', { name: '복습하기 · 본문 보며 듣기' }).click()
  })
}
const testCard = player
/** 문장 고르기 칸(문장 위치의 숫자) */
const sentencePick = () =>
  within(player()).getByRole<HTMLSelectElement>('combobox', { name: '문장 고르기' })
/** 화면의 문장 위치 "n / m" — n은 고르기 칸의 값, "/ m"은 그 옆 글자 */
const position = () =>
  `${Number(sentencePick().value) + 1} ${sentencePick().parentElement?.nextElementSibling?.textContent}`
const nudge = () => screen.queryByRole('status')

describe('S-05 화면', () => {
  it('머리 줄(뒤로·이름·홈)·지문 번호(서버 완료)·첫 미완료 지문·듣기 카드', async () => {
    renderLesson()
    await heading()

    expect(screen.getByText('지문 듣기 4 / 6')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument()
    expect(await screen.findByText('김민준')).toBeInTheDocument() // /me
    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
    const tabs = screen.getByRole('navigation', { name: '지문 고르기' })
    expect(within(tabs).getByRole('button', { name: '지문 4 완료' })).toBeInTheDocument()
    expect(within(tabs).getByRole('button', { name: '지문 5 듣는 중' })).toHaveAttribute(
      'aria-current',
      'true',
    )
    expect(within(tabs).getByRole('button', { name: '지문 6 아직 안 들음' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(5) })).toBeInTheDocument()
    // 듣기 방식 탭·하단 고정 플레이어는 없다(v0.2). 본문 없이 책을 펴고 듣는다. 복습은 잠김(서버 4 / 6)
    expect(screen.queryByRole('tab')).not.toBeInTheDocument()
    expect(screen.queryByRole('region', { name: '플레이어' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /10초/ })).not.toBeInTheDocument()
    expect(screen.getByText(/복습은 지문 6개를 다 들으면 열려요 · 4 \/ 6/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^복습하기/ })).not.toBeInTheDocument()
    expect(player()).toHaveTextContent('지문 5 · 1:23')
    expect(player()).toHaveTextContent('책 5번 지문을 펴고 들어요')
    expect(position()).toBe('1 / 9')
    expect(screen.getByRole('img', { name: '문장 9개' })).toBeInTheDocument() // 재생 전에는 지금 문장 없음
    expect(screen.queryByText(LESSON_MOCK.sentence(5, 1))).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /^문장 \d+( ·|,)/ })).toHaveLength(0)

    // 처음 음성은 미국 여성(A5 — 저장 전). 속도는 1.0
    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 미국 여성')
    expect(within(rates()).getByRole('button', { name: '1.0' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(player()).toHaveTextContent('들은 구간 30%') // 서버 coverage 0.30
    expect(player()).toHaveTextContent('90%면 완료') // 서버 completion.threshold
    expect(screen.getByRole('button', { name: '처음부터 듣기' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '다음 지문' })).toBeInTheDocument()
    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'us_w')}.wav`)
    expect(audio().playbackRate).toBe(1)
    expect(play).not.toHaveBeenCalled()
  })

  it('복습(열렸을 때): 문장 상자, "들음" 점은 서버 heardRanges가 문장의 80% 이상 덮은 문장(지문 5: 1~3)', async () => {
    reviewOpenMock()
    const user = userEvent.setup()
    renderLesson()
    await heading()
    openReview()

    expect(sentences()).toHaveLength(9)
    expect(sentence(1)).toHaveTextContent(LESSON_MOCK.sentence(5, 1))
    // 재생 전에는 강조된 문장이 없다
    for (const row of sentences()) expect(row).not.toHaveAttribute('aria-current')
    expect(heardNos()).toEqual([1, 2, 3])
    await user.click(screen.getByRole('button', { name: '지문 1 완료' }))
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(1) })).toBeInTheDocument()
    expect(heardNos()).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  // 받기 전 상태(와이어프레임 S05_Before, #139): ① 불러오는 중 ② 인터넷 끊김 ③ 잠김 ④ 사용 기간 아님 ⑤ 서버 오류.
  // 바탕은 회차 코드의 레벨, ②⑤는 alert + 주 버튼 "다시 시도", ③④(그 밖 4xx)는 status + "회차 목록으로"
  describe('받기 전 상태(S05_Before)', () => {
    function problemResponse(status: number, body: Record<string, unknown>) {
      return HttpResponse.json(
        { status, requestId: 'req-1', ...body },
        { status, headers: { 'Content-Type': 'application/problem+json' } },
      )
    }

    it('① 불러오는 중: 처음 300ms는 머리 줄만, 그 뒤 듣기 화면 뼈대와 "불러오는 중이에요" — 바탕은 회차 레벨', async () => {
      server.use(http.get('*/api/v1/student/lessons/:code', () => hold()))
      renderLesson()

      expect(await screen.findByRole('button', { name: '뒤로' })).toBeInTheDocument()
      expect(document.documentElement).toHaveAttribute('data-level', 'green')
      // 머리 줄이 보이고 150ms가 지나도 아직 뼈대는 없다(300ms 뒤에 나온다)
      await act(() => new Promise((resolve) => setTimeout(resolve, 150)))
      expect(screen.queryByText('불러오는 중이에요')).not.toBeInTheDocument()

      const loading = await screen.findByRole('status', { name: '불러오는 중' })
      expect(loading).toHaveTextContent('불러오는 중이에요')
      // 뼈대는 누를 수 없다
      expect(within(loading).queryAllByRole('button')).toHaveLength(0)
    })

    it('② 인터넷 끊김(연결 오류): 제목·보조 글·주 버튼 "다시 시도" → 다시 받으면 화면', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      let fail = true
      server.use(
        http.get('*/api/v1/student/lessons/:code', () => (fail ? HttpResponse.error() : undefined)),
      )
      const user = userEvent.setup()
      renderLesson()

      const panel = await screen.findByRole('alert', {}, { timeout: 3000 })
      expect(within(panel).getByText('인터넷이 끊겼어요')).toBeInTheDocument()
      expect(within(panel).getByText('연결을 확인하고 다시 시도해 주세요')).toBeInTheDocument()
      // 상태는 색만이 아니라 아이콘 모양으로도 구분된다
      expect(panel.querySelector('svg.lucide-wifi-off')).not.toBeNull()
      fail = false
      await user.click(screen.getByRole('button', { name: '다시 시도' }))
      expect(await heading()).toBeInTheDocument()
    })

    // 주소로 바로 열면 그 앞의 로그인 확인(RequireSession)이 먼저 멈춘다 — 앱 안에서 회차로 오는 사이에 끊긴 경우
    it('② 인터넷 끊김(오프라인으로 멈춤): 같은 화면, 연결이 돌아오면 다시 받아 화면', async () => {
      const { router } = renderRoutes(routes, { initialEntries: ['/settings'] })
      await screen.findByRole('heading', { level: 1 })
      onlineManager.setOnline(false)
      try {
        await act(() => router.navigate(`/lessons/${LESSON_MOCK.code}`))

        const panel = await screen.findByRole('alert')
        expect(within(panel).getByText('인터넷이 끊겼어요')).toBeInTheDocument()
        expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
      } finally {
        onlineManager.setOnline(true)
      }
      expect(await heading()).toBeInTheDocument()
    })

    it('③ 잠긴 회차(423): 서버 title은 제목, detail은 보조 글(status) — 흰 버튼 "회차 목록으로", 다시 시도 없음', async () => {
      renderLesson('L2-B1-08')

      const panel = await screen.findByRole('status')
      expect(within(panel).getByText('아직 열리지 않은 회차예요')).toBeInTheDocument()
      expect(within(panel).getByText('수업일이 되면 열려요')).toBeInTheDocument()
      expect(panel.querySelector('svg.lucide-lock')).not.toBeNull()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      expect(screen.getByRole('link', { name: '회차 목록으로' })).toHaveAttribute(
        'href',
        '/lessons',
      )
      expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument()
      // 기다려야 풀려 흰 버튼
      expect(screen.getByRole('link', { name: '회차 목록으로' }).className).toMatch(/secondary/)
      expect(document.documentElement).toHaveAttribute('data-level', 'green')
    })

    it('④ 사용 기간 아님(403): 보조 글이 제목과 같으면(백엔드가 detail을 비우면 title로 채운다) 한 번만', async () => {
      server.use(
        http.get('*/api/v1/student/lessons/:code', () =>
          problemResponse(403, {
            code: 'LICENSE_INACTIVE',
            title: '사용 기간이 아니에요',
            detail: '사용 기간이 아니에요',
          }),
        ),
      )
      renderLesson()

      const panel = await screen.findByRole('status')
      expect(within(panel).getAllByText('사용 기간이 아니에요')).toHaveLength(1)
      expect(panel.querySelector('svg.lucide-calendar-x')).not.toBeNull()
      expect(screen.getByRole('link', { name: '회차 목록으로' })).toHaveAttribute(
        'href',
        '/lessons',
      )
    })

    it('④ 보조 글이 없으면 제목만', async () => {
      server.use(
        http.get('*/api/v1/student/lessons/:code', () =>
          problemResponse(403, { code: 'LICENSE_INACTIVE', title: '사용 기간이 아니에요' }),
        ),
      )
      renderLesson()

      const panel = await screen.findByRole('status')
      expect(panel.querySelectorAll('p')).toHaveLength(1)
      expect(panel).toHaveTextContent('사용 기간이 아니에요')
    })

    it('명세에 없는 4xx(404)도 ③④와 같은 틀 — 서버 문구, "회차 목록으로"', async () => {
      server.use(
        http.get('*/api/v1/student/lessons/:code', () =>
          problemResponse(404, { code: 'NOT_FOUND', title: '회차를 찾을 수 없어요' }),
        ),
      )
      renderLesson()

      const panel = await screen.findByRole('status')
      expect(panel).toHaveTextContent('회차를 찾을 수 없어요')
      expect(panel.querySelector('svg.lucide-circle-alert')).not.toBeNull()
      expect(screen.getByRole('link', { name: '회차 목록으로' })).toHaveAttribute(
        'href',
        '/lessons',
      )
    })

    it('⑤ 서버 오류(5xx): 정한 문구(alert) + 주 버튼 "다시 시도", 원인을 찾게 상태·requestId만 기록 → 다시 받으면 화면', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      let fail = true
      server.use(
        // fail이 풀리면 undefined를 돌려 기본 목으로 넘긴다
        http.get('*/api/v1/student/lessons/:code', () =>
          fail ? problemResponse(503, { code: 'INTERNAL', title: '서버 오류' }) : undefined,
        ),
      )
      const user = userEvent.setup()
      renderLesson()

      // 5xx는 운영 정책대로 한 번 다시 보낸 뒤 오류를 보인다
      const panel = await screen.findByRole('alert', {}, { timeout: 3000 })
      expect(within(panel).getByText('잠시 문제가 생겼어요')).toBeInTheDocument()
      expect(within(panel).getByText('잠시 후 다시 시도해 주세요')).toBeInTheDocument()
      expect(panel.querySelector('svg.lucide-triangle-alert')).not.toBeNull()
      // 서버 title은 보이지 않는다(정한 문구)
      expect(screen.queryByText('서버 오류')).not.toBeInTheDocument()
      // 기록은 상태·code·requestId만(서버 문구 등 다른 값 없음 — 개인정보 규칙)
      expect(logged).toHaveBeenCalledWith('[api]', {
        status: 503,
        code: 'INTERNAL',
        requestId: 'req-1',
      })
      // 다시 하면 풀릴 수 있어 주 버튼
      expect(screen.getByRole('button', { name: '다시 시도' }).className).toMatch(/primary/)
      // 5xx에서도 나갈 길이 있다
      expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
      fail = false
      await user.click(screen.getByRole('button', { name: '다시 시도' }))
      expect(await heading()).toBeInTheDocument()
    })

    // 서버가 연결만 받고 답하지 않으면 뼈대가 끝없이 이어졌다(#159) — GET 10초 제한, 다시 보내지 않고 바로 안내
    // 느린 망인지 멈춘 서버인지 모르므로 ② 인터넷 끊김이 아니라 ⑤ 서버 오류 안내(#159 리뷰)
    it('응답 없음(10초): 다시 보내지 않고 ⑤ 서버 오류 안내 + 기록 → "다시 시도"로 다시 받으면 화면', async () => {
      vi.useFakeTimers()
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      let answer = false
      let lessonRequests = 0
      server.use(
        http.get('*/api/v1/student/lessons/:code', () => {
          lessonRequests++
          return answer ? undefined : hold()
        }),
      )
      renderLesson()

      await vi.advanceTimersByTimeAsync(9_900)
      expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()

      await vi.advanceTimersByTimeAsync(200)
      const panel = screen.getByRole('alert')
      expect(within(panel).getByText('잠시 문제가 생겼어요')).toBeInTheDocument()
      expect(panel.querySelector('svg.lucide-triangle-alert')).not.toBeNull()
      expect(logged).toHaveBeenCalledWith('[api]', { name: 'TimeoutError' })
      // 자동 재시도 없음 — 한 번 더 보내면 20초 동안 뼈대만 보인다
      await vi.advanceTimersByTimeAsync(20_000)
      expect(lessonRequests).toBe(1)

      // 기본 목의 늦은 답(delay)은 실제 시간 — 실제 타이머로 돌아가 응답까지 받고 끝낸다(다음 테스트로 넘기지 않게)
      vi.useRealTimers()
      answer = true
      fireEvent.click(screen.getByRole('button', { name: '다시 시도' }))
      expect(await heading()).toBeInTheDocument()
      expect(lessonRequests).toBe(2)
    })

    it('429(한도): 다시 하면 풀린다 — ⑤와 같은 "다시 시도", 회차 목록으로 막지 않는다(#159)', async () => {
      vi.spyOn(console, 'error').mockImplementation(() => {})
      server.use(
        http.get('*/api/v1/student/lessons/:code', () =>
          problemResponse(429, { code: 'RATE_LIMITED', title: '요청이 너무 많아요' }),
        ),
      )
      renderLesson()

      const panel = await screen.findByRole('alert', {}, { timeout: 3000 })
      expect(within(panel).getByText('잠시 문제가 생겼어요')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
      expect(screen.queryByRole('link', { name: '회차 목록으로' })).not.toBeInTheDocument()
    })

    it('우리 서버 답이 아닌 4xx(앞단 HTML 403): ⑤와 같은 "다시 시도", 원인을 찾게 기록(#159)', async () => {
      const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
      server.use(
        http.get(
          '*/api/v1/student/lessons/:code',
          () =>
            new HttpResponse('<html>403 Forbidden</html>', {
              status: 403,
              headers: { 'Content-Type': 'text/html', 'X-Request-Id': 'cf-1' },
            }),
        ),
      )
      renderLesson()

      const panel = await screen.findByRole('alert', {}, { timeout: 3000 })
      expect(within(panel).getByText('잠시 문제가 생겼어요')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: '다시 시도' })).toBeInTheDocument()
      expect(logged).toHaveBeenCalledWith('[api]', {
        status: 403,
        code: undefined,
        requestId: 'cf-1',
      })
    })
  })

  // 회차를 받기 전에도 나갈 길(#139) — 홈 화면 앱에는 브라우저 뒤로 가기가 없다
  describe('받기 전의 머리 줄(뒤로·홈)', () => {
    it('불러오는 중: 뒤로·홈으로와 회차 코드만 — 회차 이름·지문 수·학생 이름은 아직 없다', async () => {
      server.use(http.get('*/api/v1/student/lessons/:code', () => hold()))
      renderLesson()

      expect(await screen.findByRole('button', { name: '뒤로' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
      expect(screen.getByRole('heading', { level: 1, name: LESSON_MOCK.code })).toBeInTheDocument()
      expect(screen.queryByText(/지문 듣기/)).not.toBeInTheDocument()
      expect(screen.queryByText('김민준')).not.toBeInTheDocument()
    })

    it('불러오는 중의 뒤로: 주소로 바로 열었으면 회차 목록으로, 앱 안에서 왔으면 온 화면으로', async () => {
      server.use(http.get('*/api/v1/student/lessons/:code', () => hold()))
      const user = userEvent.setup()
      const direct = renderLesson()
      await user.click(await screen.findByRole('button', { name: '뒤로' }))
      expect(direct.router.state.location.pathname).toBe('/lessons')
      direct.unmount()

      const fromSettings = renderRoutes(routes, {
        initialEntries: ['/settings', `/lessons/${LESSON_MOCK.code}`],
      })
      await user.click(await screen.findByRole('button', { name: '뒤로' }))
      expect(fromSettings.router.state.location.pathname).toBe('/settings')
    })

    it('잠긴 회차(423): 서버 문구·"회차 목록으로"와 함께 뒤로·홈으로', async () => {
      renderLesson('L2-B1-08')

      expect(await screen.findByRole('status')).toHaveTextContent('아직 열리지 않은 회차예요')
      expect(screen.getByRole('button', { name: '뒤로' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
      expect(screen.getByRole('heading', { level: 1, name: 'L2-B1-08' })).toBeInTheDocument()
      expect(screen.getByRole('link', { name: '회차 목록으로' })).toBeInTheDocument()
    })

    it('받은 뒤의 머리 줄은 그대로 — 회차 이름·지문 수, 코드는 제목이 아니다', async () => {
      renderLesson()

      expect(await heading()).toBeInTheDocument()
      expect(screen.getByText(/지문 듣기 \d+ \/ \d+/)).toBeInTheDocument()
      expect(
        screen.queryByRole('heading', { level: 1, name: LESSON_MOCK.code }),
      ).not.toBeInTheDocument()
      expect(screen.getAllByRole('button', { name: '뒤로' })).toHaveLength(1)
    })
  })
})

describe('듣기 카드 · 복습 줄(v0.2)', () => {
  it('재생하면 "문장 n / m"과 점, "이 문장 다시"·"앞 문장"은 그 문장부터 재생', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    expect(within(testCard()).getByRole('button', { name: '앞 문장' })).toBeDisabled()

    listen(0, startOf(5, 3) + 1)
    expect(position()).toBe('3 / 9')
    const dots = screen.getByRole('img', { name: '문장 9개 중 3번째' })
    // 서버 heardRanges가 1~3을 덮고 지금 문장이 3 — 1·2는 들음, 3은 지금, 나머지는 남음
    expect([...dots.children].map((d) => d.getAttribute('data-state'))).toEqual([
      'heard',
      'heard',
      'current',
      'rest',
      'rest',
      'rest',
      'rest',
      'rest',
      'rest',
    ])
    play.mockClear()
    audio().paused = true
    fire(audio(), 'pause')

    await user.click(within(testCard()).getByRole('button', { name: '이 문장 다시' }))
    expect(audio().currentTime).toBe(startOf(5, 3))
    expect(play).toHaveBeenCalledTimes(1)

    await user.click(within(testCard()).getByRole('button', { name: '앞 문장' }))
    expect(audio().currentTime).toBe(startOf(5, 2))
  })

  it('문장 번호를 고르면 그 문장부터 재생 — 건너뛴 문장은 "들음"이 아니다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()

    listen(0, startOf(5, 3) + 1)
    // 목록은 번호만(본문은 복습 전에 보이지 않는다), 들은 문장에만 "들음"
    expect(within(sentencePick()).getAllByRole('option')).toHaveLength(9)
    expect(within(sentencePick()).getByRole('option', { name: '1번 문장 · 들음' })).toBeVisible()
    expect(within(sentencePick()).getByRole('option', { name: '4번 문장' })).toBeVisible()
    audio().paused = true
    fire(audio(), 'pause')
    play.mockClear()

    await user.selectOptions(sentencePick(), '6번 문장')
    expect(audio().currentTime).toBe(startOf(5, 6))
    expect(play).toHaveBeenCalledTimes(1)

    fire(audio(), 'seeking')
    listen(startOf(5, 6), startOf(5, 6) + 1)
    expect(position()).toBe('6 / 9')
    const dots = screen.getByRole('img', { name: '문장 9개 중 6번째' })
    expect([...dots.children].slice(3).map((d) => d.getAttribute('data-state'))).toEqual([
      'rest',
      'rest',
      'current',
      'rest',
      'rest',
      'rest',
    ])
    expect(within(sentencePick()).getByRole('option', { name: '5번 문장' })).toBeVisible()
  })

  /** 완료한 뒤 지문이 늘어난 회차(#286): 서버는 상태를 유지하고 수만 다시 센다 — 지문 1만 들은 12개 */
  function grownLessonMock(status: 'in_progress' | 'completed') {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        detail.completion = { ...detail.completion, status, passagesDone: 1, passagesTotal: 12 }
        return HttpResponse.json(detail)
      }),
    )
  }

  it('완료한 회차는 지문이 늘어 1 / 12여도 복습이 열려 있다(서버 completed, #286)', async () => {
    grownLessonMock('completed')
    renderLesson()
    await heading()

    expect(screen.getByRole('button', { name: '복습하기 · 본문 보며 듣기' })).toBeInTheDocument()
    expect(screen.queryByText(/복습은 지문/)).not.toBeInTheDocument()
    // 수는 들은 그대로 — 새 지문을 들으면 올라간다
    expect(screen.getByText('지문 듣기 1 / 12')).toBeInTheDocument()
    openReview()
    expect(screen.getByRole('list', { name: '지문 본문' })).toBeInTheDocument()
  })

  it('완료 전이면 같은 1 / 12에서 복습은 잠김(서버 in_progress)', async () => {
    grownLessonMock('in_progress')
    renderLesson()
    await heading()

    expect(screen.getByText(/복습은 지문 12개를 다 들으면 열려요 · 1 \/ 12/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^복습하기/ })).not.toBeInTheDocument()
  })

  it('목의 "완료 뒤 지문이 늘어난 회차"(L2-B1-01)는 completed·4 / 6 — 복습이 열려 있다', async () => {
    renderLesson(LESSON_MOCK.grownCode)
    await screen.findByRole('heading', { name: 'Reading Day 1' })

    expect(screen.getByText('지문 듣기 4 / 6')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '복습하기 · 본문 보며 듣기' })).toBeInTheDocument()
    expect(screen.queryByText(/복습은 지문/)).not.toBeInTheDocument()
  })

  describe('책 순서 회차(#291) — 모든 제목이 "교재 n번": 단추·다음 지문·안내를 교재 번호로', () => {
    /**
     * 목 `L2-B1-02`: 지문 no 1~6 = 교재 3·1·2·4·5·6번. 완료를 no 2·4만으로 —
     * 교재 순서로는 1번 완료, 2번(no 3) 아직, 3번(no 1) 아직, 4번 완료, 5·6번 아직.
     * 받은 순서(no)의 첫 미완료는 no 1(교재 3번), 책 순서의 첫 미완료는 교재 2번(no 3) — 둘이 갈린다
     */
    function bookLessonMock(edit?: (detail: ReturnType<typeof buildLessonDetail>) => void) {
      server.use(
        http.get('*/api/v1/student/lessons/:code', () => {
          const detail = buildLessonDetail(LESSON_MOCK.bookCode)
          for (const p of detail.passages) {
            p.completed = p.no === 2 || p.no === 4
            p.coverage = p.completed ? 1 : 0
          }
          detail.completion = { ...detail.completion, passagesDone: 2, passagesTotal: 6 }
          edit?.(detail)
          return HttpResponse.json(detail)
        }),
      )
    }
    const tabNames = () =>
      within(screen.getByRole('navigation', { name: '지문 고르기' }))
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label'))
    const srcOf = (no: number) => `/mock-audio/${LESSON_MOCK.durationMs(no, 'us_w')}.wav`

    async function renderBook() {
      renderLesson(LESSON_MOCK.bookCode)
      await screen.findByRole('heading', { name: 'Reading Day 2' })
    }

    it('단추는 교재 번호 순서·숫자, 완료 표시는 그 지문의 단추에, 처음 고르는 지문은 책 순서의 첫 미완료', async () => {
      bookLessonMock()
      await renderBook()

      expect(tabNames()).toEqual([
        '지문 1 완료', // no 2
        '지문 2 듣는 중', // no 3 — 책 순서의 첫 미완료(받은 순서였다면 no 1 = 교재 3번)
        '지문 3 아직 안 들음', // no 1
        '지문 4 완료',
        '지문 5 아직 안 들음',
        '지문 6 아직 안 들음',
      ])
      expect(player()).toHaveAccessibleName('지문 2 듣기')
      expect(player()).toHaveTextContent('지문 2 · ')
      expect(within(player()).getByRole('heading', { name: '교재 2번' })).toBeInTheDocument()
      expect(player()).toHaveTextContent('책 2번 지문을 펴고 들어요')
      // 올라간 음원은 그 지문(no 3)의 것 — 가리키는 열쇠는 no 그대로
      expect(audio().getAttribute('src')).toBe(srcOf(3))
    })

    it('단추를 누르면 그 교재 번호의 지문 — 지문 3 = 교재 3번(no 1)', async () => {
      bookLessonMock()
      const user = userEvent.setup()
      await renderBook()

      await user.click(screen.getByRole('button', { name: '지문 3 아직 안 들음' }))
      expect(within(player()).getByRole('heading', { name: '교재 3번' })).toBeInTheDocument()
      expect(player()).toHaveTextContent('지문 3 · ')
      expect(player()).toHaveTextContent('책 3번 지문을 펴고 들어요')
      expect(audio().getAttribute('src')).toBe(srcOf(1))
      expect(screen.getByRole('button', { name: '지문 3 듣는 중' })).toBeInTheDocument()

      await user.click(screen.getByRole('button', { name: '지문 1 완료' }))
      expect(within(player()).getByRole('heading', { name: '교재 1번' })).toBeInTheDocument()
      expect(audio().getAttribute('src')).toBe(srcOf(2))
    })

    it('"다음 지문"은 책 순서의 다음 — 안내 카드 번호도 교재 번호, 마지막은 교재 6번', async () => {
      bookLessonMock()
      const user = userEvent.setup()
      await renderBook()

      // 교재 2번(no 3)은 미완료 — 안내 카드
      await user.click(screen.getByRole('button', { name: '다음 지문' }))
      expect(nudge()).toHaveTextContent('지문 2를 아직 다 안 들었어요')
      await user.click(
        within(nudge() as HTMLElement).getByRole('button', { name: '그냥 넘어가기' }),
      )
      // no 3 다음은 no 4가 아니라 교재 3번(no 1)
      expect(within(player()).getByRole('heading', { name: '교재 3번' })).toBeInTheDocument()
      expect(audio().getAttribute('src')).toBe(srcOf(1))

      // 완료한 교재 1번(no 2)에서는 바로 교재 2번(no 3)으로
      await user.click(screen.getByRole('button', { name: '지문 1 완료' }))
      await user.click(screen.getByRole('button', { name: '다음 지문' }))
      expect(nudge()).not.toBeInTheDocument()
      expect(within(player()).getByRole('heading', { name: '교재 2번' })).toBeInTheDocument()

      // 마지막(교재 6번)에서는 단어 버튼, 완료 안 된 지문도 교재 번호로
      await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))
      expect(screen.queryByRole('button', { name: '다음 지문' })).not.toBeInTheDocument()
      await user.click(screen.getByRole('link', { name: /^오늘 단어/ }))
      expect(nudge()).toHaveTextContent('완료 안 된 지문: 2, 3, 5, 6 · ')
      await user.click(within(nudge() as HTMLElement).getByRole('button', { name: '마저 듣기' }))
      expect(within(player()).getByRole('heading', { name: '교재 2번' })).toBeInTheDocument()
    })

    it('교재 번호가 마지막인 지문이 받은 순서로는 가운데여도 그 지문이 마지막(다음 지문 없음)', async () => {
      // no 3을 교재 9번으로 — 책 순서: 1·3·4·5·6·9
      bookLessonMock((detail) => {
        detail.passages[2].title = '교재 9번'
      })
      const user = userEvent.setup()
      await renderBook()

      expect(tabNames().map((n) => n?.split(' ')[1])).toEqual(['1', '3', '4', '5', '6', '9'])
      await user.click(screen.getByRole('button', { name: /^지문 9 / }))
      expect(audio().getAttribute('src')).toBe(srcOf(3))
      expect(screen.queryByRole('button', { name: '다음 지문' })).not.toBeInTheDocument()
    })

    it('일부만 "교재 n번"이면 받은 순서·지문 번호 그대로, 안내의 책 번호만 제목에서(#289)', async () => {
      bookLessonMock((detail) => {
        detail.passages[5].title = 'Extra Reading'
      })
      const user = userEvent.setup()
      await renderBook()

      expect(tabNames()).toEqual([
        '지문 1 듣는 중', // no 1(교재 3번) — 받은 순서의 첫 미완료
        '지문 2 완료',
        '지문 3 아직 안 들음',
        '지문 4 완료',
        '지문 5 아직 안 들음',
        '지문 6 아직 안 들음',
      ])
      expect(player()).toHaveTextContent('지문 1 · ')
      expect(within(player()).getByRole('heading', { name: '교재 3번' })).toBeInTheDocument()
      expect(player()).toHaveTextContent('책 3번 지문을 펴고 들어요')
      await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))
      expect(player()).toHaveTextContent('책 6번 지문을 펴고 들어요')
    })

    it('교재 번호가 겹치면 받은 순서·지문 번호 그대로', async () => {
      bookLessonMock((detail) => {
        detail.passages[1].title = '교재 3번' // no 1과 같은 번호
      })
      await renderBook()

      expect(tabNames()?.[0]).toBe('지문 1 듣는 중')
      expect(tabNames()?.[1]).toBe('지문 2 완료')
      expect(player()).toHaveTextContent('지문 1 · ')
    })
  })

  it('일반 제목이면 안내의 책 번호는 지문 번호', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()

    await user.click(screen.getByRole('button', { name: /^지문 2/ }))
    expect(
      within(player()).getByRole('heading', { name: LESSON_MOCK.title(2) }),
    ).toBeInTheDocument()
    expect(player()).toHaveTextContent('책 2번 지문을 펴고 들어요')
  })

  it('복습이 열리면(서버 6 / 6) 복습 버튼으로 본문을 펼치고 닫는다', async () => {
    reviewOpenMock()
    const user = userEvent.setup()
    renderLesson()
    await heading()
    expect(screen.queryByText(/복습은 지문/)).not.toBeInTheDocument()
    expect(screen.queryAllByRole('button', { name: /^문장 \d+( ·|,)/ })).toHaveLength(0)

    const toggle = screen.getByRole('button', { name: '복습하기 · 본문 보며 듣기' })
    // 펼치는 버튼: 스크린 리더가 접힘·펼침과 펼칠 곳(본문)을 안다
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    const controls = toggle.getAttribute('aria-controls')
    expect(controls).toBeTruthy()

    await user.click(toggle)
    expect(sentences()).toHaveLength(9)
    const close = screen.getByRole('button', { name: '복습 닫기' })
    expect(close).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById(controls!)).toBe(screen.getByRole('list', { name: '지문 본문' }))
    await user.click(close)
    expect(screen.queryAllByRole('button', { name: /^문장 \d+( ·|,)/ })).toHaveLength(0)
    expect(screen.getByRole('button', { name: '복습하기 · 본문 보며 듣기' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
  })

  it('뒤로: 들어온 화면으로, 바로 들어왔으면 회차 목록으로', async () => {
    const user = userEvent.setup()
    const direct = renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '뒤로' }))
    expect(direct.router.state.location.pathname).toBe('/lessons')
    direct.unmount()

    const fromHome = renderRoutes(routes, { initialEntries: ['/', `/lessons/${LESSON_MOCK.code}`] })
    await heading()
    await user.click(screen.getByRole('button', { name: '뒤로' }))
    expect(fromHome.router.state.location.pathname).toBe('/')
  })
})

describe('따라 읽기(ADR-26 — 문장 시각은 서버 timings)', () => {
  beforeEach(() => {
    reviewOpenMock()
  })
  it('문장을 누르면 그 문장 시작으로 옮겨 누른 순간 재생하고, 그 문장을 강조한다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    openReview()

    await user.click(sentence(4))

    expect(audio().currentTime).toBe(startOf(5, 4))
    expect(play).toHaveBeenCalledTimes(1)
    expect(sentence(4)).toHaveAttribute('aria-current', 'true')
    expect(position()).toBe('4 / 9')
  })

  it('"처음부터 듣기"는 0초에서 재생', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    openReview()
    reach(20)

    await user.click(screen.getByRole('button', { name: /^처음부터 듣기/ }))

    expect(audio().currentTime).toBe(0)
    expect(play).toHaveBeenCalledTimes(1)
  })

  it('재생이 다음 문장으로 넘어가면 강조가 따라가고 그 상자를 가운데로 스크롤한다', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    renderLesson()
    await heading()
    openReview()

    listen(0, 1)
    expect(sentence(1)).toHaveAttribute('aria-current', 'true')
    scroll.mockClear()

    reach(startOf(5, 2) + 0.5)

    expect(sentence(2)).toHaveAttribute('aria-current', 'true')
    expect(sentence(1)).not.toHaveAttribute('aria-current')
    expect(scroll).toHaveBeenCalledTimes(1)
    expect(scroll.mock.contexts[0]).toBe(sentence(2))
    expect(scroll).toHaveBeenCalledWith(expect.objectContaining({ block: 'center' }))
    // 같은 문장 안에서 위치만 바뀌면 다시 스크롤하지 않는다
    reach(startOf(5, 2) + 1.5)
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('사용자가 직접 스크롤하면 5초 동안 자동 스크롤을 멈춘다', async () => {
    const scroll = vi.fn()
    Element.prototype.scrollIntoView = scroll
    renderLesson()
    await heading()
    openReview()
    // Date만 가짜로(타이머는 그대로 — findBy와 섞여도 멈추지 않게)
    vi.useFakeTimers({ toFake: ['Date'] })
    listen(0, 1)
    scroll.mockClear()

    fire(window, 'wheel')
    reach(startOf(5, 2))
    expect(sentence(2)).toHaveAttribute('aria-current', 'true') // 강조는 그대로 따라간다
    expect(scroll).not.toHaveBeenCalled()

    vi.setSystemTime(Date.now() + 5_001)
    reach(startOf(5, 3))
    expect(scroll).toHaveBeenCalledTimes(1)
  })

  it('문장 누르기는 seek — 들은 구간이 끊기고 건너뛴 곳은 비어 있다(TRK-03)', async () => {
    const user = userEvent.setup()
    const { container } = renderLesson()
    await heading()
    openReview()
    await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))

    listen(0, 5)
    await user.click(sentence(3))
    const element = audio()
    fire(element, 'seeking') // 브라우저는 currentTime을 바꾸면 seeking → 새 위치의 timeupdate
    reach(startOf(6, 3))
    reach(startOf(6, 3) + 3)

    const filled = [...container.querySelectorAll('[data-range]')].map((el) =>
      el.getAttribute('data-range'),
    )
    const s3 = startOf(6, 3) * 1000
    expect(filled).toEqual(['0-5000', `${s3}-${s3 + 3000}`])
  })

  it('음성을 바꾸면 그 음성 파일로, 같은 문장의 같은 비율 지점에서 이어 듣는다(BE #59 합치는 규칙)', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    openReview()
    await user.click(sentence(4))
    listen(startOf(5, 4), startOf(5, 4) + 2)
    play.mockClear()

    await chooseVoice(user, '영국 남성')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'uk_m')}.wav`)
    expect(play).toHaveBeenCalledTimes(1) // 듣던 중이었으니 이어서 재생 — 누른 그 순간에
    metadata(seconds(5, 'uk_m'))
    // 문장 4를 2초 들은 자리 = 문장 4의 비율 r 지점 → 영국 남 문장 4의 같은 비율 지점(문장 시작이 아니다)
    const [a, b] = LESSON_MOCK.timings(5, 'us_w')[3]
    const [c, d] = LESSON_MOCK.timings(5, 'uk_m')[3]
    expect(b - a).toBeGreaterThan(2000)
    expect(d - c).not.toBe(b - a) // 목소리마다 길이가 달라 같은 비율이라도 시각이 다르다
    expect(audio().currentTime).toBe(Math.round(c + (2000 / (b - a)) * (d - c)) / 1000)
    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 남성')
  })

  it('속도는 재생 속도(playbackRate) — 파일·위치·구간은 그대로, 음성을 바꿔도 유지(ADR-27)', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    const src = audio().getAttribute('src')
    listen(10, 14)

    await user.click(within(rates()).getByRole('button', { name: '1.2' }))

    expect(audio().playbackRate).toBe(1.2)
    expect(audio().getAttribute('src')).toBe(src)
    expect(audio().currentTime).toBe(14)
    expect(beacon).not.toHaveBeenCalled() // 트랙이 바뀌지 않았다
    expect(within(rates()).getByRole('button', { name: '1.2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await chooseVoice(user, '미국 남성')
    expect(audio().playbackRate).toBe(1.2)
    expect(audio().defaultPlaybackRate).toBe(1.2)

    // 허용 밖 속도(브라우저 메뉴 등)는 고른 속도로 되돌린다
    audio().playbackRate = 2
    fire(audio(), 'ratechange')
    expect(audio().playbackRate).toBe(1.2)
  })

  it('음성 시트: 서버 음성 4개 순서, 고른 칸 체크, 방향키로 옮기기, Esc·바깥은 바꾸지 않고 닫기', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    const src = audio().getAttribute('src')

    await user.click(voiceButton())
    const sheet = screen.getByRole('dialog', { name: '음성 고르기' })
    expect(sheet).toHaveTextContent('고르면 지금 문장부터 그 음성으로 이어서 들려요')
    const radios = within(sheet).getAllByRole('radio')
    expect(radios.map((r) => r.textContent)).toEqual([
      '미국 여성US · Female',
      '미국 남성US · Male',
      '영국 여성UK · Female',
      '영국 남성UK · Male',
    ])
    expect(radios[0]).toHaveAttribute('aria-checked', 'true')
    expect(radios[0]).toHaveFocus()

    await user.keyboard('{ArrowRight}')
    expect(radios[1]).toHaveAttribute('aria-checked', 'true')
    expect(radios[1]).toHaveFocus()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(voiceButton()).toHaveFocus() // 연 버튼으로 돌아온다
    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 미국 여성') // 바뀌지 않음
    expect(audio().getAttribute('src')).toBe(src)
  })

  it('트랙(음성)을 바꾸면 이전 트랙에서 들은 구간을 sendBeacon(final)으로 보낸다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    openReview()
    listen(30, 40)

    await chooseVoice(user, '미국 남성')

    expect(beacon).toHaveBeenCalledTimes(1)
    expect(await beaconBody(0)).toMatchObject({
      trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
      final: true,
      segments: [expect.objectContaining({ startMs: 30000, endMs: 40000 })],
    })
  })

  it('음성을 바꾸면 beacon 뒤 같은 구간을 fetch로 한 번 더 보내고, 그 응답으로 지문 완료를 바로 표시한다(#157)', async () => {
    server.use(
      http.post('*/api/v1/listening/flush', () =>
        HttpResponse.json({
          track: {
            trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
            coverage: 0.6,
            completed: false,
          },
          passage: { no: 5, coverage: 0.95, completed: true },
          lesson: {
            code: LESSON_MOCK.code,
            status: 'in_progress',
            requiredDone: 5,
            requiredTotal: 6,
          },
          dropped: 0,
        }),
      ),
    )
    const user = userEvent.setup()
    renderLesson()
    await heading()
    openReview()
    listen(30, 40)

    await chooseVoice(user, '미국 남성')

    expect(beacon).toHaveBeenCalledTimes(1)
    expect(await screen.findByRole('button', { name: '지문 5 듣는 중 · 완료' })).toBeInTheDocument()
    expect(flushBodies).toHaveLength(1)
    expect(flushBodies[0]).toMatchObject({
      trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
      final: true,
      segments: [expect.objectContaining({ startMs: 30000, endMs: 40000 })],
    })
  })

  it('음성을 고른 뒤 지문을 옮겨도 그 음성으로 올린다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await chooseVoice(user, '영국 남성')

    await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))

    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(6, 'uk_m')}.wav`)
    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 남성')
  })

  it('멈춘 상태에서 음성을 바꾸면 그 음성을 올리기만 하고 재생하지 않는다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    play.mockClear()

    await chooseVoice(user, '영국 여성')

    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'uk_w')}.wav`)
    expect(play).not.toHaveBeenCalled()
  })

  it('재생 중에 지문 탭을 옮기면 이전 트랙에서 들은 구간을 sendBeacon(final)으로 보내고, 새 지문을 이어서 재생', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    listen(0, 5)
    play.mockClear()

    await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))

    expect(beacon).toHaveBeenCalledTimes(1)
    expect(await beaconBody(0)).toMatchObject({
      trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
      final: true,
      segments: [expect.objectContaining({ startMs: 0, endMs: 5000 })],
    })
    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(6, 'us_w')}.wav`)
    expect(play).toHaveBeenCalledTimes(1)
    expect(within(player()).getByRole('button', { name: '일시정지' })).toBeInTheDocument()
  })

  it('들은 구간 바는 서버 + 이 화면에서 들은 구간만 채우고 건너뛴 곳은 빗금, 음성을 바꿨다 와도 남는다', async () => {
    const timeline = (variant: VoiceCode) => ({
      timings: LESSON_MOCK.timings(5, variant),
      durationMs: LESSON_MOCK.durationMs(5, variant),
    })
    const user = userEvent.setup()
    const { container } = renderLesson()
    await heading()
    openReview()
    listen(40, 45)

    const filled = () =>
      [...container.querySelectorAll('[data-range]')].map((el) => el.getAttribute('data-range'))
    const seeded = LESSON_MOCK.timings(5, 'us_w')[2][1]
    expect(filled()).toEqual([`0-${seeded}`, '40000-45000'])
    // 지금 위치(45초)보다 앞인데 듣지 않은 곳 = 서버 구간 끝 ~ 40초
    const skipped = () =>
      [...container.querySelectorAll('[data-skipped]')].map((el) => el.getAttribute('data-skipped'))
    expect(skipped()).toEqual([`${seeded}-40000`])

    // 영국 여성: 서버 combinedRanges는 비어 있고(목은 합치지 않는다), 이 화면에서 미국 여로 들은 40~45초만
    // 영국 여 시각으로 옮겨 보인다(BE #59 규칙 — voiceMap 단위 테스트가 규칙 자체를 지킨다)
    await chooseVoice(user, '영국 여성')
    const [[a, b]] = mapRanges(timeline('us_w'), timeline('uk_w'), [[40000, 45000]])
    expect(filled()).toEqual([`${a}-${b}`])
    await chooseVoice(user, '미국 여성')
    expect(filled()).toEqual([`0-${seeded}`, '40000-45000'])
  })
})

describe('들은 구간 바로 위치 옮기기(STU-05 — 11/9 실기기 요청)', () => {
  const seekBar = () => within(player()).getByRole('slider', { name: '재생 위치' })
  /** 바 영역(x 20~370, 폭 350)에 jsdom이 모르는 레이아웃을 넣는다 */
  function layout() {
    const area = seekBar().parentElement as HTMLElement
    vi.spyOn(area, 'getBoundingClientRect').mockReturnValue(new DOMRect(20, 700, 350, 8))
    return area
  }
  function pointer(target: Element, type: string, clientX: number) {
    act(() => {
      target.dispatchEvent(
        new PointerEvent(type, { bubbles: true, clientX, pointerId: 1, isPrimary: true }),
      )
    })
  }

  it('누르고 끄는 동안은 위치만 보여 주고, 손을 뗄 때 한 번 옮긴다', async () => {
    renderLesson()
    await heading()
    act(() => {
      within(player()).getByRole('button', { name: '재생' }).click()
    })
    metadata(seconds(5))
    const area = layout()
    const duration = LESSON_MOCK.durationMs(5, 'us_w')

    pointer(area, 'pointerdown', 20 + 350 * 0.25)
    pointer(area, 'pointermove', 20 + 350 * 0.5)
    expect(audio().currentTime).toBe(0) // 끄는 중에는 옮기지 않는다(seek 한 번 = 구간 끊김 한 번)
    expect(seekBar()).toHaveAttribute(
      'aria-valuetext',
      `${clockOf(duration * 0.5)} / ${clockOf(duration)}`,
    )

    pointer(area, 'pointerup', 20 + 350 * 0.5)
    expect(audio().currentTime).toBe(Math.round(duration * 0.5) / 1000)
  })

  it('끄는 동안 바 아래 시간 글자도 끄는 위치를 따라가고, 취소하면 지금 위치로 돌아온다', async () => {
    renderLesson()
    await heading()
    act(() => {
      within(player()).getByRole('button', { name: '재생' }).click()
    })
    metadata(seconds(5))
    const area = layout()
    const duration = LESSON_MOCK.durationMs(5, 'us_w')
    const half = clockOf(duration * 0.5)
    expect(within(player()).queryByText(half)).not.toBeInTheDocument()

    pointer(area, 'pointerdown', 20 + 350 * 0.25)
    pointer(area, 'pointermove', 20 + 350 * 0.5)
    expect(within(player()).getByText(half)).toBeInTheDocument()

    pointer(area, 'pointercancel', 20 + 350 * 0.5)
    expect(within(player()).queryByText(half)).not.toBeInTheDocument()
    expect(within(player()).getByText('0:00')).toBeInTheDocument()
  })

  it('바 밖으로 끌면 처음·끝에서 멈추고, 취소(pointercancel)되면 옮기지 않는다', async () => {
    renderLesson()
    await heading()
    act(() => {
      within(player()).getByRole('button', { name: '재생' }).click()
    })
    metadata(seconds(5))
    const area = layout()
    const end = clockOf(LESSON_MOCK.durationMs(5, 'us_w'))

    pointer(area, 'pointerdown', 500)
    expect(seekBar()).toHaveAttribute('aria-valuetext', `${end} / ${end}`) // 끝을 넘어 보이지 않는다
    pointer(area, 'pointercancel', 500)
    expect(audio().currentTime).toBe(0)
    expect(seekBar()).toHaveAttribute('aria-valuetext', `0:00 / ${end}`) // 지금 위치로 돌아온다

    pointer(area, 'pointerdown', 500)
    pointer(area, 'pointerup', 500)
    expect(audio().currentTime).toBe(seconds(5))
    pointer(area, 'pointerdown', -10)
    pointer(area, 'pointerup', -10)
    expect(audio().currentTime).toBe(0)
  })

  it('키보드(range 입력)로도 옮긴다 — 스크린 리더에는 "0:00 / 1:23"', async () => {
    renderLesson()
    await heading()
    act(() => {
      within(player()).getByRole('button', { name: '재생' }).click()
    })
    metadata(seconds(5))
    expect(seekBar()).toBeEnabled()
    expect(seekBar()).toHaveAttribute(
      'aria-valuetext',
      `0:00 / ${clockOf(LESSON_MOCK.durationMs(5, 'us_w'))}`,
    )
    act(() => {
      fireEvent.change(seekBar(), { target: { value: '30000' } })
    })
    expect(audio().currentTime).toBe(30)
  })
})

/** 63000 → "1:03" */
function clockOf(ms: number) {
  const s = Math.floor(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

describe('완료 전 안내 카드(NudgeCard — 막지 않음)', () => {
  it('완료 안 된 지문에서 "다음 지문" → 지문 들은 구간(서버 합산)과 지금 음성 기준 안 들은 문장', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()

    await user.click(screen.getByRole('button', { name: '다음 지문' }))

    expect(nudge()).toHaveTextContent('지문 5를 아직 다 안 들었어요')
    expect(nudge()).toHaveTextContent('들은 구간 30% · 안 들은 문장 4, 5, 6, 7, 8, 9')
    expect(nudge()).not.toHaveTextContent('미국 여') // 섞어 들어도 세므로 음성 이름을 붙이지 않는다
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(5) })).toBeInTheDocument()
  })

  it('"이어서 듣기"는 첫 안 들은 문장부터 재생하고 카드를 닫는다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '다음 지문' }))

    await user.click(within(nudge() as HTMLElement).getByRole('button', { name: '이어서 듣기' }))

    expect(audio().currentTime).toBe(startOf(5, 4))
    expect(play).toHaveBeenCalledTimes(1)
    expect(nudge()).not.toBeInTheDocument()
  })

  it('"그냥 넘어가기"는 다음 지문으로 — 마지막 지문에서 단어로 가려 하면 완료 안 된 지문 안내', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '다음 지문' }))

    await user.click(within(nudge() as HTMLElement).getByRole('button', { name: '그냥 넘어가기' }))
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(6) })).toBeInTheDocument()
    expect(nudge()).not.toBeInTheDocument()
    // 마지막 지문: 단어 버튼(지문을 다 듣기 전에는 흰 버튼)
    expect(screen.queryByRole('button', { name: '다음 지문' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: '오늘 단어 57개 보기' }))
    expect(nudge()).toHaveTextContent('아직 완료 안 된 지문이 있어요')
    expect(nudge()).toHaveTextContent('완료 안 된 지문: 5, 6 · 음성을 바꿔 들어도 이어서 세요')
    expect(
      within(nudge() as HTMLElement).getByRole('link', { name: '그래도 단어로' }),
    ).toHaveAttribute('href', '/lessons/L2-B1-05/words')

    await user.click(within(nudge() as HTMLElement).getByRole('button', { name: '마저 듣기' }))
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(5) })).toBeInTheDocument()
  })

  it('카드가 뜬 채 다른 지문 탭을 고르면 카드를 닫는다', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '다음 지문' }))
    expect(nudge()).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: '지문 1 완료' }))

    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(1) })).toBeInTheDocument()
    expect(nudge()).not.toBeInTheDocument()
  })

  it('완료한 지문에서는 카드 없이 바로 다음 지문', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '지문 1 완료' }))

    await user.click(screen.getByRole('button', { name: '다음 지문' }))

    expect(nudge()).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(2) })).toBeInTheDocument()
  })

  it('재생 중에 "다음 지문" → 다음 지문을 이어서 재생(누른 동작 안에서 play)', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '지문 1 완료' }))
    listen(0, 1)
    play.mockClear()

    await user.click(screen.getByRole('button', { name: '다음 지문' }))

    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(2) })).toBeInTheDocument()
    expect(play).toHaveBeenCalledTimes(1)
    const second = buildLessonDetail(LESSON_MOCK.code).passages[1]
    expect(audio().getAttribute('src')).toBe(
      second.voices.find((v) => v.variant === 'us_w')?.audioUrl,
    )
    expect(within(player()).getByRole('button', { name: '일시정지' })).toBeInTheDocument()
  })

  it('멈춘 채 지문을 바꾸면 재생하지 않고 재생 버튼 — 브라우저가 pause를 보내지 않아도', async () => {
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '지문 1 완료' }))
    play.mockClear()

    await user.click(screen.getByRole('button', { name: '다음 지문' }))

    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(2) })).toBeInTheDocument()
    expect(play).not.toHaveBeenCalled()
    expect(within(player()).getByRole('button', { name: '재생' })).toBeInTheDocument()
  })

  it('어느 음성으로든 완료하면 지문 완료(서버) — 처음 음성은 가장 많이 들은 것이 아니라 미국 여성', async () => {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        // 지문 5: 영국 남으로 다 들었다(서버 completed). 지문 6: 미국 남 40%, 미국 여 10%(지문 합산 40%)
        const [p5, p6] = [detail.passages[4], detail.passages[5]]
        for (const v of p5.voices)
          if (v.variant === 'uk_m') Object.assign(v, { completed: true, coverage: 1 })
        Object.assign(p5, { completed: true, coverage: 1 })
        for (const v of p6.voices) {
          if (v.variant === 'us_m') v.coverage = 0.4
          if (v.variant === 'us_w') v.coverage = 0.1
        }
        p6.coverage = 0.4
        detail.completion.passagesDone = 5
        return HttpResponse.json(detail)
      }),
    )
    renderLesson()
    await heading()

    // 첫 미완료는 지문 6, 지문 5는 완료
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(6) })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '지문 5 완료' })).toBeInTheDocument()
    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 미국 여성')
    // 들은 구간은 지문 coverage(목소리를 합친 서버 값) — 고른 목소리 하나의 값(10%)이 아니다(BE #59)
    expect(player()).toHaveTextContent('들은 구간 40%')
  })

  it('지문을 모두 마쳤으면 단어 학습 링크는 그대로 이동한다', async () => {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        for (const p of detail.passages) p.completed = true
        return HttpResponse.json(detail)
      }),
    )
    const user = userEvent.setup()
    const { router } = renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '지문 6 완료' }))

    await user.click(screen.getByRole('link', { name: '오늘 단어 57개 보기' }))

    expect(nudge()).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/lessons/L2-B1-05/words')
  })
})

// BE #59(백엔드 ADR 0034): 지문 완료 = 목소리 하나 기준 이상 또는 여러 목소리로 들은 구간을 합친 청취율 기준 이상
describe('BE #59 목소리를 섞어 들은 지문', () => {
  /** 2.3 응답을 고쳐 준다(서버가 합쳐 준 값 흉내) */
  function lessonWith(change: (detail: ReturnType<typeof buildLessonDetail>) => void) {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        change(detail)
        return HttpResponse.json(detail)
      }),
    )
  }
  const voiceOf = (detail: ReturnType<typeof buildLessonDetail>, no: number, variant: VoiceCode) =>
    detail.passages[no - 1].voices.find(
      (v) => v.variant === variant,
    ) as (typeof detail.passages)[0]['voices'][0]
  const filledRanges = (container: HTMLElement) =>
    [...container.querySelectorAll('[data-range]')].map((el) => el.getAttribute('data-range'))

  it('완료한 목소리가 없어도 서버가 지문 완료(passage.completed)면 탭에 완료, 첫 지문은 그다음 미완료', async () => {
    lessonWith((detail) => {
      // 지문 5: 미국 여 앞 절반 + 영국 남 뒤 절반 — 어느 목소리도 완료가 아니지만 합쳐서 완료
      Object.assign(detail.passages[4], { completed: true, coverage: 0.95 })
      detail.completion.passagesDone = 5
    })
    renderLesson()
    await heading()

    expect(screen.getByRole('button', { name: '지문 5 완료' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: LESSON_MOCK.title(6) })).toBeInTheDocument()
  })

  it('목소리가 완료여도 서버가 지문 미완료면 탭은 미완료 — 화면이 목소리로 판정하지 않는다', async () => {
    lessonWith((detail) => {
      voiceOf(detail, 5, 'uk_w').completed = true
    })
    renderLesson()
    await heading()

    expect(screen.getByRole('button', { name: '지문 5 듣는 중' })).toBeInTheDocument()
  })

  it('들은 구간 바는 지금 목소리의 combinedRanges(다른 목소리로 들은 곳까지 옮긴 서버 값)', async () => {
    const end = LESSON_MOCK.timings(5, 'us_w')[5][1] // 문장 1~6
    lessonWith((detail) => {
      voiceOf(detail, 5, 'us_w').combinedRanges = [[0, end]]
    })
    const { container } = renderLesson()
    await heading()

    expect(filledRanges(container)).toEqual([`0-${end}`])
  })

  it('복습의 "들음" 점도 combinedRanges로 센다', async () => {
    const end = LESSON_MOCK.timings(5, 'us_w')[4][1] // 문장 1~5
    lessonWith((detail) => {
      voiceOf(detail, 5, 'us_w').combinedRanges = [[0, end]]
      detail.completion.passagesDone = detail.completion.passagesTotal
    })
    renderLesson()
    await heading()
    openReview()

    expect(heardNos()).toEqual([1, 2, 3, 4, 5])
  })

  it('이 화면에서 다른 목소리로 들은 구간도 지금 목소리 시각으로 옮겨 바에 보인다(다시 받기 전)', async () => {
    const user = userEvent.setup()
    const { container } = renderLesson()
    await heading()
    await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))
    listen(0, 2) // 미국 여, 문장 1 안
    audio().paused = true
    fire(audio(), 'pause')

    await chooseVoice(user, '영국 남성')

    // 문장 1 안의 0~2초 = 문장 1의 비율만큼 → 영국 남 문장 1의 같은 비율(끝은 내림)
    const [a, b] = LESSON_MOCK.timings(6, 'us_w')[0]
    const [c, d] = LESSON_MOCK.timings(6, 'uk_m')[0]
    expect(a).toBe(0)
    expect(c).toBe(0)
    expect(b).toBeGreaterThan(2000)
    expect(filledRanges(container)).toEqual([`0-${Math.floor((2000 / b) * d)}`])
  })

  it('flush 응답의 passage로 지문 완료·들은 구간을 바로 고친다(목소리는 미완료여도)', async () => {
    server.use(
      http.post('*/api/v1/listening/flush', () =>
        HttpResponse.json({
          track: {
            trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
            coverage: 0.6,
            completed: false,
          },
          passage: { no: 5, coverage: 0.95, completed: true },
          lesson: {
            code: LESSON_MOCK.code,
            status: 'in_progress',
            requiredDone: 5,
            requiredTotal: 6,
          },
          dropped: 0,
        }),
      ),
    )
    renderLesson()
    await heading()

    listen(0, 3)
    audio().paused = true
    fire(audio(), 'pause')

    expect(await screen.findByRole('button', { name: '지문 5 듣는 중 · 완료' })).toBeInTheDocument()
    expect(player()).toHaveTextContent('들은 구간 95%')
  })

  it('안내 카드의 "이어서 듣기"는 지금 목소리 그대로, 지금 목소리 기준 첫 안 들은 문장부터', async () => {
    // 영국 남의 combinedRanges = 미국 여로 들은 문장 1~3을 옮긴 것(서버 값 흉내)
    const end = LESSON_MOCK.timings(5, 'uk_m')[2][1]
    lessonWith((detail) => {
      voiceOf(detail, 5, 'uk_m').combinedRanges = [[0, end]]
    })
    const user = userEvent.setup()
    renderLesson()
    await heading()
    await chooseVoice(user, '영국 남성')
    play.mockClear()

    await user.click(screen.getByRole('button', { name: '다음 지문' }))
    expect(nudge()).toHaveTextContent('들은 구간 30% · 안 들은 문장 4, 5, 6, 7, 8, 9')
    await user.click(within(nudge() as HTMLElement).getByRole('button', { name: '이어서 듣기' }))

    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'uk_m')}.wav`)
    expect(audio().currentTime).toBe(startOf(5, 4, 'uk_m'))
    expect(play).toHaveBeenCalledTimes(1)
  })
})

// BE #61(백엔드 ADR 0035): 고른 목소리는 서버 설정 하나에만(GET·PATCH /me/settings), 기기에 저장하지 않는다
describe('BE #61 고른 목소리 저장', () => {
  /** /me/settings로 가는 요청(메서드·X-CSRF·본문) */
  function settingsRequests() {
    const seen: Array<{ method: string; csrf: string | null; body: unknown }> = []
    server.events.on('request:start', async ({ request }) => {
      if (!new URL(request.url).pathname.endsWith('/me/settings')) return
      const text = request.method === 'GET' ? '' : await request.clone().text()
      seen.push({
        method: request.method,
        csrf: request.headers.get('X-CSRF'),
        body: text === '' ? undefined : JSON.parse(text),
      })
    })
    return seen
  }

  it('서버에 저장된 목소리(영국 남)로 시작한다 — 버튼 글자와 올린 음원 모두', async () => {
    server.use(http.get('*/api/v1/me/settings', () => HttpResponse.json({ voice: 'uk_m' })))
    renderLesson()
    await heading()

    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 남성')
    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'uk_m')}.wav`)
  })

  it('설정이 회차보다 늦게 와도 처음 올린 음원이 저장된 목소리 — 설정을 기다렸다가 듣기 화면을 그린다', async () => {
    server.use(
      http.get('*/api/v1/me/settings', async () => {
        await delay(150) // 회차 목(delay 기본값)보다 늦게
        return HttpResponse.json({ voice: 'uk_m' })
      }),
    )
    renderLesson()
    await heading()

    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'uk_m')}.wav`)
    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 남성')
  })

  it('고른 적 없으면(null) 미국 여성', async () => {
    server.use(http.get('*/api/v1/me/settings', () => HttpResponse.json({ voice: null })))
    renderLesson()
    await heading()

    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 미국 여성')
  })

  it('설정을 받지 못해도(403) 듣기 화면은 뜨고 미국 여성', async () => {
    server.use(
      http.get('*/api/v1/me/settings', () =>
        HttpResponse.json({ status: 403, code: 'FORBIDDEN', title: '권한 없음' }, { status: 403 }),
      ),
    )
    renderLesson()
    await heading()

    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 미국 여성')
  })

  it('목소리를 바꾸면 화면을 먼저 바꾸고 PATCH { voice }(X-CSRF) — 다시 들어와도 그 목소리', async () => {
    document.cookie = 'csrf=c146; path=/'
    try {
      const seen = settingsRequests()
      const user = userEvent.setup()
      const first = renderLesson()
      await heading()

      await chooseVoice(user, '영국 여성')
      expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 여성')
      await waitFor(() => expect(seen.filter((r) => r.method === 'PATCH')).toHaveLength(1))
      const patch = seen.find((r) => r.method === 'PATCH')
      expect(patch?.body).toEqual({ voice: 'uk_w' })
      expect(patch?.csrf).toBe('c146')
      expect(localStorage.length).toBe(0) // 기기에는 저장하지 않는다

      first.unmount()
      renderLesson()
      await heading()
      expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 여성')
    } finally {
      document.cookie = 'csrf=; path=/; expires=Thu, 01 Jan 1970 00:00:00 GMT'
    }
  })

  it('PATCH가 실패해도 고른 목소리로 계속 듣는다(안내 없음)', async () => {
    server.use(
      http.patch('*/api/v1/me/settings', () =>
        HttpResponse.json({ status: 500, code: 'INTERNAL', title: '오류' }, { status: 500 }),
      ),
    )
    const user = userEvent.setup()
    renderLesson()
    await heading()
    listen(0, 2)
    play.mockClear()

    await chooseVoice(user, '영국 남성')

    expect(voiceButton()).toHaveAccessibleName('음성 고르기, 지금 영국 남성')
    expect(audio().getAttribute('src')).toBe(`/mock-audio/${LESSON_MOCK.durationMs(5, 'uk_m')}.wav`)
    expect(play).toHaveBeenCalledTimes(1)
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument())
  })
})

describe('BE #18 계약 — 레벨 색, 문장 시각 없음', () => {
  it('반 레벨(level.code L2)을 <html data-level="green">으로 — colorHex는 쓰지 않는다(DESIGN.md)', async () => {
    renderLesson()
    await heading()

    expect(LESSON_MOCK.level.code).toBe('L2')
    expect(document.documentElement).toHaveAttribute('data-level', 'green')
    expect(screen.getByRole('main').style.getPropertyValue('--level')).toBe('')
  })

  it('timings가 []면 강조·문장 이동 없이 재생만 — 안내 카드도 안 들은 문장을 세지 않는다', async () => {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        for (const p of detail.passages) for (const v of p.voices) v.timings = []
        return HttpResponse.json(detail)
      }),
    )
    const user = userEvent.setup()
    renderLesson()
    await heading()

    listen(0, 20)
    expect(testCard()).toHaveTextContent(/전체\s*1:23/)
    expect(screen.queryByRole('img', { name: /^문장/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', { name: '문장 고르기' })).not.toBeInTheDocument()
    expect(within(testCard()).getByRole('button', { name: '이 문장 다시' })).toBeDisabled()
    expect(within(testCard()).getByRole('button', { name: '앞 문장' })).toBeDisabled()

    audio().paused = true
    fire(audio(), 'pause')
    play.mockClear()
    await user.click(screen.getByRole('button', { name: '다음 지문' }))
    expect(nudge()).toHaveTextContent('들은 구간 30%')
    expect(nudge()).not.toHaveTextContent('미국 여')
    expect(nudge()).not.toHaveTextContent('안 들은 문장')
    await user.click(within(nudge() as HTMLElement).getByRole('button', { name: '이어서 듣기' }))
    expect(play).toHaveBeenCalledTimes(1)
    expect(audio().currentTime).toBe(20) // 자리를 옮기지 않고 이어서
  })
})

describe('청취 기록(03 §3.1)', () => {
  it('지문을 10초마다 fetch로 보내고, 건너뛴 곳은 보내지 않는다(TRK-01·03)', async () => {
    renderLesson()
    await heading()
    // 추적기(10초 타이머)는 화면이 뜰 때 붙었다 — 그 뒤 가짜 타이머로 바꾸면 그 타이머를 못 움직이므로,
    // 지문 탭을 다시 골라 추적기를 새로 붙인다
    vi.useFakeTimers()
    try {
      act(() => {
        screen.getByRole('button', { name: '지문 6 아직 안 들음' }).click()
      })
      await act(() => vi.advanceTimersByTimeAsync(0))
      listen(0, 8)
      const element = audio()
      fire(element, 'seeking')
      element.currentTime = 40
      fire(element, 'timeupdate')
      element.currentTime = 43
      fire(element, 'timeupdate')
      await act(() => vi.advanceTimersByTimeAsync(10_000))
      await act(() => vi.advanceTimersByTimeAsync(1_000))

      expect(flushBodies).toHaveLength(1)
      expect(flushBodies[0]).toMatchObject({
        trackId: LESSON_MOCK.passageTrackId(6, 'us_w'),
        final: false,
        segments: [
          expect.objectContaining({ startMs: 0, endMs: 8000 }),
          expect.objectContaining({ startMs: 40000, endMs: 43000 }),
        ],
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('지문을 끝까지 들어 서버가 완료라고 하면 탭에 완료 표시(서버 값)', async () => {
    renderLesson()
    await heading()

    listen(0, seconds(5))
    finish(seconds(5))

    expect(await screen.findByRole('button', { name: '지문 5 듣는 중 · 완료' })).toBeInTheDocument()
    expect(screen.getByText('지문 듣기 5 / 6')).toBeInTheDocument()
    expect(player()).toHaveTextContent('들은 구간 100%')
  })

  it('마지막 지문까지 끝나면 회차 상태도 서버 값(완료)으로 바꾸고 홈·회차 목록을 다시 받게 한다', async () => {
    const user = userEvent.setup()
    const { client } = renderLesson()
    await heading()
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    listen(0, seconds(5))
    finish(seconds(5))
    await screen.findByRole('button', { name: '지문 5 듣는 중 · 완료' })
    await user.click(screen.getByRole('button', { name: '지문 6 아직 안 들음' }))
    listen(0, seconds(6))
    finish(seconds(6))
    await screen.findByRole('button', { name: '지문 6 듣는 중 · 완료' })
    // 서버가 6 / 6이라 하면 복습이 열린다
    expect(screen.getByRole('button', { name: '복습하기 · 본문 보며 듣기' })).toBeInTheDocument()

    const detail = client.getQueryData<{ completion: { status: string } }>([
      'student',
      'lesson',
      LESSON_MOCK.code,
    ])
    expect(detail?.completion.status).toBe('completed')
    expect(screen.getByText('지문 듣기 6 / 6')).toBeInTheDocument()
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['student', 'home'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['student', 'lessons'] })
  })

  it('응답의 회차 상태가 그대로면 홈·회차 목록을 다시 받지 않는다', async () => {
    const { client } = renderLesson()
    await heading()
    const invalidate = vi.spyOn(client, 'invalidateQueries')
    const applied = vi.spyOn(client, 'setQueryData')

    listen(0, 3)
    const element = audio()
    element.paused = true
    fire(element, 'pause')

    // 응답을 캐시에 반영할 때까지 기다린다(상태 비교는 그 직전)
    await waitFor(() => expect(applied).toHaveBeenCalled())
    expect(invalidate).not.toHaveBeenCalled()
  })

  it('일시정지는 fetch(final)로 한 번 — StrictMode에서도', async () => {
    renderLesson(LESSON_MOCK.code, { strict: true })
    await heading()

    listen(0, 3)
    const element = audio()
    element.paused = true
    fire(element, 'pause')

    await waitFor(() => expect(flushBodies).toHaveLength(1))
    expect(flushBodies[0]).toMatchObject({
      final: true,
      trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
      segments: [expect.objectContaining({ startMs: 0, endMs: 3000 })],
    })
    expect(beacon).not.toHaveBeenCalled()
  })

  it('홈 버튼으로 나가도 들은 구간을 sendBeacon(final)으로 보낸다(뒤로와 같은 처리)', async () => {
    const user = userEvent.setup()
    const { router } = renderLesson()
    await heading()
    listen(0, 6)

    await user.click(screen.getByRole('link', { name: '홈으로' }))

    expect(router.state.location.pathname).toBe('/')
    expect(beacon).toHaveBeenCalledTimes(1)
    const body = await beaconBody(0)
    expect(body).toMatchObject({ final: true, trackId: LESSON_MOCK.passageTrackId(5, 'us_w') })
    expect(body.segments).toEqual([expect.objectContaining({ startMs: 0, endMs: 6000 })])
  })

  it('화면을 떠나면 홈·회차 목록을 다시 받게 한다 — beacon은 응답(완료)을 받지 못한다', async () => {
    const { router, client } = renderLesson()
    await heading()
    listen(0, 4)
    const invalidate = vi.spyOn(client, 'invalidateQueries')

    await act(() => router.navigate('/lessons'))

    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['student', 'home'] })
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['student', 'lessons'] })
  })

  it('듣다가 화면을 떠나면 들은 구간을 sendBeacon(final, text/plain)으로 보낸다', async () => {
    const { router } = renderLesson()
    await heading()
    listen(0, 4)

    await act(() => router.navigate('/lessons'))

    expect(beacon).toHaveBeenCalledTimes(1)
    const [, blob] = beacon.mock.calls[0]
    expect(blob.type).toBe('text/plain;charset=utf-8')
    const body = await beaconBody(0)
    expect(body).toMatchObject({ final: true })
    expect(body.segments).toEqual([expect.objectContaining({ startMs: 0, endMs: 4000 })])
  })
})

describe('소리가 안 날 때 · 잠금화면', () => {
  it('음원 오류 → refresh 한 번(서명 쿠키 403일 수 있다) → 같은 자리에서 다시 불러와 이어 재생', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let refreshes = 0
    server.use(
      http.post('*/api/v1/auth/refresh', () => {
        refreshes += 1
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderLesson()
    await heading()
    listen(10, 20)
    play.mockClear()
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load')

    fire(audio(), 'error')

    await waitFor(() => expect(load).toHaveBeenCalledTimes(1))
    expect(refreshes).toBe(1)
    expect(play).toHaveBeenCalledTimes(1) // 듣던 중이었다
    metadata(seconds(5))
    expect(audio().currentTime).toBe(20)
    expect(within(player()).queryByRole('alert')).not.toBeInTheDocument()

    // 다시 불러와도 오류면(재생이 시작되기 전) 더 refresh하지 않고 안내
    fire(audio(), 'error')
    expect(within(player()).getByRole('alert')).toHaveTextContent('소리를 불러오지 못했어요')
    expect(refreshes).toBe(1)
  })

  it('음원을 못 불러오고 refresh도 실패하면(5xx) 안내와 다시 불러오기 — 듣던 자리에서 이어 불러온다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    server.use(http.post('*/api/v1/auth/refresh', () => new HttpResponse(null, { status: 503 })))
    const user = userEvent.setup()
    const { router } = renderLesson()
    await heading()
    listen(10, 20)
    play.mockClear()

    fire(audio(), 'error')

    expect(await within(player()).findByRole('alert')).toHaveTextContent('소리를 불러오지 못했어요')
    await user.click(within(player()).getByRole('button', { name: '다시 불러오기' }))
    expect(play).toHaveBeenCalledTimes(1)
    expect(within(player()).queryByRole('alert')).not.toBeInTheDocument()
    audio().currentTime = 0 // 새로 불러오면 0초부터 — 음원 정보를 받은 뒤 옮긴다
    metadata(seconds(5))
    expect(audio().currentTime).toBe(20)
    expect(router.state.location.pathname).toBe(`/lessons/${LESSON_MOCK.code}`)
  })

  it('다시 불러오다 또 오류면 "다시 불러오기"는 가려던 자리(듣던 자리)에서 이어 불러온다', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    server.use(http.post('*/api/v1/auth/refresh', () => new HttpResponse(null, { status: 204 })))
    const user = userEvent.setup()
    renderLesson()
    await heading()
    listen(10, 20)
    const load = vi.spyOn(HTMLMediaElement.prototype, 'load')

    fire(audio(), 'error')
    await waitFor(() => expect(load).toHaveBeenCalledTimes(1)) // refresh 뒤 20초로 다시 불러오는 중
    audio().currentTime = 0 // 새로 불러온 음원은 0초 — 음원 정보가 오기 전에 또 오류
    fire(audio(), 'error')

    expect(within(player()).getByRole('alert')).toHaveTextContent('소리를 불러오지 못했어요')
    await user.click(within(player()).getByRole('button', { name: '다시 불러오기' }))
    metadata(seconds(5))
    expect(audio().currentTime).toBe(20)
  })

  it('음원 오류 뒤 refresh가 401이면 세션이 끝난 것 — 입장 화면으로(다시 불러오기를 되풀이하지 않는다)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    server.use(http.post('*/api/v1/auth/refresh', () => new HttpResponse(null, { status: 401 })))
    const { router } = renderLesson()
    await heading()

    fire(audio(), 'error')

    await waitFor(() => expect(router.state.location.pathname).toBe('/join'))
    expect(router.state.location.state).toEqual({ reason: 'sessionExpired' })
  })

  it('브라우저가 재생을 막으면 안내(새 load가 끼어든 AbortError는 무시)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const user = userEvent.setup()
    renderLesson()
    await heading()

    play.mockRejectedValueOnce(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    await user.click(screen.getByRole('button', { name: '재생' }))
    expect(within(player()).queryByRole('alert')).not.toBeInTheDocument()

    play.mockRejectedValueOnce(Object.assign(new Error('blocked'), { name: 'NotAllowedError' }))
    await user.click(screen.getByRole('button', { name: '재생' }))
    expect(await within(player()).findByRole('alert')).toHaveTextContent('재생이 멈췄어요')
  })

  it('Media Session: 제목 "Reading Day 5 · 지문 5 · 미국 여 · 1.0×", 재생·일시정지는 각각', async () => {
    const handlers = new Map<string, (() => void) | null>()
    const session = {
      metadata: null as unknown,
      playbackState: 'none',
      setActionHandler: (action: string, handler: (() => void) | null) =>
        handlers.set(action, handler),
    }
    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true })
    vi.stubGlobal(
      'MediaMetadata',
      class {
        title: string
        artist: string
        constructor(init: { title: string; artist: string }) {
          this.title = init.title
          this.artist = init.artist
        }
      },
    )
    const user = userEvent.setup()
    renderLesson()
    await heading()

    expect(session.metadata).toMatchObject({
      title: 'Reading Day 5 · 지문 5 · 미국 여 · 1.0×',
      artist: '제이G 4 Seasons',
    })
    const pauseSpy = vi.mocked(HTMLMediaElement.prototype.pause)
    pauseSpy.mockClear()
    act(() => handlers.get('pause')?.())
    expect(pauseSpy).toHaveBeenCalledTimes(1)
    expect(play).not.toHaveBeenCalled()
    act(() => handlers.get('play')?.())
    expect(play).toHaveBeenCalledTimes(1)

    await user.click(within(rates()).getByRole('button', { name: '1.2' }))
    expect(session.metadata).toMatchObject({ title: 'Reading Day 5 · 지문 5 · 미국 여 · 1.2×' })
    await chooseVoice(user, '영국 여성')
    expect(session.metadata).toMatchObject({ title: 'Reading Day 5 · 지문 5 · 영국 여 · 1.2×' })
  })

  it('Media Session: 책 순서 회차는 제목의 지문 숫자도 교재 번호(#291) — 처음·지문 바꿈·음성 바꿈', async () => {
    const session = { metadata: null as unknown, playbackState: 'none', setActionHandler: () => {} }
    Object.defineProperty(navigator, 'mediaSession', { value: session, configurable: true })
    vi.stubGlobal(
      'MediaMetadata',
      class {
        title: string
        constructor(init: { title: string }) {
          this.title = init.title
        }
      },
    )
    // 아무 지문도 완료 전 — 처음 고르는 지문은 교재 1번(no 2)
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.bookCode)
        for (const p of detail.passages) p.completed = false
        return HttpResponse.json(detail)
      }),
    )
    const user = userEvent.setup()
    renderLesson(LESSON_MOCK.bookCode)
    await screen.findByRole('heading', { name: 'Reading Day 2' })

    expect(session.metadata).toMatchObject({ title: 'Reading Day 2 · 지문 1 · 미국 여 · 1.0×' })
    await user.click(screen.getByRole('button', { name: /^지문 3 / })) // no 1
    expect(session.metadata).toMatchObject({ title: 'Reading Day 2 · 지문 3 · 미국 여 · 1.0×' })
    await chooseVoice(user, '영국 여성')
    expect(session.metadata).toMatchObject({ title: 'Reading Day 2 · 지문 3 · 영국 여 · 1.0×' })
  })
})

// S-08 회차 완료(지시문 §6.6) — 서버 회차 상태가 완료로 바뀌는 순간 한 번, 주소 없이 S-05 위에 덮는다
describe('S-08 회차 완료', () => {
  /** 다음 flush 응답이 "회차 완료"(서버 값) */
  function completeOnFlush() {
    server.use(
      http.post('*/api/v1/listening/flush', () =>
        HttpResponse.json({
          track: { trackId: LESSON_MOCK.passageTrackId(5, 'us_w'), coverage: 1, completed: true },
          passage: { no: 5, coverage: 1, completed: true },
          lesson: {
            code: LESSON_MOCK.code,
            status: 'completed',
            requiredDone: 6,
            requiredTotal: 6,
          },
          dropped: 0,
        }),
      ),
    )
  }
  /** 듣다가 멈춤 → 화면이 보이는 끝이라 fetch(final)로 보내 응답을 받는다 */
  function listenAndPause() {
    listen(0, 3)
    const element = audio()
    element.paused = true
    fire(element, 'pause')
  }
  const dialog = () => screen.findByRole('dialog', { name: 'Reading Day 5 완료' })

  it('처음으로 다 완료한 순간 S-05 위에 뜬다 — 제목에 포커스, 들은 분량, 지문 6 / 6, 단어·홈 버튼', async () => {
    completeOnFlush()
    const { router } = renderLesson()
    await heading()

    listenAndPause()

    const complete = await dialog()
    expect(within(complete).getByRole('heading', { name: 'Reading Day 5 완료' })).toHaveFocus()
    // 들은 분량(#130, BE #59) = 지문 coverage × 고른 목소리(us_w) 길이의 합: 지문 1~4는 1, 지문 5는 flush
    // 응답의 passage.coverage 1, 지문 6은 0. 칸 순서는 들은 분량 → 지문
    const heardMs = [1, 2, 3, 4, 5].reduce((sum, no) => sum + LESSON_MOCK.durationMs(no, 'us_w'), 0)
    const terms = within(complete).getAllByRole('term')
    expect(terms.map((term) => term.textContent)).toEqual(['들은 분량', '지문'])
    expect(within(complete).getByText(formatHeardAmount(heardMs))).toBeInTheDocument()
    expect(within(complete).getByText('6 / 6')).toBeInTheDocument()
    expect(within(complete).queryByText('들은 시간')).not.toBeInTheDocument()
    expect(within(complete).getByRole('link', { name: '오늘 단어 57개 보기' })).toHaveAttribute(
      'href',
      `/lessons/${LESSON_MOCK.code}/words`,
    )
    expect(within(complete).getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/')
    // 주소는 그대로(S-05 위에 덮음), 뒤의 S-05는 누르거나 읽히지 않는다
    expect(router.state.location.pathname).toBe(`/lessons/${LESSON_MOCK.code}`)
    const behind = screen.getByRole('heading', { name: 'Reading Day 5', level: 1, hidden: true })
    expect(behind.closest('[inert]')).not.toBeNull()
  })

  it('지문 coverage가 모두 0이면(합 0) 들은 분량 칸 없이 지문 한 칸만(#130)', async () => {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        for (const passage of detail.passages) passage.coverage = 0
        return HttpResponse.json(detail)
      }),
      http.post('*/api/v1/listening/flush', () =>
        HttpResponse.json({
          track: {
            trackId: LESSON_MOCK.passageTrackId(5, 'us_w'),
            coverage: 0.4,
            completed: false,
          },
          passage: { no: 5, coverage: 0, completed: false },
          lesson: {
            code: LESSON_MOCK.code,
            status: 'completed',
            requiredDone: 6,
            requiredTotal: 6,
          },
          dropped: 0,
        }),
      ),
    )
    renderLesson()
    await heading()

    listenAndPause()

    const complete = await dialog()
    expect(
      within(complete)
        .getAllByRole('term')
        .map((term) => term.textContent),
    ).toEqual(['지문'])
    expect(within(complete).queryByText('들은 분량')).not.toBeInTheDocument()
  })

  it('뒤로 가기는 완료 화면을 닫고 S-05로', async () => {
    completeOnFlush()
    const { router } = renderLesson()
    await heading()
    listenAndPause()
    await dialog()

    await act(() => router.navigate(-1))

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(router.state.location.pathname).toBe(`/lessons/${LESSON_MOCK.code}`)
    expect(screen.getByRole('heading', { name: 'Reading Day 5', level: 1 })).toBeInTheDocument()
  })

  it('이미 완료한 회차를 다시 들으면(완료 → 완료) 뜨지 않는다', async () => {
    reviewOpenMock()
    completeOnFlush()
    const { client } = renderLesson()
    await heading()
    const applied = vi.spyOn(client, 'setQueryData')

    listenAndPause()

    await waitFor(() => expect(applied).toHaveBeenCalled())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('오늘 단어가 없으면 버튼은 "홈으로" 하나(주 버튼)', async () => {
    server.use(
      http.get('*/api/v1/student/lessons/:code', () => {
        const detail = buildLessonDetail(LESSON_MOCK.code)
        detail.words.total = 0
        return HttpResponse.json(detail)
      }),
    )
    completeOnFlush()
    renderLesson()
    await heading()

    listenAndPause()

    const complete = await dialog()
    expect(within(complete).getAllByRole('link')).toHaveLength(1)
    expect(within(complete).getByRole('link', { name: '홈으로' })).toBeInTheDocument()
  })

  it('응답이 오기 전에 S-05를 떠났으면 완료 화면으로 되돌아오지 않는다', async () => {
    let answer: () => void = () => {}
    const answered = new Promise<void>((resolve) => (answer = resolve))
    server.use(
      http.post('*/api/v1/listening/flush', async () => {
        await answered
        return HttpResponse.json({
          track: { trackId: LESSON_MOCK.passageTrackId(5, 'us_w'), coverage: 1, completed: true },
          passage: { no: 5, coverage: 1, completed: true },
          lesson: {
            code: LESSON_MOCK.code,
            status: 'completed',
            requiredDone: 6,
            requiredTotal: 6,
          },
          dropped: 0,
        })
      }),
    )
    const { router, client } = renderLesson()
    await heading()
    const applied = vi.spyOn(client, 'setQueryData')
    listenAndPause()
    await act(() => router.navigate('/lessons'))

    answer()

    await waitFor(() => expect(applied).toHaveBeenCalled())
    expect(router.state.location.pathname).toBe('/lessons')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
