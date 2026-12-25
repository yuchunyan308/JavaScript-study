export const TYPES = { sight: '景点', food: '餐厅', hotel: '酒店', transport: '交通' }
const DAY = 86400000
export function dayList(trip, acts = []) {
  const start = Date.parse(trip.start_date)
  const span = Math.round((Date.parse(trip.end_date) - start) / DAY) + 1
  // 日期缩短后，超出范围的活动仍要显示
  const n = Math.max(span, ...acts.map(a => a.day + 1))
  return Array.from({ length: n }, (_, i) => ({
    index: i, date: new Date(start + i * DAY).toISOString().slice(0, 10), outside: i >= span,
    items: acts.filter(a => a.day === i).sort((a, b) => a.position - b.position)
  }))
}
export const CURRENCIES = ['CNY', 'USD', 'EUR', 'JPY', 'GBP', 'HKD', 'TWD', 'KRW', 'THB']
// 折合成行程基准币种（分）；缺汇率返回 null，调用方负责提示，绝不静默按 1:1 处理
export function baseCents(a, trip) {
  const cents = Number(a.cost || 0) * 100, cur = a.currency
  if (!trip?.currency || !cur || cur === trip.currency) return Math.round(cents)
  const r = Number(trip.rates?.[cur])
  return r > 0 ? Math.round(cents * r) : null
}
export function budgetSummary(total, acts, trip) {
  let sum = 0
  const missing = new Set()
  for (const a of acts) { const c = baseCents(a, trip); c == null ? missing.add(a.currency) : sum += c }
  const left = (Math.round(Number(total || 0) * 100) - sum) / 100
  return { spent: sum / 100, left, over: left < 0, missing: [...missing] }
}
export const parseRates = text => Object.fromEntries(String(text || '').split(/[,，;；\s]+/)
  .map(s => s.split('=')).map(([k, v]) => [String(k).toUpperCase(), Number(v)]).filter(([k, v]) => /^[A-Z]{3}$/.test(k) && v > 0))
export const formatRates = r => Object.entries(r || {}).map(([k, v]) => `${k}=${v}`).join(', ')
export const trashDaysLeft = (at, now = Date.now(), keep = 30) => Math.max(0, keep - Math.floor((now - Date.parse(at)) / DAY))
// 返回需要持久化的每一天的新顺序
export function planMove(acts, id, toDay, toIndex) {
  const moved = acts.find(a => a.id === id)
  const ids = day => acts.filter(a => a.day === day && a.id !== id)
    .sort((a, b) => a.position - b.position).map(a => a.id)
  const target = ids(toDay)
  target.splice(toIndex, 0, id)
  const result = [{ day: toDay, ids: target }]
  if (moved.day !== toDay) result.push({ day: moved.day, ids: ids(moved.day) })
  return result
}
export function categoryTotals(acts, trip) {
  const t = Object.fromEntries(Object.keys(TYPES).map(k => [k, 0]))
  for (const a of acts) t[a.type] += baseCents(a, trip) ?? 0
  return Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v / 100]))
}
export const dayTotal = (items, trip) => budgetSummary(0, items, trip).spent
// 同一天内，前一项结束时间晚于后一项开始时间，则两者都标记
export function conflictIds(items) {
  const timed = items.filter(a => a.start_time).sort((a, b) => a.start_time.localeCompare(b.start_time))
  const bad = new Set()
  timed.forEach((a, i) => {
    const b = timed[i + 1]
    if (b && a.end_time && a.end_time > b.start_time) { bad.add(a.id); bad.add(b.id) }
  })
  return bad
}
// 把实时事件应用到本地列表，幂等：自己的写入回声不会产生重复
export function applyChange(acts, { eventType, new: n, old: o }) {
  if (eventType === 'DELETE') return acts.filter(a => a.id !== o.id)
  return acts.some(a => a.id === n.id) ? acts.map(a => a.id === n.id ? { ...a, ...n } : a) : [...acts, n]
}
