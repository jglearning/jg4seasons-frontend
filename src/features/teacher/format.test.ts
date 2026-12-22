import { describe, expect, it } from 'vitest'
import { groupByPassage, matrixGroups, trackName } from './format'

describe('matrixGroups', () => {
  // 회차 번호 목록 → 진도표 행(seq는 1부터). 'x'는 휴강 행.
  // 묶음 이름은 서버 값 흉내 — 회차 번호로 정해지고 seq와 무관(BE #179). 글자 회차는 label로 직접
  const rows = (book: string, lessons: Array<number | string>, label?: string) =>
    lessons.map((n, i) => ({
      seq: i + 1,
      status: n === 'x' ? ('cancelled' as const) : ('scheduled' as const),
      lesson: {
        code: `${book}-${typeof n === 'number' ? String(n).padStart(2, '0') : n}`,
        groupLabel: label ?? (typeof n === 'number' ? `겨울 ${Math.ceil(n / 8)}` : '휴강 행'),
      },
    }))
  const upTo = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i)
  const ids = (groups: ReturnType<typeof matrixGroups>) => groups.map((g) => g.id)
  const labels = (groups: ReturnType<typeof matrixGroups>) => groups.map((g) => g.label)
  const subs = (groups: ReturnType<typeof matrixGroups>) => groups.map((g) => g.sub)

  it('묶음 수 = 진도표 마지막 seq를 8로 나눠 올림', () => {
    expect(ids(matrixGroups(rows('L2-B1', upTo(1, 24))))).toEqual([1, 2, 3])
    expect(ids(matrixGroups(rows('L2-B1', ['x', ...upTo(1, 24)])))).toEqual([1, 2, 3, 4]) // 휴강 행 하나
    expect(ids(matrixGroups(rows('L2-B1', upTo(1, 33))))).toEqual([1, 2, 3, 4, 5])
  })

  it('시작 회차가 있는 반은 진도표 행 수만큼만 — 빈 탭 없음(BE #173)', () => {
    expect(subs(matrixGroups(rows('L2-B1', upTo(17, 24))))).toEqual(['17~24회'])
    expect(subs(matrixGroups(rows('L2-B1', upTo(7, 24))))).toEqual(['7~14회', '15~22회', '23~24회'])
    expect(subs(matrixGroups(rows('L2-B1', [24])))).toEqual(['24회'])
  })

  it('작은 글자는 seq가 아니라 그 묶음의 실제 회차 — 휴강 행은 세지 않음', () => {
    expect(subs(matrixGroups(rows('L2-B1', [1, 2, 'x', ...upTo(3, 8)])))).toEqual(['1~7회', '8회'])
  })

  it('보충 회차가 끝에 걸리면 이름 그대로', () => {
    expect(subs(matrixGroups(rows('K-B1', [5, 6, 'S1'], '새봄 1')))).toEqual(['5회~보충 1'])
  })

  describe('탭 이름 = 그 묶음 회차의 서버 묶음 이름(BE #179)', () => {
    it('시작 회차 1 — 겨울 1·2·3', () => {
      expect(labels(matrixGroups(rows('L2-B1', upTo(1, 24))))).toEqual([
        '겨울 1',
        '겨울 2',
        '겨울 3',
      ])
    })

    it('시작 회차 17 — 탭 하나, 순서 번호(1)가 아니라 겨울 3', () => {
      expect(labels(matrixGroups(rows('L2-B1', upTo(17, 24))))).toEqual(['겨울 3'])
    })

    it('한 묶음에 교재 묶음 둘이 걸치면 나란히 — 시작 회차 7', () => {
      expect(labels(matrixGroups(rows('L2-B1', upTo(7, 24))))).toEqual([
        '겨울 1 · 겨울 2',
        '겨울 2 · 겨울 3',
        '겨울 3',
      ])
    })

    it('휴강 후 밀기 — 밀린 회차는 제 묶음 이름 그대로, 휴강 행의 이름은 쓰지 않음', () => {
      expect(labels(matrixGroups(rows('L2-B1', [1, 2, 'x', ...upTo(3, 24)])))).toEqual([
        '겨울 1',
        '겨울 1 · 겨울 2',
        '겨울 2 · 겨울 3',
        '겨울 3',
      ])
    })

    it('28회차 권 — 서버가 준 새봄 1~4 그대로(화면에서 조립하지 않음)', () => {
      const black = [1, 2, 3, 4].flatMap((m) =>
        rows('K-B1', upTo((m - 1) * 7 + 1, m * 7), `새봄 ${m}`),
      )
      // 묶음마다 7행씩 넣어 seq 8개 묶음과 일부러 어긋나게
      expect(labels(matrixGroups(black.map((r, i) => ({ ...r, seq: i + 1 }))))).toEqual([
        '새봄 1 · 새봄 2',
        '새봄 2 · 새봄 3',
        '새봄 3 · 새봄 4',
        '새봄 4',
      ])
    })

    it('휴강 행만 든 묶음은 서버 이름이 없어 "묶음 n"', () => {
      expect(labels(matrixGroups(rows('L2-B1', [...upTo(1, 8), 'x'])))).toEqual([
        '겨울 1',
        '묶음 2',
      ])
    })
  })

  it('진도표를 못 받았으면 묶음 3개에 seq 범위 — 서버 이름을 모르니 "묶음 n"', () => {
    expect(matrixGroups(undefined)).toEqual([
      { id: 1, label: '묶음 1', sub: '1~8회' },
      { id: 2, label: '묶음 2', sub: '9~16회' },
      { id: 3, label: '묶음 3', sub: '17~24회' },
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
