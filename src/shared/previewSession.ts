// 교사가 미리보기 학생으로 들어와 있다는 표시(TCH-10, 백엔드 ADR 0048) — localStorage 예외(12/6 동섭 승인).
// 미리보기 세션은 개인 코드가 없어, refresh가 실패하면(2시간 동안 쓰지 않음) 개인 코드 입력 화면이 아니라
// 교사 로그인으로 보내야 한다. 그때는 /me를 받을 수 없으므로 표시 하나만 기기에 둔다(id·이름·학습 기록 없음).
// 들어가기·새 학생으로 보기가 성공하면 켜고, /me의 preview 값으로 맞춘다(RequireSession — 다음 로그인에서 꺼진다).
// 띠에서 로그아웃할 때는 끄지 않는다: 그 사이 도착한 401의 세션 만료 처리도 교사 로그인으로 가야 한다
const STORAGE_KEY = 'jg4s.previewSession'

// 저장소를 쓸 수 없으면(사생활 보호 모드 등) "표시 없음" — 세션이 끝나면 학생 입장 화면으로 간다
export function isPreviewSession(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function setPreviewSession(on: boolean): void {
  try {
    if (on) localStorage.setItem(STORAGE_KEY, '1')
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // 저장하지 못하면 위 "표시 없음"과 같다
  }
}
