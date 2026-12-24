import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { routes } from '../../app/routes'
import { resetAuthMock, setMockSession } from '../../mocks/handlers'
import { server } from '../../mocks/node'
import { resetSystemMock } from '../../mocks/systemData'
import { hold } from '../../test/hold'
import { renderRoutes } from '../../test/render'
import type { WordTestSettings } from './systemApi'

// O-05 학원 단어 채점 설정(#231, BE #143) — 켜기·채점 방식·쓰는 반, PUT 한 번

let puts: unknown[]

beforeEach(() => {
  resetAuthMock()
  resetSystemMock()
  setMockSession('superadmin')
  puts = []
  server.events.on('request:start', async ({ request }) => {
    const path = new URL(request.url).pathname
    if (request.method === 'PUT' && path.endsWith('/word-test')) {
      puts.push(JSON.parse(await request.clone().text()))
    }
  })
})

afterEach(() => {
  server.events.removeAllListeners()
})

const SETTINGS = '*/api/v1/system/academies/:id/word-test'
const save = () => screen.getByRole('button', { name: '저장' })
const enable = () => screen.getByRole('checkbox', { name: '단어 채점 켜기' })
const classBox = (name: string) => screen.getByRole('checkbox', { name: `${name} 선택` })
const radio = (name: string) => screen.getByRole('radio', { name })
// 줄마다 [반, 상태, 학생 수]
const rows = () =>
  within(screen.getByRole('table', { name: '쓰는 반' }))
    .getAllByRole('row')
    .slice(1)
    .map((r) =>
      within(r)
        .getAllByRole('cell')
        .slice(1)
        .map((c) => c.textContent),
    )

async function open(id = 1) {
  renderRoutes(routes, { initialEntries: [`/system/academies/${id}/word-test`] })
  await screen.findByRole('heading', { name: '단어 채점 설정', level: 1 })
  return userEvent.setup()
}

