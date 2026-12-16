import { setupWorker } from 'msw/browser'
import { handlers } from './handlers'
import { applyMockLevel } from './mockLevel'
import { applyMockSession } from './mockSession'
import {
  seedSelfSubmission,
  seedViewSubmission,
  seedWordTestSubmission,
  TEACHER_WORD_TEST_MOCK,
  WORD_TEST_MOCK,
} from './wordTestData'

// dev:mock 주소 스위치: ?level=(학생 레벨) · ?as=(로그인한 역할로 시작)
// · ?wordTest=off(학원 단어시험 기능 꺼짐 — 학생 요청·교사 T-03 단어시험 탭 404 FEATURE_DISABLED, 이 탭을 새로 불러올 때까지, #227·#229)
applyMockLevel()
applyMockSession()
// · ?grading=view(학원 채점 방식 정답만 보기 — 새 제출이 submitted, 교사 칸이 제출함, 5강 C에 정답만 보기 제출, #252)
const search = new URLSearchParams(window.location.search)
if (search.get('wordTest') === 'off') {
  WORD_TEST_MOCK.featureEnabled = false
}
const viewMode = search.get('grading') === 'view'
if (viewMode) {
  WORD_TEST_MOCK.gradingMode = 'view'
  TEACHER_WORD_TEST_MOCK.gradingMode = 'view'
}

// 단어시험 허브(#219)가 상태별로 보이게 예시 제출(블랙은 K 코드):
// 1강 네 영역 표시 끝 · 3강 B는 AI 채점 중 · 4강 B는 AI 채점 끝(AI 결과 화면, #244)
// · 5강(오늘) A 표시 끝 + B 표시 대기(D는 문항 없음)
for (const prefix of ['L2-B1', 'K-B1']) {
  seedSelfSubmission(`${prefix}-01`, 'A', [3, 8])
  seedSelfSubmission(`${prefix}-01`, 'B', [7, 14, 21, 28])
  seedSelfSubmission(`${prefix}-01`, 'C', [5])
  seedSelfSubmission(`${prefix}-01`, 'D', [2, 9])
  seedWordTestSubmission(`${prefix}-03`, 'grading')
  seedWordTestSubmission(`${prefix}-04`, 'graded')
  seedSelfSubmission(`${prefix}-05`, 'A', [3, 8, 12, 20])
  seedSelfSubmission(`${prefix}-05`, 'B')
  if (viewMode) seedViewSubmission(`${prefix}-05`, 'C')
}

export const worker = setupWorker(...handlers)
