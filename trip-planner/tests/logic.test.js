import { describe, it, expect } from 'vitest'
import { dayList, budgetSummary, planMove, categoryTotals, conflictIds, applyChange, parseRates, formatRates, trashDaysLeft } from '../src/lib/logic'
const trip = { start_date: '2027-02-27', end_date: '2027-03-01' }
const acts = [{ id: 'a', day: 0, position: 0 }, { id: 'b', day: 0, position: 1 }, { id: 'c', day: 1, position: 0 }]
describe('业务逻辑', () => {
  it('跨月生成日期', () => expect(dayList(trip).map(d => d.date)).toEqual(['2027-02-27', '2027-02-28', '2027-03-01']))
  it('缩短日期不隐藏活动', () => expect(dayList(trip, [{ day: 4, position: 0 }])[4].outside).toBe(true))
  it('预算无浮点误差', () => expect(budgetSummary(0.3, [{ cost: 0.1 }, { cost: '0.2' }])).toEqual({ spent: 0.3, left: 0, over: false, missing: [] }))
  it('超支', () => expect(budgetSummary(1, [{ cost: 2 }]).over).toBe(true))
  it('同日排序', () => expect(planMove(acts, 'b', 0, 0)).toEqual([{ day: 0, ids: ['b', 'a'] }]))
  it('跨日移动', () => expect(planMove(acts, 'a', 1, 1)).toEqual([{ day: 1, ids: ['c', 'a'] }, { day: 0, ids: ['b'] }]))
})

describe('分类、冲突与实时合并', () => {
  it('分类预算', () => expect(categoryTotals([{ type: 'food', cost: 1.1 }, { type: 'food', cost: 2.2 }]).food).toBe(3.3))
  it('时间重叠双方都标记', () => {
    const r = conflictIds([{ id: 'x', start_time: '09:00:00', end_time: '10:30:00' }, { id: 'y', start_time: '10:00:00' }, { id: 'z', start_time: '12:00:00' }])
    expect([...r].sort()).toEqual(['x', 'y'])
  })
  it('首尾相接不算冲突', () => expect(conflictIds([{ id: 'x', start_time: '09:00', end_time: '10:00' }, { id: 'y', start_time: '10:00' }]).size).toBe(0))
  it('实时事件幂等', () => {
    const a = [{ id: '1', title: 'a' }]
    const ins = applyChange(a, { eventType: 'INSERT', new: { id: '2' } })
    expect(applyChange(ins, { eventType: 'INSERT', new: { id: '2' } })).toHaveLength(2)
    expect(applyChange(ins, { eventType: 'UPDATE', new: { id: '1', title: 'b' } })[0].title).toBe('b')
    expect(applyChange(ins, { eventType: 'DELETE', old: { id: '1' } })).toEqual([{ id: '2' }])
  })
})

describe('多币种与回收站', () => {
  const t = { currency: 'CNY', rates: { USD: 7.2, JPY: 0.05 } }
  it('外币按汇率折算', () => expect(budgetSummary(100, [{ cost: 10, currency: 'USD' }, { cost: 1000, currency: 'JPY' }, { cost: 3, currency: 'CNY' }], t)).toMatchObject({ spent: 125, left: -25, over: true, missing: [] }))
  it('缺汇率不计入且被报告', () => expect(budgetSummary(0, [{ cost: 5, currency: 'EUR' }], t)).toMatchObject({ spent: 0, missing: ['EUR'] }))
  it('分类预算也折算', () => expect(categoryTotals([{ type: 'food', cost: 10, currency: 'USD' }], t).food).toBe(72))
  it('解析汇率并忽略非法项', () => expect(parseRates('usd=7.2, JPY=0.05, abc=1, EUR=0, X')).toEqual({ USD: 7.2, JPY: 0.05 }))
  it('汇率可往返', () => expect(parseRates(formatRates({ USD: 7.2 }))).toEqual({ USD: 7.2 }))
  it('回收站剩余天数', () => {
    const now = Date.parse('2027-01-31T00:00:00Z')
    expect(trashDaysLeft('2027-01-01T00:00:00Z', now)).toBe(1)
    expect(trashDaysLeft('2026-01-01T00:00:00Z', now)).toBe(0)
  })
})
