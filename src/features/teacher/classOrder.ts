// T-02 반 순서 옮기기(#283)의 계산. 화면·요청과 떨어진 순수 함수만 둔다

/** 카드 자리(화면 좌표). DOMRect와 같은 칸만 쓴다 */
export type Box = { left: number; top: number; right: number; bottom: number }

/**
 * 놓을 자리 = 끼워 넣을 번호(0 ~ 카드 수). 카드는 여러 줄 격자라 가로·세로를 함께 본다.
 * 포인터가 어떤 카드보다 "앞"이면(그 카드의 줄보다 위, 또는 같은 줄에서 카드 가운데보다 왼쪽) 그 카드 자리에 끼운다.
 * 줄 사이 틈은 아래 줄의 맨 앞으로 — 윗줄의 맨 뒤와 같은 번호.
 * 한 줄에 카드가 하나뿐이면(폰처럼 세로로 쌓인 배치) 좌우가 아니라 카드 가운데의 위·아래로 가른다
 */
export function dropIndex(boxes: readonly Box[], x: number, y: number): number {
  const stacked = isStacked(boxes)
  const found = boxes.findIndex(
    (box) =>
      y < box.top ||
      (y <= box.bottom &&
        (stacked ? y < (box.top + box.bottom) / 2 : x < (box.left + box.right) / 2)),
  )
  return found === -1 ? boxes.length : found
}

/** 카드가 한 줄에 하나씩 세로로 쌓였는지(둘째 카드가 첫 카드 아래에서 시작) */
export function isStacked(boxes: readonly Box[]): boolean {
  return boxes.length > 1 && boxes[1].top >= boxes[0].bottom
}

/**
 * 끄는 중 자동 스크롤 속도(한 프레임에 px, 위는 음수). 화면 위·아래 가장자리 edge 안으로 들어오면
 * 가장자리에 가까울수록 빠르게(최대 max), 화면 밖으로 나가면 최대
 */
export function edgeScroll(y: number, height: number, edge = 72, max = 16): number {
  const depth = y < edge ? edge - y : y > height - edge ? y - (height - edge) : 0
  if (depth === 0) return 0
  const speed = Math.ceil(max * Math.min(1, depth / edge))
  return y < edge ? -speed : speed
}

/** from 자리의 항목을 끼워 넣을 번호(insertAt, 옮기기 전 기준)로 옮긴 새 배열. 자리가 그대로면 같은 배열 */
export function moveTo<T>(items: readonly T[], from: number, insertAt: number): readonly T[] {
  const to = insertAt > from ? insertAt - 1 : insertAt
  if (from < 0 || from >= items.length || to === from || to < 0 || to >= items.length) return items
  const next = [...items]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  return next
}

/** id 순서대로 다시 늘어놓는다. 순서에 없는 항목은 뒤에 원래 순서대로(서버의 빠진 반 규칙과 같음) */
export function inOrder<T extends { id: number }>(items: readonly T[], order: readonly number[]) {
  const rank = new Map(order.map((id, i) => [id, i]))
  const at = (item: T) => rank.get(item.id) ?? Number.MAX_SAFE_INTEGER
  // sort는 안정 정렬 — 같은 값(순서에 없는 항목)은 원래 순서 유지
  return [...items].sort((a, b) => at(a) - at(b))
}
