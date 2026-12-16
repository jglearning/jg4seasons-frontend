import { queryOptions } from '@tanstack/react-query'
import { api } from '../api'
import { unwrap } from '../api/errors'
import type { components } from '../api/generated/schema'

// 단어시험 회차 허브(#219, BE #128) — 회차의 영역 A~D 상태. 홈 진입 줄·S-05 진입 줄·허브 화면(W-2)이 같이 쓴다.
// 기능 폴더끼리 import하지 않는 규칙 때문에 여기(shared)에 둔다(12/11 결정, FSD의 entities 역할).
// 상태·점수는 서버 값 그대로 — 화면이 하는 계산은 영역 개수 세기뿐

type Schemas = components['schemas']
export type WordTestHub = Schemas['WordTestHub']
export type WordTestHubSection = Schemas['WordTestHubSection']
export type WordTestSection = WordTestHubSection['section']
export type WordTestHubState = WordTestHubSection['state']

/** 영역 이름(교재 표기, 12/11 확정 그림) */
export const SECTION_LABEL: Record<WordTestSection, string> = {
  A: '뜻 쓰기',
  B: '철자 쓰기',
  C: '짧은 글',
  D: '관련어',
}

export const SECTIONS: readonly WordTestSection[] = ['A', 'B', 'C', 'D']

export function isWordTestSection(value: unknown): value is WordTestSection {
  return SECTIONS.includes(value as WordTestSection)
}

/** 회차 허브 주소 — 홈·S-05·목록이 여기로 */
export function wordTestHubPath(lessonCode: string): string {
  return `/lessons/${lessonCode}/word-test`
}

// 쿼리 키의 회차 코드는 교재 회차 식별자라 개인 정보가 아니다
export function hubQuery(lessonCode: string) {
  return queryOptions({
    queryKey: ['student', 'wordTest', 'hub', lessonCode],
    queryFn: () =>
      unwrap(
        api.GET('/api/v1/word-tests/lessons/{lessonCode}/hub', {
          params: { path: { lessonCode } },
        }),
      ),
  })
}

/** 문항이 있는 영역(unavailable 빼고), A→D 순서 그대로 */
export function openSections(hub: WordTestHub): WordTestHubSection[] {
  return hub.sections.filter((s) => s.state !== 'unavailable')
}

/**
 * "n영역 중 m영역 완료" — n = 문항 있는 영역 수, m = 그중 서버 state가 done(채점 끝)이거나
 * submitted(정답만 보기 제출, 채점 없이 끝 — BE #163)인 수
 */
export function hubProgress(hub: WordTestHub): { total: number; done: number } {
  const open = openSections(hub)
  const finished = open.filter((s) => s.state === 'done' || s.state === 'submitted')
  return { total: open.length, done: finished.length }
}
