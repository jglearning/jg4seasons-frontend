import { describe, expect, it } from 'vitest'
import { groupByPassage, matrixGroups, trackName } from './format'

describe('matrixGroups', () => {
  // 회차 번호 목록 → 진도표 행(seq는 1부터). 'x'는 휴강 행
  const rows = (book: string, lessons: Array<number | string>) =>
    lessons.map((n, i) => ({
      seq: i + 1,
      status: n === 'x' ? ('cancelled' as const) : ('scheduled' as const),
      lesson: {
        code: `${book}-${typeof n === 'number' ? String(n).padStart(2, '0') : n}`,
        title: '',
      },
    }))
  const upTo = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const ids = (groups: ReturnType<typeof matrixGroups>) => groups.map((g) => g.id)

  it('묶음 수 = 진도표 마지막 seq를 8로 나눠 올림', () => {
    expect(ids(matrixGroups(rows('L2-B1', upTo(1, 24))))).toEqual([1, 2, 3])
    expect(ids(matrixGroups(rows('L2-B1', ['x', ...upTo(1, 24)])))).toEqual([1, 2, 3, 4]) // 휴강 행 하나
    expect(ids(matrixGroups(rows('L2-B1', upTo(1, 33))))).toEqual([1, 2, 3, 4, 5])
  })

  it('시작 회차가 있는 반은 진도표 행 수만큼만 — 빈 탭 없음(BE #173)', () => {
    expect(matrixGroups(rows('L2-B1', upTo(17, 24)))).toEqual([{ id: 1, sub: '17~24회' }])
    expect(matrixGroups(rows('L2-B1', upTo(7, 24)))).toEqual([
      { id: 1, sub: '7~14회' },
      { id: 2, sub: '15~22회' },
      { id: 3, sub: '23~24회' },
    ])
    expect(matrixGroups(rows('L2-B1', [24]))).toEqual([{ id: 1, sub: '24회' }])
  })

  it('작은 글자는 seq가 아니라 그 묶음의 실제 회차 — 휴강 행은 세지 않음', () => {
    expect(matrixGroups(rows('L2-B1', [1, 2, 'x', ...upTo(3, 8)]))).toEqual([
      { id: 1, sub: '1~7회' },
      { id: 2, sub: '8회' },
    ])
  })

  it('보충 회차가 끝에 걸리면 이름 그대로', () => {
    expect(matrixGroups(rows('K-B1', [5, 6, 'S1']))).toEqual([{ id: 1, sub: '5회~보충 1' }])
  })

  it('진도표를 못 받았으면 묶음 3개에 seq 범위', () => {
    expect(matrixGroups(undefined)).toEqual([
      { id: 1, sub: '1~8회' },
      { id: 2, sub: '9~16회' },
      { id: 3, sub: '17~24회' },
    ])
    expect(matrixGroups([])).toEqual([])
  })
})

describe('groupByPassage', () => {
  it('서버 순서(지문 → 목소리) 그대로 지문별로 모은다', () => {
    const tracks = [
      { passageNo: 1, v: 'a' },
      { passageNo: 1, v: 'b' },
      { passageNo: 2, v: 'a' },
    ]
    expect(groupByPassage(tracks)).toEqual([
      { passageNo: 1, tracks: [tracks[0], tracks[1]] },
      { passageNo: 2, tracks: [tracks[2]] },
    ])
    expect(groupByPassage([])).toEqual([])
  })
})

describe('trackName', () => {
  it('목소리 이름, 모르는 값은 그대로', () => {
    expect(trackName(3, 'uk_m')).toBe('지문 3 · 영국 남')
    expect(trackName(1, 'xx')).toBe('지문 1 · xx')
  })
})
