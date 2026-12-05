import { screen } from '@testing-library/react'
import { notifySessionExpired } from '../api'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { saveJoinCode } from '../features/auth/joinCode'
import { AUTH_MOCK, resetAuthMock, setMockSession } from '../mocks/handlers'
import { server } from '../mocks/node'
import { isPreviewSession, setPreviewSession } from '../shared/previewSession'
import { renderRoutes } from '../test/render'
import { routes } from './routes'

// TCH-10(BE #115): 교사가 T-03에서 미리보기 학생으로 들어가기·새 학생으로 보기, 학생 화면의 "미리보기 중" 띠
beforeEach(() => {
  localStorage.clear()
  resetAuthMock()
})

afterEach(() => {
  server.events.removeAllListeners()
})

const MATRIX = '/teacher/classes/12'
const BAND = '미리보기 중 · 교사 화면으로'

/** 미리보기 요청 경로를 센다(목 응답은 그대로) */
function countPreviewRequests() {
  const paths: string[] = []
  server.events.on('request:start', ({ request }) => {
    const path = new URL(request.url).pathname
    if (path.includes('/preview')) paths.push(path)
  })
  return paths
}

async function openMatrix() {
  setMockSession('teacher')
  const rendered = renderRoutes(routes, { initialEntries: [MATRIX] })
  await screen.findByRole('heading', { name: '겨울 그린 A반 청취 현황', level: 1 })
  return { ...rendered, user: userEvent.setup() }
}