function problem(status: number, code: string, title: string, detail?: string) {
  return HttpResponse.json(
    { title, status, code, detail, requestId: 'r1' },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

describe('O-03 학원 상세의 단어 채점 묶음', () => {
  it('상태 한 줄(서버 값 그대로)과 설정 링크 → O-05', async () => {
    const user = userEvent.setup()
    renderRoutes(routes, { initialEntries: ['/system/academies/1'] })
    const section = await screen.findByRole('region', { name: '단어 채점' })
    expect(await within(section).findByText('켜짐 · 스스로 채점 · 반 2개')).toBeInTheDocument()

    await user.click(within(section).getByRole('link', { name: '단어 채점 설정 →' }))
    expect(
      await screen.findByRole('heading', { name: '단어 채점 설정', level: 1 }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '← JEY 어학원' })).toHaveAttribute(
      'href',
      '/system/academies/1',
    )
  })

  it('학원 전체(classIds null)는 "학원 전체 반"으로', async () => {
    renderRoutes(routes, { initialEntries: ['/system/academies/2'] })
    const section = await screen.findByRole('region', { name: '단어 채점' })
    expect(await within(section).findByText('켜짐 · AI 채점 · 학원 전체 반')).toBeInTheDocument()
  })
})

describe('O-05 단어 채점 설정', () => {
  it('지금 설정을 그대로 채운다 — 운영 중이 아닌 반은 고를 수 없다', async () => {
    await open()
    expect(screen.getByText('JEY 어학원 · 켜짐 · 스스로 채점 · 반 2개')).toBeInTheDocument()
    expect(enable()).toBeChecked()
    expect(radio('스스로 채점')).toBeChecked()
    expect(
      screen.getByText('채점 방식을 바꾸면 새로 올리는 사진부터 적용됩니다'),
    ).toBeInTheDocument()
    expect(rows()).toEqual([
      ['블루 A', '운영 중', '2명'],
      ['그린 B', '운영 중', '3명'],
      ['민트 C', '운영 중', '7명'],
      ['그린 가을반', '종강', '0명'],
    ])
    expect(classBox('블루 A')).not.toBeChecked()
    expect(classBox('그린 B')).toBeChecked()
    expect(classBox('민트 C')).toBeChecked()
    expect(classBox('그린 가을반')).toBeDisabled()
  })

  it('방식·반을 바꿔 저장하면 PUT 한 번(반은 서버 순서), 응답으로 다시 그리고 O-03 상태 줄도 새 값', async () => {
    const user = await open()
    await user.click(radio('AI 채점'))
    await user.click(classBox('민트 C'))
    await user.click(classBox('블루 A'))
    await user.click(save())

    expect(await screen.findByText('저장했습니다')).toHaveAttribute('role', 'status')
    expect(puts).toEqual([{ enabled: true, grading: 'ai', classIds: [11, 12] }])
    expect(screen.getByText('JEY 어학원 · 켜짐 · AI 채점 · 반 2개')).toBeInTheDocument()

    await user.click(screen.getByRole('link', { name: '← JEY 어학원' }))
    const section = await screen.findByRole('region', { name: '단어 채점' })
    expect(await within(section).findByText('켜짐 · AI 채점 · 반 2개')).toBeInTheDocument()
  })

  // #252, BE #163
  it('"정답만 보기"를 골라 저장하면 grading view, 상태 줄도 "정답만 보기"', async () => {
    const user = await open()
    expect(screen.getByText('사진을 올리면 정답만 보여 줍니다')).toBeInTheDocument()
    await user.click(radio('정답만 보기'))
    await user.click(save())

    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()
    expect(puts).toEqual([{ enabled: true, grading: 'view', classIds: [12, 13] }])
    expect(radio('정답만 보기')).toBeChecked()
    expect(screen.getByText('JEY 어학원 · 켜짐 · 정답만 보기 · 반 2개')).toBeInTheDocument()
  })

  it('켜짐인데 반을 하나도 안 고르면 보내지 않고 안내, 반을 고르면 안내가 사라진다', async () => {
    const user = await open()
    await user.click(classBox('그린 B'))
    await user.click(classBox('민트 C'))
    await user.click(save())

    expect(await screen.findByText('반을 하나 이상 고르세요')).toHaveAttribute('role', 'alert')
    expect(puts).toEqual([])
    expect(classBox('블루 A')).toHaveFocus()

    await user.click(classBox('블루 A'))
    expect(screen.queryByText('반을 하나 이상 고르세요')).not.toBeInTheDocument()
  })

  it('끄면 방식·반을 잠그고 서버의 지난 값으로 되돌려 보낸다', async () => {
    const user = await open()
    await user.click(radio('AI 채점'))
    await user.click(classBox('민트 C'))
    await user.click(enable())

    expect(radio('스스로 채점')).toBeChecked()
    expect(radio('AI 채점')).toBeDisabled()
    expect(classBox('민트 C')).toBeChecked()
    expect(classBox('블루 A')).toBeDisabled()
    expect(screen.getByText('꺼져 있는 동안 채점 방식과 반은 바꿀 수 없습니다')).toBeInTheDocument()

    await user.click(save())
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()
    expect(puts).toEqual([{ enabled: false, grading: 'self', classIds: [12, 13] }])
    expect(screen.getByText('JEY 어학원 · 꺼짐')).toBeInTheDocument()
  })

  it('학원 전체(classIds null)에서 끄면 빈 반 목록을 보낸다(PUT은 null 불가)', async () => {
    const user = await open(2)
    await user.click(enable())
    await user.click(save())
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()
    expect(puts).toEqual([{ enabled: false, grading: 'ai', classIds: [] }])
    expect(screen.getByText('한빛 영어학원 · 꺼짐')).toBeInTheDocument()
  })

  it('끌 때도 운영 중인 반만 보낸다 — 목록에 없는 반(다른 학원)·종강 반은 빠진다', async () => {
    const current: WordTestSettings = {
      enabled: true,
      grading: 'self',
      classIds: [12, 14, 99],
      classes: [
        { id: 12, name: '그린 B', status: 'active', studentCount: 3 },
        { id: 14, name: '그린 가을반', status: 'finished', studentCount: 0 },
      ],
    }
    server.use(http.get(SETTINGS, () => HttpResponse.json(current)))
    const user = await open()
    await user.click(enable())
    await user.click(save())
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()
    expect(puts).toEqual([{ enabled: false, grading: 'self', classIds: [12] }])
  })

  it('학원 전체(classIds null)면 안내하고 반 고르기부터 — 고르면 그 반만 보낸다', async () => {
    const user = await open(2)
    expect(
      screen.getByText('지금은 학원 전체 반에 열려 있습니다. 저장하려면 쓸 반을 고르세요.'),
    ).toBeInTheDocument()
    expect(classBox('블랙 1')).not.toBeChecked()
    expect(classBox('네이비 2')).not.toBeChecked()

    await user.click(save())
    expect(await screen.findByText('반을 하나 이상 고르세요')).toBeInTheDocument()
    await user.click(classBox('블랙 1'))
    await user.click(save())
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()
    expect(puts).toEqual([{ enabled: true, grading: 'ai', classIds: [21] }])
    expect(
      screen.queryByText('지금은 학원 전체 반에 열려 있습니다. 저장하려면 쓸 반을 고르세요.'),
    ).not.toBeInTheDocument()
  })

  it('지금 설정에 운영 중이 아닌 반이 있으면 저장하면 빠진다고 안내하고 그 반은 보내지 않는다', async () => {
    const current: WordTestSettings = {
      enabled: true,
      grading: 'self',
      classIds: [12, 14],
      classes: [
        { id: 12, name: '그린 B', status: 'active', studentCount: 3 },
        { id: 14, name: '그린 가을반', status: 'finished', studentCount: 0 },
      ],
    }
    server.use(http.get(SETTINGS, () => HttpResponse.json(current)))
    const user = await open()
    expect(screen.getByText('운영 중이 아닌 반 1개는 저장하면 빠집니다')).toBeInTheDocument()
    expect(classBox('그린 가을반')).not.toBeChecked()

    server.use(
      http.put(SETTINGS, () => HttpResponse.json({ ...current, classIds: [12] })),
      http.get(SETTINGS, () => HttpResponse.json({ ...current, classIds: [12] })),
    )
    await user.click(save())
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()
    expect(puts).toEqual([{ enabled: true, grading: 'self', classIds: [12] }])
    expect(screen.queryByText('운영 중이 아닌 반 1개는 저장하면 빠집니다')).not.toBeInTheDocument()
  })

  it('서버 400은 서버 title·detail을 폼 아래에, 저장 버튼으로 포커스', async () => {
    server.use(
      http.put(SETTINGS, () =>
        problem(400, 'VALIDATION', '고를 수 없는 반이 있습니다', '이 학원의 운영 중인 반만'),
      ),
    )
    const user = await open()
    await user.click(save())
    const alert = await screen.findByText(/고를 수 없는 반이 있습니다/)
    expect(alert).toHaveAttribute('role', 'alert')
    expect(alert).toHaveTextContent('이 학원의 운영 중인 반만')
    expect(save()).toHaveFocus()
    expect(screen.queryByText('저장했습니다')).not.toBeInTheDocument()
  })

  it('저장한 뒤 다시 저장하다 실패하면 "저장했습니다"를 지운다', async () => {
    const user = await open()
    await user.click(save())
    expect(await screen.findByText('저장했습니다')).toBeInTheDocument()

    server.use(http.put(SETTINGS, () => problem(500, 'INTERNAL', '서버 오류')))
    await user.click(save())
    expect(await screen.findByText(/서버 오류/)).toHaveAttribute('role', 'alert')
    expect(screen.queryByText('저장했습니다')).not.toBeInTheDocument()
  })

  it('저장 중에 다시 눌러도 한 번만 보낸다', async () => {
    server.use(http.put(SETTINGS, () => hold()))
    const user = await open()
    await user.click(save())
    await user.click(save())
    expect(puts).toHaveLength(1)
  })
})
