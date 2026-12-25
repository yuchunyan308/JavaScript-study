export const CURRENCIES = [
  { code: 'CNY', label: '人民币 CNY', digits: 2 },
  { code: 'TWD', label: '新台币 TWD', digits: 2 },
  { code: 'USD', label: '美元 USD', digits: 2 },
  { code: 'HKD', label: '港币 HKD', digits: 2 },
  { code: 'EUR', label: '欧元 EUR', digits: 2 },
  { code: 'GBP', label: '英镑 GBP', digits: 2 },
  { code: 'JPY', label: '日元 JPY', digits: 0 },
  { code: 'KRW', label: '韩元 KRW', digits: 0 },
  { code: 'KWD', label: '科威特第纳尔 KWD', digits: 3 },
  { code: 'SGD', label: '新加坡元 SGD', digits: 2 },
  { code: 'MYR', label: '马来西亚林吉特 MYR', digits: 2 },
  { code: 'THB', label: '泰铢 THB', digits: 2 },
  { code: 'AUD', label: '澳元 AUD', digits: 2 },
  { code: 'CAD', label: '加拿大元 CAD', digits: 2 },
  { code: 'CHF', label: '瑞士法郎 CHF', digits: 2 },
  { code: 'NZD', label: '新西兰元 NZD', digits: 2 },
  { code: 'INR', label: '印度卢比 INR', digits: 2 },
  { code: 'PHP', label: '菲律宾比索 PHP', digits: 2 },
  { code: 'IDR', label: '印尼盾 IDR', digits: 2 },
  { code: 'VND', label: '越南盾 VND', digits: 0 },
  { code: 'AED', label: '阿联酋迪拉姆 AED', digits: 2 },
  { code: 'BHD', label: '巴林第纳尔 BHD', digits: 3 },
]

const currencyDigits = Object.fromEntries(CURRENCIES.map((item) => [item.code, item.digits]))

export function digitsFor(currency) {
  return currencyDigits[currency] ?? 2
}

export function parseToMinor(value, currency = 'CNY') {
  const digits = digitsFor(currency)
  const raw = String(value ?? '').trim().replace(/,/g, '')
  if (!raw || !/^\d+(\.\d+)?$/.test(raw)) throw new Error('请输入有效的非负金额')
  const [whole, fraction = ''] = raw.split('.')
  if (fraction.length > digits) throw new Error(`${currency} 最多支持 ${digits} 位小数`)
  const factor = 10n ** BigInt(digits)
  const fractionMinor = BigInt((fraction + '0'.repeat(digits)).slice(0, digits) || '0')
  const result = BigInt(whole) * factor + fractionMinor
  if (result <= 0n) throw new Error('金额必须大于 0')
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('金额过大，请拆分记录')
  return result.toString()
}

export function minorToNumber(minor, currency = 'CNY') {
  return Number(minor ?? 0) / 10 ** digitsFor(currency)
}

export function formatMoney(minor, currency = 'CNY', options = {}) {
  const digits = digitsFor(currency)
  const value = BigInt(minor ?? 0)
  const negative = value < 0n
  const absolute = negative ? -value : value
  const factor = 10n ** BigInt(digits)
  const whole = absolute / factor
  const fraction = digits ? String(absolute % factor).padStart(digits, '0') : ''
  try {
    const formatter = new Intl.NumberFormat('zh-CN', {
      style: 'currency', currency, minimumFractionDigits: 0, maximumFractionDigits: 0, ...options,
    })
    const signedWhole = negative ? (whole === 0n ? -0n : -whole) : whole
    let formatted = formatter.format(signedWhole)
    if (negative && whole === 0n) {
      const minus = formatter.formatToParts(-1n).find((part) => part.type === 'minusSign')?.value || '-'
      formatted = minus + formatted
    }
    if (digits) {
      const decimal = new Intl.NumberFormat('zh-CN').formatToParts(1.1).find((part) => part.type === 'decimal')?.value || '.'
      formatted += decimal + fraction
    }
    return formatted
  } catch {
    return `${currency} ${negative ? '-' : ''}${whole}${digits ? `.${fraction}` : ''}`
  }
}

export function formatPlain(minor, currency = 'CNY') {
  const digits = digitsFor(currency)
  const value = BigInt(minor ?? 0)
  const negative = value < 0n
  const absolute = negative ? -value : value
  const factor = 10n ** BigInt(digits)
  const whole = absolute / factor
  const fraction = digits ? String(absolute % factor).padStart(digits, '0') : ''
  return `${negative ? '-' : ''}${whole}${digits ? `.${fraction}` : ''}`
}

export function sumMinor(values) {
  return values.reduce((sum, value) => sum + BigInt(value || 0), 0n).toString()
}

export function parseBalanceToMinor(value, currency = 'CNY') {
  const digits = digitsFor(currency)
  const raw = String(value ?? '').trim().replace(/,/g, '')
  if (!raw || !/^-?\d+(\.\d+)?$/.test(raw)) throw new Error('请输入有效余额')
  const negative = raw.startsWith('-')
  const unsigned = negative ? raw.slice(1) : raw
  const [whole, fraction = ''] = unsigned.split('.')
  if (fraction.length > digits) throw new Error(`${currency} 最多支持 ${digits} 位小数`)
  const factor = 10n ** BigInt(digits)
  const fractionMinor = BigInt((fraction + '0'.repeat(digits)).slice(0, digits) || '0')
  const result = BigInt(whole) * factor + fractionMinor
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('金额过大')
  return (negative ? -result : result).toString()
}