describe('T-03 학생 화면으로 보기', () => {
  it('누르면 교사 로그인이 끝난다는 안내부터 보이고, 열기를 누르면 들어가기 요청 뒤 학생 홈과 띠', async () => {
    const paths = countPreviewRequests()
    const { router, user } = await openMatrix()

    await user.click(screen.getByRole('button', { name: '학생 화면으로 보기' }))
    const confirm = screen.getByRole('group', { name: '학생 화면으로 보기 확인' })
    expect(confirm).toHaveTextContent('이 기기의 교사 로그인은 끝남')
    expect(screen.getByRole('button', { name: '학생 화면으로 보기' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(paths).toEqual([])

    await user.click(screen.getByRole('button', { name: '학생 화면 열기' }))

    expect(await screen.findByRole('button', { name: BAND })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(paths).toEqual(['/api/v1/teacher/classes/12/preview'])
    expect(isPreviewSession()).toBe(true)
  })

  it('새 학생으로 보기는 reset 경로로 보내고 학생 홈으로 간다', async () => {
    const paths = countPreviewRequests()
    const { router, user } = await openMatrix()

    await user.click(screen.getByRole('button', { name: '새 학생으로 보기' }))
    expect(screen.getByRole('group', { name: '새 학생으로 보기 확인' })).toHaveTextContent(
      '기록이 빈 새 미리보기 학생',
    )
    // 확인 칸 안의 보내기 버튼(머리의 같은 이름 버튼과 구분)
    const buttons = screen.getAllByRole('button', { name: '새 학생으로 보기' })
    await user.click(buttons[buttons.length - 1])

    expect(await screen.findByRole('button', { name: BAND })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/')
    expect(paths).toEqual(['/api/v1/teacher/classes/12/preview/reset'])
  })

  it('취소하면 확인 칸을 닫고 요청하지 않는다', async () => {
    const paths = countPreviewRequests()
    const { user } = await openMatrix()

    await user.click(screen.getByRole('button', { name: '학생 화면으로 보기' }))
    await user.click(screen.getByRole('button', { name: '취소' }))

    expect(screen.queryByRole('group', { name: '학생 화면으로 보기 확인' })).not.toBeInTheDocument()
    expect(paths).toEqual([])
  })

  it('열기를 빠르게 두 번 눌러도 한 번만 보낸다(보내는 중 다시 누르기 무시)', async () => {
    const paths = countPreviewRequests()
    const { user } = await openMatrix()

    await user.click(screen.getByRole('button', { name: '학생 화면으로 보기' }))
    const open = screen.getByRole('button', { name: '학생 화면 열기' })
    await user.dblClick(open)

    expect(await screen.findByRole('button', { name: BAND })).toBeInTheDocument()
    expect(paths).toEqual(['/api/v1/teacher/classes/12/preview'])
  })

  it.each([
    [404, 'NOT_FOUND', '반을 찾을 수 없습니다'],
    [403, 'FORBIDDEN', '권한이 없습니다'],
  ])('%i이면 서버 문구를 보이고 교사 화면에 남는다', async (status, code, title) => {
    server.use(
      http.post('*/api/v1/teacher/classes/:classId/preview', () =>
        HttpResponse.json(
          { title, status, code, detail: title },
          { status, headers: { 'Content-Type': 'application/problem+json' } },
        ),
      ),
    )
    const { router, user } = await openMatrix()

    await user.click(screen.getByRole('button', { name: '학생 화면으로 보기' }))
    await user.click(screen.getByRole('button', { name: '학생 화면 열기' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(title)
    expect(router.state.location.pathname).toBe(MATRIX)
    expect(isPreviewSession()).toBe(false)
    // 실패하면 다시 누를 수 있다
    expect(screen.getByRole('button', { name: '학생 화면 열기' })).toBeEnabled()
  })
})

describe('학생 화면의 미리보기 띠', () => {
  it('/me preview가 false인 학생에게는 띠가 없다', async () => {
    setMockSession('student')
    renderRoutes(routes, { initialEntries: ['/'] })

    await screen.findByRole('heading', { level: 1, name: 'Reading Day 5' })
    expect(screen.queryByRole('button', { name: BAND })).not.toBeInTheDocument()
  })

  it('/me preview가 true면 다른 학생 화면에도 띠가 있고, 표시를 잃었어도 다시 켠다', async () => {
    setMockSession('preview')
    renderRoutes(routes, { initialEntries: ['/lessons'] })

    expect(await screen.findByRole('button', { name: BAND })).toBeInTheDocument()
    expect(isPreviewSession()).toBe(true)
  })

  it('띠를 누르면 로그아웃하고 교사 로그인으로 간다(표시는 다음 로그인까지 남김)', async () => {
    setMockSession('preview')
    const { router } = renderRoutes(routes, { initialEntries: ['/'] })
    const user = userEvent.setup()
    const logouts: string[] = []
    server.events.on('request:start', ({ request }) => {
      if (new URL(request.url).pathname === '/api/v1/auth/logout') logouts.push(request.method)
    })

    await user.click(await screen.findByRole('button', { name: BAND }))

    expect(await screen.findByRole('heading', { name: '교사 로그인' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/teacher/login')
    expect(logouts).toEqual(['POST'])
    expect(isPreviewSession()).toBe(true)
  })

  // main CI에서 띠 테스트가 /join으로 간 원인(#209): 로그아웃 중이던 다른 요청의 401 → 세션 만료 처리가
  // 교사 로그인으로 이동이 끝나기 전(주소 /)에 불림. 그 시점을 고정해 재현
  it.each([0, 1, 2, 5, 10])(
    '로그아웃 응답 %ims 뒤 세션 만료 알림이 와도 교사 로그인에 남는다',
    async (ms) => {
      setMockSession('preview')
      server.use(
        http.post('*/api/v1/auth/logout', () => {
          resetAuthMock()
          setTimeout(() => notifySessionExpired(), ms)
          return new HttpResponse(null, { status: 204 })
        }),
      )
      const { router } = renderRoutes(routes, { initialEntries: ['/'] })
      const user = userEvent.setup()

      await user.click(await screen.findByRole('button', { name: BAND }))
      expect(await screen.findByRole('heading', { name: '교사 로그인' })).toBeInTheDocument()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(router.state.location.pathname).toBe('/teacher/login')
    },
  )

  it('로그아웃이 실패하면 학생 화면에 남고 다시 누르라고 안내한다', async () => {
    setMockSession('preview')
    server.use(http.post('*/api/v1/auth/logout', () => HttpResponse.json({}, { status: 500 })))
    const { router } = renderRoutes(routes, { initialEntries: ['/'] })
    const user = userEvent.setup()

    await user.click(await screen.findByRole('button', { name: BAND }))

    expect(await screen.findByRole('alert')).toHaveTextContent('교사 화면으로 가지 못했어요')
    expect(router.state.location.pathname).toBe('/')
    expect(isPreviewSession()).toBe(true)
  })
})

describe('미리보기 세션이 끝났을 때', () => {
  it('학생 화면에서 refresh가 실패하면 개인 코드 입력이 아니라 교사 로그인으로 보낸다', async () => {
    saveJoinCode(AUTH_MOCK.joinCode) // 기기에 반이 있어도
    setMockSession('preview')
    const { router, client } = renderRoutes(routes, { initialEntries: ['/'] })
    await screen.findByRole('button', { name: BAND })

    resetAuthMock() // 2시간 동안 쓰지 않아 서버 세션이 끝남
    await client.invalidateQueries({ queryKey: ['me'] })

    expect(await screen.findByRole('heading', { name: '교사 로그인' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/teacher/login')
    expect(screen.getByRole('status')).toHaveTextContent('로그인 시간이 지났습니다')
  })

  it('다시 연 탭(/me 없음)에서도 표시가 있으면 교사 로그인으로 보낸다', async () => {
    setPreviewSession(true)
    const { router } = renderRoutes(routes, { initialEntries: ['/lessons'] })

    expect(await screen.findByRole('heading', { name: '교사 로그인' })).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/teacher/login')
  })

  it('교사가 다시 로그인하면 표시를 지운다', async () => {
    setPreviewSession(true)
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/teacher/login'] })

    await user.type(screen.getByLabelText('아이디'), 'teacher01')
    await user.type(screen.getByLabelText('비밀번호'), `${AUTH_MOCK.staffPassword}{Enter}`)
    await screen.findByRole('heading', { name: '반 목록', level: 1 })

    expect(isPreviewSession()).toBe(false)
  })
})
