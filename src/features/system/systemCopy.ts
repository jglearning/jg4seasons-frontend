import type { Copy } from '../../shared/errorMessage'
import type { WordTestGrading } from './systemApi'

// 운영자 화면 문구(명사형) — 서버 title 대신 보일 code별 문구
export const SYSTEM_COPY: Copy = {
  codes: {
    ACADEMY_SLUG_TAKEN: '이미 쓰는 학원 주소입니다',
    LOGIN_ID_TAKEN: '이미 쓰는 아이디입니다',
    FORBIDDEN: '운영자만 할 수 있습니다',
  },
}

// O-04 프리토킹 학생 켜기·끄기. NOT_FOUND는 이 화면에서만 "목록에 없는 학생"(O-03의 NOT_FOUND와 뜻이 다름)
export const TALK_COPY: Copy = {
  codes: {
    ...SYSTEM_COPY.codes,
    NOT_FOUND: '재원생이 아닌 학생이 있어 아무것도 바꾸지 않았습니다. 목록을 다시 불러왔습니다',
  },
}

// O-05 학원 단어시험 설정. 400 VALIDATION(그 학원 반이 아님·운영 중이 아닌 반)은 서버 title·detail 그대로
export const WORD_TEST_COPY: Copy = { codes: { ...SYSTEM_COPY.codes } }

const GRADING = {
  self: '스스로 채점',
  ai: 'AI 채점',
  view: '정답만 보기', // #252, BE #163
} as const satisfies Record<WordTestGrading, string>
export function gradingLabel(grading: WordTestGrading): string {
  return GRADING[grading]
}

// 관리자 화면(admin/format.ts)과 같은 말 — 기능 폴더끼리 import하지 않아 따로 둔다
const CLASS_STATUS = { active: '운영 중', finished: '종강', archived: '보관' } as const
export function classStatusLabel(status: keyof typeof CLASS_STATUS): string {
  return CLASS_STATUS[status]
}

/** 상태 한 줄 — 서버 값 그대로: 꺼짐 / 켜짐 · 스스로 채점 · 반 2개 / 켜짐 · AI 채점 · 학원 전체 반 */
export function wordTestSummary(settings: {
  enabled: boolean
  grading: WordTestGrading
  classIds: number[] | null
}): string {
  if (!settings.enabled) return '꺼짐'
  const scope = settings.classIds === null ? '학원 전체 반' : `반 ${settings.classIds.length}개`
  return `켜짐 · ${gradingLabel(settings.grading)} · ${scope}`
}

const ACADEMY_STATUS = { active: '운영', suspended: '정지' } as const
export function academyStatusLabel(status: keyof typeof ACADEMY_STATUS): string {
  return ACADEMY_STATUS[status]
}

/** 사용권 적용 — false 직영(모든 권 무제한), true 연계(사용권 있는 권만) */
export function licenseModeLabel(licenseEnforced: boolean): string {
  return licenseEnforced ? '연계' : '직영'
}
