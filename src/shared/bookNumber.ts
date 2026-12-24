// 지문 번호(`no`)는 앱의 순서이자 청취 기록의 열쇠, 교재 번호는 책에 인쇄된 문항 번호 — 네이비는 둘이 다르다(#289).
// API에 교재 번호 칸이 없어, 백엔드 콘텐츠 스크립트가 만드는 제목 `교재 n번`(n은 1~99)에서 꺼낸다.
// 형식이 어긋나면 null — 부르는 쪽이 지문 번호로 돌아간다.
// 학생 S-05와 교사 T-04·T-05가 같은 규칙을 쓴다(#295)

const BOOK_TITLE = /^교재 ([1-9][0-9]?)번$/

export type BookOrder<T> = {
  /** 화면에 그릴 순서 — 책 순서 회차면 교재 번호 오름차순, 아니면 받은 그대로 */
  passages: T[]
  /** 지문 `no`의 화면 숫자 — 책 순서 회차면 교재 번호, 아니면 `no` 그대로 */
  numberOf: (no: number) => number
}

/**
 * 지문을 화면에 그릴 순서와 숫자(#291). 모든 제목이 `교재 n번`이고 번호가 겹치지 않을 때만 "책 순서 회차" —
 * 일부만 맞거나 겹치면 반쯤 정렬된 화면이 되므로 받은 순서·`no` 그대로.
 * 바꾸는 것은 순서와 보이는 숫자뿐: 지문을 가리키는 열쇠(선택·트랙·flush)는 계속 `no`
 */
export function bookOrder<T extends { no: number; title?: string | null }>(
  passages: T[],
): BookOrder<T> {
  const numbers = passages.map((p) => bookNumberOf(p.title))
  const asReceived: BookOrder<T> = { passages, numberOf: (no) => no }
  if (passages.length === 0 || numbers.includes(null)) return asReceived
  if (new Set(numbers).size !== numbers.length) return asReceived

  const byNo = new Map(passages.map((p, i) => [p.no, numbers[i] as number]))
  return {
    passages: [...passages].sort((a, b) => (byNo.get(a.no) ?? 0) - (byNo.get(b.no) ?? 0)),
    numberOf: (no) => byNo.get(no) ?? no,
  }
}

/** 제목이 `교재 n번`이면 n, 아니면 null */
export function bookNumberOf(title: string | null | undefined): number | null {
  const match = BOOK_TITLE.exec(title ?? '')
  return match === null ? null : Number(match[1])
}
