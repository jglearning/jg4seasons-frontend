import type { WordTestHubState, WordTestSection } from '../../../shared/wordTestHub'

// 단어시험(목록·허브·제출·결과 화면)의 문구와 시간(#171·#173·#185·#219). 화면 파일은 컴포넌트만 내보낸다(fast refresh)

/** 채점 상태 조회 간격(AI 채점 제출) */
export const POLL_MS = 2000
/** 이만큼 지나도 채점 중이면 안내 문구를 바꾼다 */
export const SLOW_MS = 60_000

/** 영역별 촬영 안내 첫 줄(W-3 S2) — 둘째·셋째 줄은 영역 공통 */
const GUIDE_FIRST: Record<WordTestSection, string> = {
  A: '책의 A 뜻 쓰기 쪽을 찍어요',
  B: '책의 B 철자 쓰기 쪽을 찍어요',
  C: '책의 C 짧은 글 쪽을 찍어요',
  D: '책의 D 관련어 쪽을 찍어요',
}

export const COPY = {
  // 제출(W-3)
  submitTitle: (label: string) => `${label} 사진 올리기`,
  guide: (section: WordTestSection) => [
    GUIDE_FIRST[section],
    '책을 눌러 펴고 위에서 찍어요',
    '한 쪽만 나오게 찍어요',
    // 정답만 보기(#252)는 정답을 본 뒤 책에 채점한다 — 촬영 화면은 방식을 몰라 모든 방식에
    '채점하기 전에 찍어요',
  ],
  photoUse: '올린 사진은 AI 채점 기능을 준비하는 데 쓰여요',
  take: '답안지 찍기',
  retake: '다시 찍기',
  send: '올리고 정답 보기',
  sendFailed: '올리지 못했어요. 다시 해 봐요',
  badImage: '사진을 쓸 수 없어요. 다시 찍어 봐요',
  dailyLimit: '오늘은 세 번 다 올렸어요',
  /** 업로드 주소 발급 하루 한도(BE #137) — 제출 한도(dailyLimit)와 code가 같아 올리기 단계로 가른다 */
  uploadLimit: '오늘은 사진을 더 올릴 수 없어요',
  grading: '채점하고 있어요',
  gradingDetail: '보통 10초쯤 걸려요',
  gradingSlow: '조금 더 걸리고 있어요. 나갔다가 다시 와도 돼요',
  held: '선생님이 확인하고 있어요',
  heldDetail: '나중에 다시 와서 결과를 봐요',
  // 계약 밖 status — 옛 앱이 새로 생긴 값을 받은 경우(#252). 방식을 짐작하지 않는다
  unknown: '사진을 냈어요',
  unknownDetail: '앱을 다시 열면 이어서 볼 수 있어요',
  failed: '채점하지 못했어요',
  failedDetail: '잠시 뒤에 다시 해 봐요',
  home: '홈으로',
  // 결과(#173, AI 채점 제출)
  unclearNote: (n: number) => `잘 안 보인 글자 ${n}개는 선생님이 확인해요`,
  allCorrect: '모두 맞았어요',
  mine: '내가 쓴 것',
  answer: '정답',
  blank: '안 썼어요',
  unclearItem: '선생님이 확인해요',
  correctHidden: '눌러서 보기',
  reviewWords: '틀린 단어 다시 보기',
  retry: '다시 풀고 올리기',
  footnote: '시험 삼아 여는 기능이에요. 채점이 틀리면 선생님께 말해요',
  // 정답 보기·틀린 번호 표시(W-4, #220)
  markTitle: (label: string) => `${label} 정답`,
  markGuide: '틀린 번호만 눌러요. 빈칸으로 둔 번호도 틀림이에요',
  markSameMeaning: '뜻이 같으면 맞음이에요',
  markAccepted: (list: readonly string[]) => `다른 정답 ${list.join(' · ')}`,
  photoExpired: '사진 보관 기간이 지났어요',
  markRight: '맞음',
  markWrong: '틀림',
  myPhoto: '내가 올린 사진',
  zoom: '크게 보기',
  zoomHint: '두 손가락으로 벌리면 커져요',
  save: (wrong: number) => (wrong === 0 ? '저장 (모두 맞음)' : `저장 (틀린 번호 ${wrong}개)`),
  saving: '저장하는 중',
  saveFailed: '저장하지 못했어요. 다시 눌러 주세요',
  confirmAllTitle: '모두 맞았어요?',
  confirmAllDetail: '틀린 번호가 없으면 이대로 저장해요',
  confirmAllSave: '저장',
  confirmAllBack: '다시 볼게요',
  leaveTitle: '저장하지 않은 표시는 사라져요',
  leaveDetail: '지금 나가면 틀린 번호 표시를 처음부터 다시 해요',
  leaveStay: '계속 표시하기',
  leaveGo: '나가기',
  // 스스로 채점 결과(W-5, #220)
  resultTitle: (label: string) => `${label} 결과`,
  wrongCount: (n: number) => `틀린 번호 ${n}개`,
  otherSections: '다른 영역 보기',
  fixMarks: '표시 고치기',
  retakePhoto: '사진 다시 찍기',
  retakeTitle: '다시 찍으면 지금 점수가 사라져요',
  retakeDetail: '새 사진을 올리고 틀린 번호를 처음부터 다시 표시해요',
  retakeGo: '다시 찍기',
  retakeCancel: '취소',
  selfNote: '지금은 스스로 채점이에요. AI 채점은 준비 중이에요',
  // 정답만 보기(#252, BE #163) — 표시·점수 없음
  viewGuide: '정답을 보고 책에 채점해요',
  viewEmpty: '정답이 아직 없어요',
  viewEmptyDetail: '나중에 다시 와서 봐요',
  // 회차 허브(W-2, #219)
  hubTitle: '단어 채점',
  hubProgress: (total: number, done: number) => `${total}영역 중 ${done}영역 완료`,
  hubAllDone: '이 회차 채점을 다 했어요',
  hubEmpty: '이 회차에는 채점할 것이 없어요',
  hubTake: '사진 찍기',
  hubMark: '정답 보고 표시하기',
  hubView: '정답 보기',
  hubState: {
    not_started: '아직 안 냈어요',
    awaiting_mark: '사진 냈어요 · 표시 전',
    done: '표시 끝',
    grading: '채점 중',
    retake: '다시 찍어 주세요',
    submitted: '사진 냈어요',
    unavailable: '',
  } satisfies Record<WordTestHubState, string>,
  /** 계약 밖 허브 state(#252) — 버튼 없이 이 줄만 */
  hubUnknown: '앱을 다시 열면 볼 수 있어요',
  // 단어 채점 목록(W-1, 하단 탭 "채점") — 화면 이름은 #293에서 "단어시험"에서 바꿈
  tab: '채점',
  listTitle: '단어 채점',
  listCount: (n: number) => `채점 ${n}회차`,
  today: '오늘',
  takeTest: '채점하기',
  openResult: '결과 보기',
  stampNone: '채점 없음',
  listEmpty: '아직 채점할 회차가 없어요',
  listEmptySub: '선생님이 정답을 준비하면 여기에 생겨요',
} as const
