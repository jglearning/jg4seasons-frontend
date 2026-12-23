import { describe, expect, it } from 'vitest'
import { bookNumberOf } from './bookNumber'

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
