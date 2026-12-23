import { describe, expect, it } from 'vitest'
import { bookNumberOf, bookOrder } from './bookNumber'

describe('bookOrder — 지문을 그릴 순서와 보이는 숫자(#291)', () => {
  const passage = (no: number, title: string | null) => ({ no, title })
  const nos = (list: Array<{ no: number }>) => list.map((p) => p.no)

  it('전부 `교재 n번`이고 겹치지 않으면 교재 번호 오름차순, 숫자는 교재 번호', () => {
    const input = [passage(1, '교재 3번'), passage(2, '교재 1번'), passage(3, '교재 12번')]
    const { passages, numberOf } = bookOrder(input)

    expect(nos(passages)).toEqual([2, 1, 3])
    expect([1, 2, 3].map(numberOf)).toEqual([3, 1, 12])
    // 받은 배열은 그대로 둔다(쿼리 캐시의 값)
    expect(nos(input)).toEqual([1, 2, 3])
  })

  it('숫자로 정렬한다 — 교재 10번은 2번 뒤', () => {
    const { passages } = bookOrder([passage(1, '교재 10번'), passage(2, '교재 2번')])
    expect(nos(passages)).toEqual([2, 1])
  })

  it('일부만 해석되면 받은 순서·`no` 그대로', () => {
    const input = [passage(1, '교재 3번'), passage(2, 'Tea on Rainy Days'), passage(3, '교재 1번')]
    const { passages, numberOf } = bookOrder(input)

    expect(passages).toBe(input)
    expect([1, 2, 3].map(numberOf)).toEqual([1, 2, 3])
  })

  it('번호가 겹치면 받은 순서·`no` 그대로', () => {
    const input = [passage(1, '교재 2번'), passage(2, '교재 2번'), passage(3, '교재 1번')]
    const { passages, numberOf } = bookOrder(input)

    expect(passages).toBe(input)
    expect(numberOf(3)).toBe(3)
  })

  it('일반 제목뿐이거나 제목이 없거나 지문이 없어도 그대로', () => {
    const plain = [passage(1, 'A'), passage(2, 'B')]
    expect(bookOrder(plain).passages).toBe(plain)
    expect(bookOrder([passage(1, null)]).numberOf(1)).toBe(1)
    expect(bookOrder([]).passages).toEqual([])
  })

  it('목록에 없는 no는 그 숫자 그대로', () => {
    expect(bookOrder([passage(1, '교재 3번')]).numberOf(7)).toBe(7)
  })
})

describe('bookNumberOf — 제목 `교재 n번`의 n(#289)', () => {
  it.each([
    ['교재 3번', 3],
    ['교재 12번', 12],
    ['교재 1번', 1],
    ['교재 99번', 99],
  ])('%s → %i', (title, expected) => {
    expect(bookNumberOf(title)).toBe(expected)
  })

  it.each([
    'Talking While Driving',
    '',
    '교재 0번',
    '교재 03번',
    '교재 100번',
    '교재3번',
    '교재 3번 ',
    '교재 3번 (보충)',
    'Day 2 교재 3번',
    '교재 삼번',
  ])('형식이 아니면 없음: "%s"', (title) => {
    expect(bookNumberOf(title)).toBeNull()
  })

  it('값이 없어도 없음', () => {
    expect(bookNumberOf(null)).toBeNull()
    expect(bookNumberOf(undefined)).toBeNull()
  })
})
