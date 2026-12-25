export function localDateString(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function monthStart(value) {
  return `${value.slice(0, 7)}-01`
}

export function monthEnd(value) {
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  return localDateString(new Date(year, month, 0))
}

export function periodRange(mode, value) {
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  if (mode === 'year') return { start: `${year}-01-01`, end: `${year}-12-31`, label: `${year} 年` }
  if (mode === 'quarter') {
    const quarter = Math.floor((month - 1) / 3)
    const firstMonth = quarter * 3 + 1
    const lastMonth = firstMonth + 2
    return {
      start: `${year}-${String(firstMonth).padStart(2, '0')}-01`,
      end: localDateString(new Date(year, lastMonth, 0)),
      label: `${year} 年第 ${quarter + 1} 季度`,
    }
  }
  return { start: `${year}-${String(month).padStart(2, '0')}-01`, end: monthEnd(value), label: `${year} 年 ${month} 月` }
}

export function shiftMonth(value, amount) {
  const [year, month] = value.slice(0, 7).split('-').map(Number)
  const date = new Date(year, month - 1 + amount, 1)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}
