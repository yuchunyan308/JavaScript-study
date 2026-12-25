import test from 'node:test'
import assert from 'node:assert/strict'
import { formatMoney, formatPlain, parseBalanceToMinor, parseToMinor, sumMinor } from '../src/lib/money.js'
import { periodRange } from '../src/lib/dates.js'

test('money conversion respects currency minor units', () => {
  assert.equal(parseToMinor('123.45', 'CNY'), '12345')
  assert.equal(parseToMinor('120', 'JPY'), '120')
  assert.equal(parseToMinor('1.234', 'KWD'), '1234')
})

test('money conversion rejects invalid precision and negative transaction amounts', () => {
  assert.throws(() => parseToMinor('1.001', 'CNY'))
  assert.throws(() => parseToMinor('-2.00', 'CNY'))
})

test('signed account opening balance and aggregate remain exact', () => {
  assert.equal(parseBalanceToMinor('-123.45', 'CNY'), '-12345')
  assert.equal(sumMinor(['9007199254740991', '9007199254740991']), '18014398509481982')
  assert.equal(formatPlain('12345', 'CNY'), '123.45')
  assert.equal(formatMoney('-50', 'CNY'), '-¥0.50')
})

test('reporting ranges use calendar boundaries', () => {
  assert.deepEqual(periodRange('month', '2026-02-01'), {
    start: '2026-02-01', end: '2026-02-28', label: '2026 年 2 月',
  })
  assert.deepEqual(periodRange('quarter', '2026-05-01'), {
    start: '2026-04-01', end: '2026-06-30', label: '2026 年第 2 季度',
  })
  assert.deepEqual(periodRange('year', '2026-08-01'), {
    start: '2026-01-01', end: '2026-12-31', label: '2026 年',
  })
})
