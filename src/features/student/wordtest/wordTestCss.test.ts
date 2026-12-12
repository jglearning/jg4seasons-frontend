import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// 단어시험 화면 여럿(시험 탭·허브·제출·표시·결과)이 이 CSS Module 하나를 같이 쓴다.
// 같은 이름을 두 번 정의하면 두 화면이 서로의 스타일을 받는다(#244 — AI 결과 묶음에 시험 탭 상자가 겹침).
// jsdom은 CSS Module 스타일을 계산하지 않으니 파일 글자로 지킨다
// (`?raw` import는 테스트에서 CSS 처리에 걸려 글자가 오지 않고, jsdom의 import.meta.url은 file: 주소가 아님 — 저장소 루트 기준 경로)
const css = readFileSync('src/features/student/wordtest/WordTest.module.css', 'utf8')

describe('WordTest.module.css', () => {
  it('맨 바깥 클래스 규칙은 이름마다 한 번만 정의한다', () => {
    const names = [...css.matchAll(/^\.([\w-]+) \{/gm)].map((m) => m[1])
    expect(names.length).toBeGreaterThan(50)
    const dup = names.filter((name, i) => names.indexOf(name) !== i)
    expect(dup).toEqual([])
  })
})
