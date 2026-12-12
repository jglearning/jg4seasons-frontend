import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'
import { server } from '../mocks/node'

// 테스트가 끝날 때 남긴 요청은 그 테스트의 목이 받고 끝나야 한다(#122).
// 목 매칭은 fetch를 부른 순간이 아니라 조금 뒤라, 테스트가 요청을 보내자마자 끝나면 다음 테스트가
// server.use로 건 목이 그 요청을 가져갈 수 있었다(조사 때 3개 파일에서 63건). setup.ts의 afterEach가
// 그 테스트의 요청이 끝날 때까지 기다린 뒤 목을 되돌린다 — 기다림이 빠지면 둘째 테스트가 실패한다.
// 두 테스트는 이 순서로 붙어 있어야 한다(파일 안 테스트는 차례로 돈다)
const ME = 'http://localhost:3000/api/v1/me'

describe('테스트 사이에 남은 요청', () => {
  it('요청을 보내자마자 끝난다', () => {
    void fetch(ME)
  })

  it('앞 테스트가 남긴 요청은 이 테스트의 목에 오지 않는다', async () => {
    let caught = 0
    server.use(
      http.get(ME, () => {
        caught += 1
        return HttpResponse.json({ title: '앞 테스트의 요청을 받음' }, { status: 418 })
      }),
    )
    // 남은 요청이 있었다면 매칭될 시간
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(caught).toBe(0)
  })
})
