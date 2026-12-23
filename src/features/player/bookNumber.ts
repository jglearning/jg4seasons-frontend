// 지문 번호(`no`)는 앱의 순서이자 청취 기록의 열쇠, 교재 번호는 책에 인쇄된 문항 번호 — 네이비는 둘이 다르다(#289).
// API에 교재 번호 칸이 없어, 백엔드 콘텐츠 스크립트가 만드는 제목 `교재 n번`(n은 1~99)에서 꺼낸다.
// 형식이 어긋나면 null — 부르는 쪽이 지문 번호로 돌아간다

const BOOK_TITLE = /^교재 ([1-9][0-9]?)번$/

/** 제목이 `교재 n번`이면 n, 아니면 null */
export function bookNumberOf(title: string | null | undefined): number | null {
  const match = BOOK_TITLE.exec(title ?? '')
  return match === null ? null : Number(match[1])
}
