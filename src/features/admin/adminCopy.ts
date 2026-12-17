import type { Copy } from '../../shared/errorMessage'

// 관리자 화면 오류 문구(명사형) — 서버 title 대신 보일 code별 문구
export const ADMIN_COPY: Copy = {
  codes: {
    LOGIN_ID_TAKEN: '이미 쓰는 아이디입니다',
    PERSONAL_CODE_TAKEN: '이미 쓰는 개인 코드입니다',
    SELF_CHANGE_NOT_ALLOWED: '자기 계정은 비활성화할 수 없습니다',
    FORBIDDEN: '관리자만 할 수 있습니다',
  },
}

// 학생 찾기의 되살리기·반 넣기(ADM-05). 끝난 반 문구는 학생 추가와 뜻이 달라 이 화면에서만
export const RESTORE_COPY: Copy = {
  codes: {
    ...ADMIN_COPY.codes,
    STUDENT_INACTIVE: '퇴원한 학생은 먼저 되살려야 합니다',
    CLASS_NOT_ACTIVE: '진행 중인 반이 아닙니다. 반을 다시 고르세요',
    ALREADY_IN_CLASS: '이미 그 반에 있습니다',
  },
}

// 되살리기·반 넣기 버튼과 확인 칸 제목(학생 찾기·퇴원생 목록)
export const ACTION_TITLE = { restore: '되살리기', place: '반 넣기' } as const
