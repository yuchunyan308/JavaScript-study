<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import * as echarts from 'echarts'
import Papa from 'papaparse'
import * as XLSX from 'xlsx'
import AuthView from './components/AuthView.vue'
import { hasSupabaseConfig, supabase } from './lib/supabase'
import { CURRENCIES, digitsFor, formatMoney, formatPlain, minorToNumber, parseBalanceToMinor, parseToMinor, sumMinor } from './lib/money'
import { localDateString, periodRange, shiftMonth } from './lib/dates'
import { fetchFinanceData, restoreBackup } from './services/finance'

const session = ref(null)
const user = computed(() => session.value?.user ?? null)
const loading = ref(true)
const busy = ref(false)
const errorMessage = ref('')
const toastMessage = ref('')
const activeTab = ref('overview')
const selectedMonth = ref(localDateString().slice(0, 7))
const selectedCurrency = ref('')
const periodMode = ref('month')
const searchText = ref('')
const filterKind = ref('all')
const filterAccount = ref('all')
const showTransactionForm = ref(false)
const showAccountForm = ref(false)
const showBudgetForm = ref(false)
const showCategoryForm = ref(false)
const editingTransactionId = ref(null)
const importPreview = ref([])
const importFileName = ref('')
const importError = ref('')
const importBusy = ref(false)
const transactionFileInput = ref(null)
const restoreInput = ref(null)
const trendChartEl = ref(null)
const expenseChartEl = ref(null)
let trendChart = null
let expenseChart = null
let toastTimer = null

const data = reactive({ accounts: [], categories: [], transactions: [], budgets: [] })
const transactionForm = reactive({
  kind: 'expense', account_id: '', category_id: '', amount: '', occurred_on: localDateString(), counterparty: '', note: '',
})
const accountForm = reactive({ name: '', account_type: 'bank', currency: 'CNY', opening_balance: '0', color: '#64748b' })
const budgetForm = reactive({ category_id: '', amount: '', currency: 'CNY', period_month: selectedMonth.value })
const categoryForm = reactive({ name: '', kind: 'expense', color: '#64748b' })

const currencies = CURRENCIES
const activeAccounts = computed(() => data.accounts.filter((account) => !account.archived))
const availableCurrencies = computed(() => [...new Set(activeAccounts.value.map((account) => account.currency))].sort())
const currency = computed(() => selectedCurrency.value || availableCurrencies.value[0] || 'CNY')
const currentPeriod = computed(() => periodRange(periodMode.value, `${selectedMonth.value}-01`))
const currentMonthTransactions = computed(() => data.transactions.filter((item) => item.currency === currency.value && item.occurred_on.startsWith(selectedMonth.value)))
const monthIncome = computed(() => sumMinor(currentMonthTransactions.value.filter((item) => item.kind === 'income').map((item) => item.amount_minor)))
const monthExpense = computed(() => sumMinor(currentMonthTransactions.value.filter((item) => item.kind === 'expense').map((item) => item.amount_minor)))
const monthNet = computed(() => (BigInt(monthIncome.value) - BigInt(monthExpense.value)).toString())
const currencyTransactions = computed(() => data.transactions.filter((item) => item.currency === currency.value))
const filteredTransactions = computed(() => {
  const query = searchText.value.trim().toLowerCase()
  return currencyTransactions.value.filter((item) => {
    if (filterKind.value !== 'all' && item.kind !== filterKind.value) return false
    if (filterAccount.value !== 'all' && item.account_id !== filterAccount.value) return false
    if (query && ![item.note, item.counterparty, categoryName(item.category_id), accountName(item.account_id)].join(' ').toLowerCase().includes(query)) return false
    return true
  }).slice(0, 500)
})
const periodTransactions = computed(() => currencyTransactions.value.filter((item) => item.occurred_on >= currentPeriod.value.start && item.occurred_on <= currentPeriod.value.end))
const periodIncome = computed(() => sumMinor(periodTransactions.value.filter((item) => item.kind === 'income').map((item) => item.amount_minor)))
const periodExpense = computed(() => sumMinor(periodTransactions.value.filter((item) => item.kind === 'expense').map((item) => item.amount_minor)))
const periodNet = computed(() => (BigInt(periodIncome.value) - BigInt(periodExpense.value)).toString())
const accountBalances = computed(() => data.accounts.map((account) => {
  const rows = data.transactions.filter((item) => item.account_id === account.id)
  const income = BigInt(sumMinor(rows.filter((item) => item.kind === 'income').map((item) => item.amount_minor)))
  const expense = BigInt(sumMinor(rows.filter((item) => item.kind === 'expense').map((item) => item.amount_minor)))
  return { ...account, balance_minor: (BigInt(account.opening_balance_minor || 0) + income - expense).toString() }
}))
const monthBudgets = computed(() => data.budgets.filter((item) => item.currency === currency.value && item.period_month === `${selectedMonth.value}-01`).map((budget) => {
  const spent = BigInt(sumMinor(currentMonthTransactions.value.filter((tx) => tx.kind === 'expense' && (budget.category_id ? tx.category_id === budget.category_id : true)).map((tx) => tx.amount_minor)))
  const limit = BigInt(budget.amount_minor)
  const percent = limit > 0n ? Number(spent * 10000n / limit) / 100 : 0
  return { ...budget, spent_minor: spent.toString(), percent, over: spent > limit, remaining_minor: (limit - spent).toString() }
}))
const budgetAlerts = computed(() => monthBudgets.value.filter((budget) => budget.over))
const budgetHeadlineTotal = computed(() => { const overall = monthBudgets.value.find((item) => !item.category_id); return overall ? overall.amount_minor : sumMinor(monthBudgets.value.filter((item) => item.category_id).map((item) => item.amount_minor)) })
const budgetHeadlineSpent = computed(() => { const overall = monthBudgets.value.find((item) => !item.category_id); return overall ? overall.spent_minor : sumMinor(monthBudgets.value.filter((item) => item.category_id).map((item) => item.spent_minor)) })
const categoryOptions = computed(() => data.categories.filter((category) => category.kind === transactionForm.kind))
const expenseCategories = computed(() => data.categories.filter((category) => category.kind === 'expense'))
const recentTransactions = computed(() => [...currentMonthTransactions.value].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on) || b.created_at.localeCompare(a.created_at)).slice(0, 6))

function categoryName(id) { return data.categories.find((item) => item.id === id)?.name ?? '未分类' }
function categoryColor(id) { return data.categories.find((item) => item.id === id)?.color ?? '#94a3b8' }
function accountName(id) { return data.accounts.find((item) => item.id === id)?.name ?? '已删除账户' }
function iconForAccount(type) { return ({ cash: '◉', bank: '▤', credit: '▱', wallet: '▣', investment: '⌁', other: '◌' })[type] || '◌' }
function notify(message) {
  toastMessage.value = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastMessage.value = ''), 3200)
}
function fail(error) { errorMessage.value = error?.message || String(error); console.error(error) }
function clearError() { errorMessage.value = '' }

async function loadData() {
  if (!user.value) return
  loading.value = true
  clearError()
  try {
    const loaded = await fetchFinanceData(user.value.id)
    Object.assign(data, loaded)
    if (!selectedCurrency.value || !availableCurrencies.value.includes(selectedCurrency.value)) {
      selectedCurrency.value = availableCurrencies.value[0] || 'CNY'
    }
  } catch (error) {
    fail(error)
  } finally {
    loading.value = false
    await nextTick()
    renderCharts()
  }
}

async function handleAuthenticated(nextSession) {
  if (session.value?.user?.id === nextSession?.user?.id) return
  loading.value = true
  session.value = nextSession
  try {
    await syncProfileTimezone()
    await ensureDefaultAccount()
    await loadData()
  } catch (error) { fail(error); loading.value = false }
}

async function syncProfileTimezone() {
  if (!user.value) return
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Shanghai'
  const { error } = await supabase.from('profiles').update({ timezone }).eq('id', user.value.id)
  if (error) console.warn('无法同步时区设置：', error.message)
}

async function ensureDefaultAccount() {
  if (!user.value) return
  const { data: accounts, error } = await supabase.from('accounts').select('id').eq('user_id', user.value.id).limit(1)
  if (error) throw error
  if (!accounts?.length) {
    const { error: insertError } = await supabase.from('accounts').insert({
      user_id: user.value.id, name: '日常账户', account_type: 'bank', currency: 'CNY', opening_balance_minor: 0, color: '#64748b',
    })
    if (insertError) throw insertError
  }
}

async function signOut() {
  const { error } = await supabase.auth.signOut()
  if (error) fail(error)
  session.value = null
  Object.assign(data, { accounts: [], categories: [], transactions: [], budgets: [] })
}

function openNewTransaction(kind = 'expense') {
  if (!activeAccounts.value.length) { notify('请先创建一个账户'); activeTab.value = 'accounts'; return }
  editingTransactionId.value = null
  Object.assign(transactionForm, {
    kind, account_id: activeAccounts.value.find((item) => item.currency === currency.value)?.id || activeAccounts.value[0].id,
    category_id: '', amount: '', occurred_on: localDateString(), counterparty: '', note: '',
  })
  const firstCategory = data.categories.find((item) => item.kind === kind)
  transactionForm.category_id = firstCategory?.id || ''
  showTransactionForm.value = true
}

function openEditTransaction(transaction) {
  editingTransactionId.value = transaction.id
  Object.assign(transactionForm, {
    kind: transaction.kind, account_id: transaction.account_id, category_id: transaction.category_id || '',
    amount: formatPlain(transaction.amount_minor, transaction.currency), occurred_on: transaction.occurred_on,
    counterparty: transaction.counterparty || '', note: transaction.note || '',
  })
  showTransactionForm.value = true
}

watch(() => transactionForm.kind, (kind) => {
  const match = data.categories.find((item) => item.kind === kind)
  if (match && !data.categories.some((item) => item.id === transactionForm.category_id && item.kind === kind)) transactionForm.category_id = match.id
})
watch(() => transactionForm.account_id, (id) => {
  const account = data.accounts.find((item) => item.id === id)
  if (account && account.currency !== currency.value) selectedCurrency.value = account.currency
})

async function saveTransaction() {
  const account = data.accounts.find((item) => item.id === transactionForm.account_id)
  if (!account) return notify('请选择有效账户')
  busy.value = true
  try {
    const amount_minor = parseToMinor(transactionForm.amount, account.currency)
    const payload = {
      user_id: user.value.id, account_id: account.id, category_id: transactionForm.category_id || null,
      kind: transactionForm.kind, amount_minor, currency: account.currency, occurred_on: transactionForm.occurred_on,
      counterparty: transactionForm.counterparty.trim(), note: transactionForm.note.trim(), source: 'manual',
    }
    const request = editingTransactionId.value
      ? supabase.from('transactions').update(payload).eq('id', editingTransactionId.value).eq('user_id', user.value.id)
      : supabase.from('transactions').insert(payload)
    const { error } = await request
    if (error) throw error
    showTransactionForm.value = false
    notify(editingTransactionId.value ? '账单已更新' : '账单已添加')
    await loadData()
  } catch (error) { notify(error.message || '保存失败') }
  finally { busy.value = false }
}

async function deleteTransaction(transaction) {
  if (!window.confirm(`确定删除这笔${transaction.kind === 'expense' ? '支出' : '收入'}吗？`)) return
  const { error } = await supabase.from('transactions').delete().eq('id', transaction.id).eq('user_id', user.value.id)
  if (error) return fail(error)
  notify('账单已删除')
  await loadData()
}

function openAccountForm() {
  Object.assign(accountForm, { name: '', account_type: 'bank', currency: currency.value || 'CNY', opening_balance: '0', color: '#64748b' })
  showAccountForm.value = true
}

async function saveAccount() {
  if (!accountForm.name.trim()) return notify('请填写账户名称')
  busy.value = true
  try {
    const opening = String(accountForm.opening_balance || '0').trim()
    let opening_balance_minor = '0'
    if (opening !== '0' && opening !== '0.0' && opening !== '0.00') opening_balance_minor = parseBalanceToMinor(opening, accountForm.currency)
    const { error } = await supabase.from('accounts').insert({
      user_id: user.value.id, name: accountForm.name.trim(), account_type: accountForm.account_type,
      currency: accountForm.currency, opening_balance_minor, color: accountForm.color,
    })
    if (error) throw error
    showAccountForm.value = false
    notify('账户已创建')
    await loadData()
  } catch (error) { notify(error.message || '创建失败') }
  finally { busy.value = false }
}

async function toggleAccountArchived(account) {
  const { error } = await supabase.from('accounts').update({ archived: !account.archived }).eq('id', account.id).eq('user_id', user.value.id)
  if (error) return fail(error)
  notify(account.archived ? '账户已启用' : '账户已归档')
  await loadData()
}

function openBudgetForm(budget = null) {
  Object.assign(budgetForm, {
    category_id: budget?.category_id || '', amount: budget ? formatPlain(budget.amount_minor, budget.currency) : '',
    currency: budget?.currency || currency.value, period_month: budget ? budget.period_month.slice(0, 7) : selectedMonth.value,
  })
  showBudgetForm.value = true
}

async function saveBudget() {
  busy.value = true
  try {
    const amount_minor = parseToMinor(budgetForm.amount, budgetForm.currency)
    const payload = {
      user_id: user.value.id, category_id: budgetForm.category_id || null, amount_minor,
      currency: budgetForm.currency, period_month: `${budgetForm.period_month.slice(0, 7)}-01`,
    }
    const existing = data.budgets.find((item) => item.currency === payload.currency && item.period_month === payload.period_month && (item.category_id || null) === payload.category_id)
    const query = existing
      ? supabase.from('budgets').update(payload).eq('id', existing.id).eq('user_id', user.value.id)
      : supabase.from('budgets').insert(payload)
    const { error } = await query
    if (error) throw error
    showBudgetForm.value = false
    selectedMonth.value = payload.period_month.slice(0, 7)
    selectedCurrency.value = payload.currency
    notify('预算已保存')
    await loadData()
  } catch (error) { notify(error.message || '保存预算失败') }
  finally { busy.value = false }
}

async function deleteBudget(budget) {
  if (!window.confirm('确定删除这条预算吗？')) return
  const { error } = await supabase.from('budgets').delete().eq('id', budget.id).eq('user_id', user.value.id)
  if (error) return fail(error)
  notify('预算已删除')
  await loadData()
}

function openCategoryForm(kind = 'expense') {
  Object.assign(categoryForm, { name: '', kind, color: '#64748b' })
  showCategoryForm.value = true
}

async function saveCategory() {
  if (!categoryForm.name.trim()) return notify('请填写分类名称')
  busy.value = true
  try {
    const { error } = await supabase.from('categories').insert({
      user_id: user.value.id, name: categoryForm.name.trim(), kind: categoryForm.kind, color: categoryForm.color, icon: 'circle', is_system: false,
    })
    if (error) throw error
    showCategoryForm.value = false
    notify('分类已创建')
    await loadData()
  } catch (error) { notify(error.message || '创建分类失败') }
  finally { busy.value = false }
}

async function deleteCategory(category) {
  if (category.is_system) return notify('默认分类不能删除')
  if (!window.confirm(`删除分类“${category.name}”？已有账单将保留，但会变为未分类。`)) return
  const { error } = await supabase.from('categories').delete().eq('id', category.id).eq('user_id', user.value.id)
  if (error) return fail(error)
  notify('分类已删除')
  await loadData()
}

function groupExpenses(rows) {
  const grouped = new Map()
  for (const row of rows.filter((item) => item.kind === 'expense')) {
    const key = row.category_id || 'uncategorized'
    const current = grouped.get(key) || { key, name: categoryName(row.category_id), color: categoryColor(row.category_id), value: 0n }
    current.value += BigInt(row.amount_minor)
    grouped.set(key, current)
  }
  return [...grouped.values()].sort((a, b) => a.value > b.value ? -1 : 1)
}

function getTrendData(rows, mode, range) {
  const labels = []
  const income = new Map()
  const expense = new Map()
  if (mode === 'month') {
    const start = new Date(`${range.start}T00:00:00`)
    const end = new Date(`${range.end}T00:00:00`)
    for (const cursor = new Date(start); cursor <= end; cursor.setDate(cursor.getDate() + 1)) {
      const key = `${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(cursor.getDate()).padStart(2, '0')}`
      labels.push(key)
      income.set(key, 0)
      expense.set(key, 0)
    }
    for (const row of rows) {
      const key = row.occurred_on.slice(5).replace('-', '-')
      const target = row.kind === 'income' ? income : expense
      target.set(key, (target.get(key) || 0) + minorToNumber(row.amount_minor, currency.value))
    }
  } else {
    const first = Number(range.start.slice(0, 4))
    const last = Number(range.end.slice(0, 4))
    const months = mode === 'quarter' ? [1,2,3,4,5,6,7,8,9,10,11,12].slice(Number(range.start.slice(5,7))-1, Number(range.start.slice(5,7))-1 + 3) : Array.from({ length: 12 }, (_, i) => i + 1)
    for (const m of months) {
      const key = `${first}-${String(m).padStart(2, '0')}`
      labels.push(key)
      income.set(key, 0); expense.set(key, 0)
    }
    for (const row of rows) {
      const key = row.occurred_on.slice(0, 7)
      if (!income.has(key)) continue
      const target = row.kind === 'income' ? income : expense
      target.set(key, (target.get(key) || 0) + minorToNumber(row.amount_minor, currency.value))
    }
  }
  return { labels, income: labels.map((key) => income.get(key) || 0), expense: labels.map((key) => expense.get(key) || 0) }
}

function renderCharts() {
  const activeRows = activeTab.value === 'overview' ? currentMonthTransactions.value : periodTransactions.value
  const activeMode = activeTab.value === 'overview' ? 'month' : periodMode.value
  const activeRange = activeTab.value === 'overview'
    ? periodRange('month', `${selectedMonth.value}-01`)
    : currentPeriod.value
  if (trendChartEl.value) {
    if (trendChart && trendChart.getDom() !== trendChartEl.value) { trendChart.dispose(); trendChart = null }
    if (!trendChart) trendChart = echarts.init(trendChartEl.value)
    const trend = getTrendData(activeRows, activeMode, activeRange)
    trendChart.setOption({
      tooltip: { trigger: 'axis', valueFormatter: (value) => `${currency.value} ${Number(value).toLocaleString('zh-CN', { maximumFractionDigits: digitsFor(currency.value) })}` },
      legend: { top: 0, right: 0, itemWidth: 8, itemHeight: 8, textStyle: { color: '#8a94a6' } },
      grid: { left: 8, right: 12, top: 42, bottom: 24, containLabel: true },
      xAxis: { type: 'category', boundaryGap: false, data: trend.labels, axisLine: { lineStyle: { color: '#e9edf3' } }, axisLabel: { color: '#98a1b2', hideOverlap: true } },
      yAxis: { type: 'value', splitLine: { lineStyle: { color: '#f0f2f6' } }, axisLabel: { color: '#98a1b2' } },
      series: [
        { name: '收入', type: 'line', smooth: true, symbol: 'none', data: trend.income, lineStyle: { width: 3, color: '#18a979' }, areaStyle: { color: 'rgba(24,169,121,.08)' } },
        { name: '支出', type: 'line', smooth: true, symbol: 'none', data: trend.expense, lineStyle: { width: 3, color: '#f08c58' }, areaStyle: { color: 'rgba(240,140,88,.07)' } },
      ],
    }, true)
  } else if (trendChart) { trendChart.dispose(); trendChart = null }
  if (expenseChartEl.value) {
    if (expenseChart && expenseChart.getDom() !== expenseChartEl.value) { expenseChart.dispose(); expenseChart = null }
    if (!expenseChart) expenseChart = echarts.init(expenseChartEl.value)
    const pie = groupExpenses(activeRows)
    expenseChart.setOption({
      tooltip: { trigger: 'item', formatter: (params) => `${params.name}<br/>${currency.value} ${Number(params.value).toLocaleString('zh-CN', { maximumFractionDigits: digitsFor(currency.value) })} (${params.percent}%)` },
      legend: { bottom: 0, left: 'center', itemWidth: 8, itemHeight: 8, textStyle: { color: '#8a94a6', fontSize: 11 }, type: 'scroll' },
      series: [{ type: 'pie', radius: ['48%', '72%'], center: ['50%', '44%'], avoidLabelOverlap: true, label: { show: false }, emphasis: { label: { show: true, fontSize: 13, fontWeight: 600, formatter: '{b}\n{d}%' } }, data: pie.map((item) => ({ name: item.name, value: minorToNumber(item.value.toString(), currency.value), itemStyle: { color: item.color } })) }],
    }, true)
  } else if (expenseChart) { expenseChart.dispose(); expenseChart = null }
}

watch([selectedMonth, selectedCurrency, periodMode, () => data.transactions.length], async () => {
  await nextTick()
  renderCharts()
})
watch(activeTab, async () => { trendChart?.dispose(); expenseChart?.dispose(); trendChart = null; expenseChart = null; await nextTick(); renderCharts() })

function normalizeImportDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return localDateString(value)
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (parsed) return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
  }
  const raw = String(value ?? '').trim()
  const match = raw.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})日?$/)
  if (match) return `${match[1]}-${String(match[2]).padStart(2, '0')}-${String(match[3]).padStart(2, '0')}`
  return ''
}
function normalizeKind(value) {
  const raw = String(value ?? '').trim().toLowerCase()
  if (['income','收入','入账','入'].includes(raw)) return 'income'
  if (['expense','支出','消费','出'].includes(raw)) return 'expense'
  return ''
}
function getField(row, names) {
  const entries = Object.entries(row)
  for (const name of names) {
    const found = entries.find(([key]) => key.trim().toLowerCase() === name.toLowerCase())
    if (found) return found[1]
  }
  return ''
}
async function handleImportFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  importError.value = ''
  importFileName.value = file.name
  try {
    let records = []
    if (/\.csv$/i.test(file.name)) {
      const textContent = await file.text()
      const parsed = Papa.parse(textContent.replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: true, dynamicTyping: false })
      if (parsed.errors.length) importError.value = parsed.errors[0].message
      records = parsed.data
    } else if (/\.(xlsx|xls)$/i.test(file.name)) {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true })
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]]
      records = XLSX.utils.sheet_to_json(firstSheet, { defval: '' })
    } else throw new Error('仅支持 CSV、XLSX 或 XLS 文件')

    importPreview.value = records.map((row, index) => {
      const date = normalizeImportDate(getField(row, ['date','日期','交易日期','记账日期']))
      const kind = normalizeKind(getField(row, ['type','类型','收支类型','收支']))
      const amountRaw = getField(row, ['amount','金额','交易金额','数额'])
      const currencyCode = String(getField(row, ['currency','币种','货币']) || '').trim().toUpperCase()
      const accountLabel = String(getField(row, ['account','账户','账户名称','银行卡']) || '').trim()
      const categoryLabel = String(getField(row, ['category','分类','类别']) || '').trim()
      const note = String(getField(row, ['note','备注','说明','描述']) || '').trim()
      const counterparty = String(getField(row, ['counterparty','商户','交易对方','对方']) || '').trim()
      const amountString = String(amountRaw ?? '').trim().replace(/,/g, '').replace(/^[-+]/, '')
      const account = (accountLabel ? data.accounts.find((item) => item.name.toLowerCase() === accountLabel.toLowerCase()) : null)
        || data.accounts.find((item) => !item.archived && (!currencyCode || item.currency === currencyCode))
      const cur = currencyCode || account?.currency || 'CNY'
      const category = data.categories.find((item) => item.kind === kind && item.name.toLowerCase() === categoryLabel.toLowerCase())
      let validationError = ''
      let amount_minor = ''
      try { amount_minor = parseToMinor(amountString, cur) } catch (err) { validationError = err.message }
      if (!date) validationError ||= '日期格式不正确'
      if (!kind) validationError ||= '收支类型必须是收入/支出'
      if (!account) validationError ||= '找不到匹配账户，请先创建账户'
      else if (account.currency !== cur) validationError ||= `账户币种为 ${account.currency}，但账单币种为 ${cur}`
      return { rowNumber: index + 2, date, kind, amount_minor, currency: cur, account_id: account?.id || '', category_id: category?.id || null, note, counterparty, error: validationError }
    }).filter((row) => row.date || row.amount_minor || row.error)
    notify(`已读取 ${importPreview.value.length} 行，请检查后导入`)
  } catch (error) { importError.value = error.message || '文件读取失败'; importPreview.value = [] }
}

async function confirmImport() {
  const valid = importPreview.value.filter((row) => !row.error)
  if (!valid.length) return notify('没有可导入的有效记录')
  importBusy.value = true
  try {
    const inserts = valid.map((row) => ({
      user_id: user.value.id, account_id: row.account_id, category_id: row.category_id,
      kind: row.kind, amount_minor: row.amount_minor, currency: row.currency, occurred_on: row.date,
      note: row.note, counterparty: row.counterparty, source: 'import',
    }))
    for (let index = 0; index < inserts.length; index += 250) {
      const { error } = await supabase.from('transactions').insert(inserts.slice(index, index + 250))
      if (error) throw error
    }
    importPreview.value = []
    importFileName.value = ''
    notify(`成功导入 ${valid.length} 笔账单`)
    await loadData()
  } catch (error) { importError.value = error.message || '导入失败' }
  finally { importBusy.value = false }
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = filename; anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function exportCSV() {
  const rows = data.transactions.map((item) => ({
    日期: item.occurred_on, 类型: item.kind === 'income' ? '收入' : '支出', 金额: formatPlain(item.amount_minor, item.currency),
    币种: item.currency, 账户: accountName(item.account_id), 分类: categoryName(item.category_id),
    商户: item.counterparty, 备注: item.note,
  }))
  const csv = '\uFEFF' + Papa.unparse(rows)
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8;' }), `简账-账单-${localDateString()}.csv`)
}
function exportExcel() {
  const transactionRows = data.transactions.map((item) => ({
    日期: item.occurred_on, 类型: item.kind === 'income' ? '收入' : '支出', 金额: formatPlain(item.amount_minor, item.currency),
    币种: item.currency, 账户: accountName(item.account_id), 分类: categoryName(item.category_id), 商户: item.counterparty, 备注: item.note,
  }))
  const accountRows = data.accounts.map((item) => ({ 账户: item.name, 类型: item.account_type, 币种: item.currency, 期初余额: formatPlain(item.opening_balance_minor, item.currency), 已归档: item.archived ? '是' : '否' }))
  const budgetRows = data.budgets.map((item) => ({ 月份: item.period_month, 分类: item.category_id ? categoryName(item.category_id) : '总预算', 预算金额: formatPlain(item.amount_minor, item.currency), 币种: item.currency }))
  const workbook = XLSX.utils.book_new()
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(transactionRows), '账单')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(accountRows), '账户')
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(budgetRows), '预算')
  XLSX.writeFile(workbook, `简账-财务数据-${localDateString()}.xlsx`)
}
function exportBackup() {
  const backup = {
    format: 'simple-ledger-backup', version: 1, ownerId: user.value.id, exportedAt: new Date().toISOString(),
    data: { accounts: data.accounts, categories: data.categories, transactions: data.transactions, budgets: data.budgets },
  }
  downloadBlob(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' }), `简账-完整备份-${localDateString()}.json`)
}
async function handleRestoreFile(event) {
  const file = event.target.files?.[0]
  event.target.value = ''
  if (!file) return
  try {
    if (!window.confirm('恢复会将备份数据合并到当前账户。若 ID 已存在，将以备份内容覆盖对应记录。建议先下载当前备份。继续吗？')) return
    const backup = JSON.parse(await file.text())
    busy.value = true
    await restoreBackup(backup, user.value.id)
    notify('备份数据已恢复')
    await loadData()
  } catch (error) { notify(error.message || '恢复失败') }
  finally { busy.value = false }
}

function formatAmount(amount, cur = currency.value) { return formatMoney(amount, cur) }
function changeMonth(delta) { selectedMonth.value = shiftMonth(selectedMonth.value, delta) }
async function openImportPicker() { activeTab.value = 'data'; await nextTick(); transactionFileInput.value?.click() }
function openRestorePicker() { restoreInput.value?.click() }
function resizeCharts() { trendChart?.resize(); expenseChart?.resize() }

onMounted(async () => {
  if (!hasSupabaseConfig) { loading.value = false; return }
  const { data: authData } = await supabase.auth.getSession()
  if (authData.session) {
    session.value = authData.session
    try { await syncProfileTimezone(); await ensureDefaultAccount(); await loadData() } catch (error) { fail(error); loading.value = false }
  } else loading.value = false
  const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
    if (nextSession && !session.value) handleAuthenticated(nextSession)
    else if (!nextSession) { session.value = null; loading.value = false }
  })
  authSubscription = listener.subscription
  window.addEventListener('resize', resizeCharts)
})
let authSubscription = null
onBeforeUnmount(() => {
  authSubscription?.unsubscribe()
  window.removeEventListener('resize', resizeCharts)
  clearTimeout(toastTimer)
  trendChart?.dispose(); expenseChart?.dispose()
})
</script>

<template>
  <div v-if="!hasSupabaseConfig" class="setup-page">
    <div class="setup-card">
      <div class="brand"><span class="brand-mark">简</span><span>简账</span></div>
      <p class="eyebrow">FIRST-TIME SETUP</p>
      <h1>连接你的 Supabase 项目</h1>
      <p class="muted">应用代码已准备就绪。完成下面两步即可启动完整账本：</p>
      <ol class="setup-steps">
        <li>在 Supabase 创建项目，在 SQL Editor 中执行 <code>supabase/migrations/202612250001_initial_schema.sql</code>。</li>
        <li>复制 <code>.env.example</code> 为 <code>.env</code>，填入 Project URL 和 anon / publishable key。</li>
        <li>执行 <code>npm install</code> 与 <code>npm run dev</code>。</li>
      </ol>
      <p class="security-hint">请勿将 Supabase service_role 密钥放入前端环境变量。前端只使用 anon / publishable key，数据隔离由 RLS 执行。</p>
    </div>
  </div>
  <AuthView v-else-if="!session" @authenticated="handleAuthenticated" />
  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">简</span><span>简账</span><span class="brand-sub">PERSONAL</span></div>
      <div class="workspace-label">工作台</div>
      <nav class="side-nav">
        <button v-for="item in [
          {id:'overview',label:'总览',icon:'▦'}, {id:'transactions',label:'账单流水',icon:'↕'},
          {id:'accounts',label:'账户管理',icon:'▤'}, {id:'budgets',label:'月度预算',icon:'◴'},
          {id:'analytics',label:'统计分析',icon:'⌁'}, {id:'data',label:'数据管理',icon:'⇧'},
        ]" :key="item.id" :class="['nav-item', { active: activeTab === item.id }]" @click="activeTab = item.id">
          <span class="nav-icon">{{ item.icon }}</span><span>{{ item.label }}</span>
          <span v-if="item.id === 'budgets' && budgetAlerts.length" class="nav-badge">{{ budgetAlerts.length }}</span>
        </button>
      </nav>
      <div class="sidebar-bottom">
        <div class="privacy-card"><span class="privacy-icon">✳</span><div><strong>数据仅属于你</strong><small>Supabase RLS 数据隔离</small></div></div>
        <div class="user-row"><div class="avatar">{{ (user.email || 'U').slice(0,1).toUpperCase() }}</div><div class="user-meta"><strong>{{ user.user_metadata?.display_name || user.email?.split('@')[0] }}</strong><small>{{ user.email }}</small></div><button class="icon-btn logout-btn" title="退出登录" @click="signOut">↗</button></div>
      </div>
    </aside>

    <main class="main-area">
      <header class="topbar">
        <div><p class="top-eyebrow">{{ new Date().toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }) }}</p><h1>{{ ({overview:'财务总览',transactions:'账单流水',accounts:'账户管理',budgets:'月度预算',analytics:'统计分析',data:'数据管理'})[activeTab] }}</h1></div>
        <div class="top-actions">
          <div class="currency-picker"><span>币种</span><select v-model="selectedCurrency"><option v-for="cur in availableCurrencies" :key="cur" :value="cur">{{ cur }}</option><option v-if="!availableCurrencies.length" value="CNY">CNY</option></select></div>
          <button class="primary-btn add-btn" @click="openNewTransaction('expense')"><span>＋</span> 记一笔</button>
        </div>
      </header>

      <div v-if="errorMessage" class="error-banner"><span>{{ errorMessage }}</span><button @click="clearError">×</button></div>
      <div v-if="loading" class="loading-area"><div class="spinner"></div><span>正在同步你的账本…</span></div>

      <template v-else>
        <section v-if="activeTab === 'overview'" class="page-content">
          <div class="period-toolbar"><div class="month-switch"><button class="round-btn" @click="changeMonth(-1)">‹</button><strong>{{ selectedMonth.replace('-', ' 年 ') }} 月</strong><button class="round-btn" @click="changeMonth(1)">›</button><button class="today-btn" @click="selectedMonth = localDateString().slice(0,7)">本月</button></div><span class="subtle">统计币种：{{ currency }}</span></div>
          <div class="summary-grid">
            <article class="summary-card income-card"><div class="summary-top"><span>本月收入</span><span class="summary-icon income-icon">↗</span></div><strong>{{ formatAmount(monthIncome) }}</strong><small>已记录的收入总额</small></article>
            <article class="summary-card expense-card"><div class="summary-top"><span>本月支出</span><span class="summary-icon expense-icon">↘</span></div><strong>{{ formatAmount(monthExpense) }}</strong><small>已记录的支出总额</small></article>
            <article class="summary-card balance-card"><div class="summary-top"><span>本月结余</span><span class="summary-icon balance-icon">＝</span></div><strong :class="BigInt(monthNet) >= 0n ? 'positive' : 'negative'">{{ formatAmount(monthNet) }}</strong><small>收入减去支出</small></article>
          </div>
          <div v-if="budgetAlerts.length" class="alert-strip"><span class="alert-symbol">!</span><div><strong>预算超支提醒</strong><span>{{ budgetAlerts.length }} 项预算已超出限额，请留意本月支出。</span></div><button class="text-btn" @click="activeTab='budgets'">查看预算 →</button></div>
          <div class="dashboard-grid">
            <section class="panel trend-panel"><div class="panel-heading"><div><h3>收支趋势</h3><p>{{ selectedMonth }} · {{ currency }}</p></div><button class="plain-link" @click="activeTab='analytics'">查看分析 →</button></div><div ref="trendChartEl" class="chart trend-chart"></div></section>
            <section class="panel expense-panel"><div class="panel-heading"><div><h3>支出结构</h3><p>按消费分类统计</p></div><span class="panel-period">{{ selectedMonth }}</span></div><div v-if="groupExpenses(currentMonthTransactions).length" ref="expenseChartEl" class="chart pie-chart"></div><div v-else class="empty-chart"><span>◌</span><p>本月还没有支出记录</p></div></section>
          </div>
          <div class="lower-grid">
            <section class="panel recent-panel"><div class="panel-heading"><div><h3>最近账单</h3><p>本月最近记录的 6 笔账单</p></div><button class="plain-link" @click="activeTab='transactions'">全部账单 →</button></div>
              <div v-if="recentTransactions.length" class="transaction-list">
                <div v-for="item in recentTransactions" :key="item.id" class="transaction-row"><span class="category-dot" :style="{background: categoryColor(item.category_id)}">{{ categoryName(item.category_id).slice(0,1) }}</span><div class="transaction-main"><strong>{{ item.counterparty || categoryName(item.category_id) }}</strong><small>{{ categoryName(item.category_id) }} · {{ item.occurred_on }}</small></div><strong :class="item.kind === 'income' ? 'positive' : 'negative'">{{ item.kind === 'income' ? '+' : '-' }}{{ formatAmount(item.amount_minor) }}</strong></div>
              </div><div v-else class="empty-state">暂无账单，点击右上角「记一笔」开始记录。</div>
            </section>
            <section class="panel mini-budget-panel"><div class="panel-heading"><div><h3>预算执行</h3><p>{{ selectedMonth }} · {{ currency }}</p></div><button class="plain-link" @click="activeTab='budgets'">管理预算 →</button></div>
              <div v-if="monthBudgets.length" class="budget-mini-list"><div v-for="budget in monthBudgets.slice(0,4)" :key="budget.id" class="budget-mini-item"><div class="budget-mini-top"><strong>{{ budget.category_id ? categoryName(budget.category_id) : '总预算' }}</strong><span :class="budget.over ? 'negative' : ''">{{ Math.round(budget.percent) }}%</span></div><div class="progress-track"><div :class="['progress-fill', { over: budget.over }]" :style="{width: `${Math.min(100,budget.percent)}%`}"></div></div><small>{{ formatAmount(budget.spent_minor) }} / {{ formatAmount(budget.amount_minor) }}</small></div></div>
              <div v-else class="empty-state">尚未设置预算。为消费分类设置月度上限，让支出更有计划。</div>
            </section>
          </div>
          <section class="account-overview"><div class="section-heading"><div><h3>我的账户</h3><p>按账户币种查看余额</p></div><button class="plain-link" @click="activeTab='accounts'">管理账户 →</button></div><div class="account-cards"><article v-for="account in accountBalances.filter(a => a.currency === currency && !a.archived).slice(0,4)" :key="account.id" class="account-card"><span class="account-symbol">{{ iconForAccount(account.account_type) }}</span><div><small>{{ account.name }}</small><strong>{{ formatAmount(account.balance_minor, account.currency) }}</strong></div></article><div v-if="!accountBalances.some(a => a.currency === currency)" class="empty-state">还没有该币种的账户。</div></div></section>
        </section>

        <section v-else-if="activeTab === 'transactions'" class="page-content">
          <div class="page-toolbar"><div><h2>全部账单</h2><p>共 {{ filteredTransactions.length }} 条当前筛选结果 · 最多显示 500 条</p></div><div class="toolbar-actions"><button class="secondary-btn" @click="openImportPicker">⇧ 导入账单</button><button class="primary-btn" @click="openNewTransaction('expense')">＋ 新增账单</button></div></div>
          <div class="panel filter-panel"><div class="filter-controls"><label class="search-box"><span>⌕</span><input v-model="searchText" placeholder="搜索商户、分类或备注" /></label><select v-model="filterKind"><option value="all">全部类型</option><option value="income">仅收入</option><option value="expense">仅支出</option></select><select v-model="filterAccount"><option value="all">全部账户</option><option v-for="account in data.accounts.filter(a => a.currency === currency)" :key="account.id" :value="account.id">{{ account.name }}</option></select></div></div>
          <div class="panel table-panel"><div class="table-wrap"><table><thead><tr><th>日期</th><th>项目 / 备注</th><th>分类</th><th>账户</th><th>类型</th><th class="align-right">金额</th><th></th></tr></thead><tbody><tr v-for="item in filteredTransactions" :key="item.id"><td class="date-cell">{{ item.occurred_on }}</td><td><strong>{{ item.counterparty || categoryName(item.category_id) }}</strong><small class="table-note">{{ item.note || '—' }}</small></td><td><span class="category-pill"><i :style="{background:categoryColor(item.category_id)}"></i>{{ categoryName(item.category_id) }}</span></td><td>{{ accountName(item.account_id) }}</td><td><span :class="['type-pill', item.kind]">{{ item.kind === 'income' ? '收入' : '支出' }}</span></td><td class="align-right amount-cell" :class="item.kind === 'income' ? 'positive' : 'negative'">{{ item.kind === 'income' ? '+' : '-' }}{{ formatAmount(item.amount_minor) }}</td><td><div class="row-actions"><button title="编辑" @click="openEditTransaction(item)">✎</button><button title="删除" @click="deleteTransaction(item)">×</button></div></td></tr></tbody></table><div v-if="!filteredTransactions.length" class="empty-state">没有找到符合条件的账单记录。</div></div></div>
        </section>

        <section v-else-if="activeTab === 'accounts'" class="page-content">
          <div class="page-toolbar"><div><h2>账户管理</h2><p>不同币种的账户余额独立计算，不进行未经汇率换算的混合汇总。</p></div><button class="primary-btn" @click="openAccountForm">＋ 添加账户</button></div>
          <div class="account-grid"><article v-for="account in accountBalances" :key="account.id" :class="['panel account-detail-card', { archived: account.archived }]" ><div class="account-detail-top"><span class="account-symbol">{{ iconForAccount(account.account_type) }}</span><span :class="['status-tag', account.archived ? 'muted-tag' : 'active-tag']">{{ account.archived ? '已归档' : '使用中' }}</span></div><p class="account-type-label">{{ ({cash:'现金',bank:'储蓄卡 / 银行卡',credit:'信用卡',wallet:'电子钱包',investment:'投资账户',other:'其他'})[account.account_type] }}</p><h3>{{ account.name }}</h3><strong class="account-balance">{{ formatAmount(account.balance_minor, account.currency) }}</strong><small>币种 {{ account.currency }} · 期初 {{ formatAmount(account.opening_balance_minor, account.currency) }}</small><div class="account-actions"><button class="secondary-btn small-btn" @click="toggleAccountArchived(account)">{{ account.archived ? '恢复使用' : '归档账户' }}</button><span>余额含全部历史收支</span></div></article><button class="add-account-card" @click="openAccountForm"><span>＋</span><strong>添加新账户</strong><small>现金、银行卡、钱包等</small></button></div>
          <section class="panel category-manager"><div class="panel-heading"><div><h3>收支分类</h3><p>管理账单使用的收入与支出分类</p></div><div class="category-add-actions"><button class="secondary-btn small-btn" @click="openCategoryForm('income')">＋ 收入分类</button><button class="secondary-btn small-btn" @click="openCategoryForm('expense')">＋ 支出分类</button></div></div><div class="category-groups"><div><strong class="category-group-title">支出分类</strong><div class="category-tags"><span v-for="category in data.categories.filter(c=>c.kind==='expense')" :key="category.id" class="category-tag"><i :style="{background:category.color}"></i>{{ category.name }}<button v-if="!category.is_system" title="删除分类" @click="deleteCategory(category)">×</button></span></div></div><div><strong class="category-group-title">收入分类</strong><div class="category-tags"><span v-for="category in data.categories.filter(c=>c.kind==='income')" :key="category.id" class="category-tag"><i :style="{background:category.color}"></i>{{ category.name }}<button v-if="!category.is_system" title="删除分类" @click="deleteCategory(category)">×</button></span></div></div></div></section>
        </section>

        <section v-else-if="activeTab === 'budgets'" class="page-content">
          <div class="page-toolbar"><div><h2>月度预算</h2><p>按币种与月份设置总预算或分类预算。</p></div><button class="primary-btn" @click="openBudgetForm()">＋ 设置预算</button></div>
          <div class="period-toolbar budget-period"><div class="month-switch"><button class="round-btn" @click="changeMonth(-1)">‹</button><strong>{{ selectedMonth.replace('-', ' 年 ') }} 月预算</strong><button class="round-btn" @click="changeMonth(1)">›</button></div><span class="subtle">{{ currency }}</span></div>
          <div class="budget-summary-grid"><div class="panel budget-summary"><small>预算总额</small><strong>{{ formatAmount(budgetHeadlineTotal) }}</strong></div><div class="panel budget-summary"><small>已使用</small><strong>{{ formatAmount(budgetHeadlineSpent) }}</strong></div><div class="panel budget-summary"><small>超支项目</small><strong :class="budgetAlerts.length ? 'negative' : 'positive'">{{ budgetAlerts.length }} 项</strong></div></div>
          <div v-if="monthBudgets.length" class="budget-grid"><article v-for="budget in monthBudgets" :key="budget.id" class="panel budget-card"><div class="budget-card-top"><span class="budget-icon">{{ budget.category_id ? categoryName(budget.category_id).slice(0,1) : '总' }}</span><div><strong>{{ budget.category_id ? categoryName(budget.category_id) : '每月总预算' }}</strong><small>{{ budget.category_id ? '分类预算' : '所有支出' }}</small></div><button class="icon-btn budget-edit" @click="openBudgetForm(budget)">✎</button></div><div class="budget-numbers"><strong :class="budget.over ? 'negative' : ''">{{ formatAmount(budget.spent_minor) }}</strong><span> / {{ formatAmount(budget.amount_minor) }}</span></div><div class="progress-track large"><div :class="['progress-fill', { over: budget.over }]" :style="{width:`${Math.min(100,budget.percent)}%`}"></div></div><div class="budget-foot"><span :class="budget.over ? 'negative' : 'positive'">{{ budget.over ? `超支 ${formatAmount((BigInt(budget.spent_minor)-BigInt(budget.amount_minor)).toString())}` : `剩余 ${formatAmount(budget.remaining_minor)}` }}</span><strong>{{ budget.percent.toFixed(0) }}%</strong></div><div v-if="budget.over" class="budget-warning">已超出预算，请留意后续消费。</div><div class="budget-card-actions"><button @click="openBudgetForm(budget)">编辑预算</button><button @click="deleteBudget(budget)">删除</button></div></article></div>
          <div v-else class="panel empty-large"><span>◴</span><h3>为每一笔支出设定边界</h3><p>创建月度总预算，或按餐饮、交通、购物等分类分配预算。</p><button class="primary-btn" @click="openBudgetForm()">创建第一条预算</button></div>
        </section>

        <section v-else-if="activeTab === 'analytics'" class="page-content">
          <div class="page-toolbar"><div><h2>统计分析</h2><p>所有指标由账单明细实时汇总，不使用演示或虚构数据。</p></div><div class="analysis-controls"><select v-model="periodMode"><option value="month">按月</option><option value="quarter">按季度</option><option value="year">按年度</option></select><input v-model="selectedMonth" type="month" /></div></div>
          <div class="panel period-info"><div><small>当前统计区间</small><strong>{{ currentPeriod.label }}</strong></div><span>{{ currentPeriod.start }} 至 {{ currentPeriod.end }} · {{ currency }}</span></div>
          <div class="summary-grid analysis-summary"><article class="summary-card income-card"><div class="summary-top"><span>区间收入</span><span class="summary-icon income-icon">↗</span></div><strong>{{ formatAmount(periodIncome) }}</strong><small>{{ periodTransactions.filter(t=>t.kind==='income').length }} 笔收入</small></article><article class="summary-card expense-card"><div class="summary-top"><span>区间支出</span><span class="summary-icon expense-icon">↘</span></div><strong>{{ formatAmount(periodExpense) }}</strong><small>{{ periodTransactions.filter(t=>t.kind==='expense').length }} 笔支出</small></article><article class="summary-card balance-card"><div class="summary-top"><span>区间结余</span><span class="summary-icon balance-icon">＝</span></div><strong :class="BigInt(periodNet)>=0n?'positive':'negative'">{{ formatAmount(periodNet) }}</strong><small>收入减去支出</small></article></div>
          <div class="dashboard-grid analytics-charts"><section class="panel trend-panel"><div class="panel-heading"><div><h3>收支趋势</h3><p>按日 / 月查看收入与支出变化</p></div></div><div ref="trendChartEl" class="chart trend-chart"></div></section><section class="panel expense-panel"><div class="panel-heading"><div><h3>支出分类占比</h3><p>当前区间内的消费分布</p></div></div><div v-if="groupExpenses(periodTransactions).length" ref="expenseChartEl" class="chart pie-chart"></div><div v-else class="empty-chart"><span>◌</span><p>当前区间无支出数据</p></div></section></div>
          <section class="panel breakdown-panel"><div class="panel-heading"><div><h3>分类支出明细</h3><p>按金额从高到低排列</p></div></div><div v-if="groupExpenses(periodTransactions).length" class="breakdown-list"><div v-for="item in groupExpenses(periodTransactions)" :key="item.key" class="breakdown-row"><span class="category-dot" :style="{background:item.color}">{{ item.name.slice(0,1) }}</span><strong>{{ item.name }}</strong><div class="breakdown-track"><i :style="{width:`${Number(item.value * 10000n / (BigInt(periodExpense) || 1n))/100}%`,background:item.color}"></i></div><strong>{{ formatAmount(item.value.toString()) }}</strong><small>{{ (Number(item.value * 10000n / (BigInt(periodExpense) || 1n))/100).toFixed(1) }}%</small></div></div><div v-else class="empty-state">当前区间没有支出记录。</div></section>
        </section>

        <section v-else-if="activeTab === 'data'" class="page-content">
          <div class="page-toolbar"><div><h2>数据管理</h2><p>导入旧账单、导出报表，或备份全部财务数据。</p></div></div>
          <div class="data-grid">
            <article class="panel data-card"><span class="data-icon violet">⇧</span><h3>导入账单</h3><p>支持 CSV、Excel（.xlsx / .xls）。导入前可预览并检查日期、金额、账户和分类。</p><button class="secondary-btn" @click="openImportPicker">选择文件导入</button></article>
            <article class="panel data-card"><span class="data-icon green">▤</span><h3>导出 Excel</h3><p>导出多工作表文件，包含账单明细、账户列表与预算信息，方便进一步分析。</p><button class="secondary-btn" @click="exportExcel">导出 .xlsx</button></article>
            <article class="panel data-card"><span class="data-icon orange">⇩</span><h3>导出 CSV</h3><p>将全部账单明细导出为 UTF-8 CSV 文件，可在 Excel、WPS 或其他工具中打开。</p><button class="secondary-btn" @click="exportCSV">导出 .csv</button></article>
            <article class="panel data-card"><span class="data-icon blue">◈</span><h3>完整备份</h3><p>备份账户、分类、账单与预算，生成 JSON 文件。请妥善保管备份文件。</p><button class="secondary-btn" @click="exportBackup">下载 JSON 备份</button></article>
            <article class="panel data-card restore-card"><span class="data-icon red">↻</span><h3>恢复备份</h3><p>从简账 JSON 备份恢复数据。恢复采用合并方式，ID 相同的记录将被更新，不会自动删除多余记录。</p><button class="secondary-btn" @click="openRestorePicker">选择备份文件</button></article>
          </div>
          <div class="panel data-notes"><h3>数据说明</h3><div class="data-note-row"><span>账单数量</span><strong>{{ data.transactions.length.toLocaleString('zh-CN') }} 笔</strong></div><div class="data-note-row"><span>账户数量</span><strong>{{ data.accounts.length }} 个</strong></div><div class="data-note-row"><span>预算数量</span><strong>{{ data.budgets.length }} 条</strong></div><div class="data-note-row"><span>当前登录账号</span><strong>{{ user.email }}</strong></div><p>所有个人数据均通过 Supabase Row Level Security（RLS）按用户 ID 隔离。建议定期下载 JSON 备份。</p></div>
          <div v-if="importPreview.length || importError" class="panel import-preview"><div class="panel-heading"><div><h3>导入预览</h3><p>{{ importFileName }} · {{ importPreview.length }} 行</p></div><button class="icon-btn" @click="importPreview=[]; importError=''">×</button></div><p v-if="importError" class="form-error">{{ importError }}</p><div class="import-summary"><span class="positive">有效 {{ importPreview.filter(r=>!r.error).length }} 行</span><span class="negative">异常 {{ importPreview.filter(r=>r.error).length }} 行</span></div><div class="table-wrap import-table"><table><thead><tr><th>行</th><th>日期</th><th>类型</th><th>金额</th><th>账户</th><th>分类</th><th>检查结果</th></tr></thead><tbody><tr v-for="row in importPreview.slice(0,100)" :key="row.rowNumber"><td>{{ row.rowNumber }}</td><td>{{ row.date }}</td><td>{{ row.kind==='income'?'收入':row.kind==='expense'?'支出':'—' }}</td><td>{{ row.amount_minor ? formatAmount(row.amount_minor,row.currency) : '—' }}</td><td>{{ accountName(row.account_id) }}</td><td>{{ row.category_id ? categoryName(row.category_id) : '未分类' }}</td><td :class="row.error?'negative':'positive'">{{ row.error || '可导入' }}</td></tr></tbody></table></div><p class="muted small-copy">预览最多显示 100 行，导入操作会处理全部有效记录。</p><button class="primary-btn" :disabled="importBusy || !importPreview.some(r=>!r.error)" @click="confirmImport">{{ importBusy ? '正在导入…' : `导入 ${importPreview.filter(r=>!r.error).length} 笔有效账单` }}</button></div>
        </section>
      </template>
    </main>

    <!-- dialogs -->
    <div v-if="showTransactionForm" class="modal-backdrop" @click.self="showTransactionForm=false"><section class="modal-card"><div class="modal-heading"><div><p class="eyebrow">TRANSACTION</p><h2>{{ editingTransactionId ? '编辑账单' : '记录一笔账单' }}</h2></div><button class="icon-btn" @click="showTransactionForm=false">×</button></div><form class="modal-form" @submit.prevent="saveTransaction"><div class="segmented"><button type="button" :class="{selected:transactionForm.kind==='expense'}" @click="transactionForm.kind='expense'">支出</button><button type="button" :class="{selected:transactionForm.kind==='income'}" @click="transactionForm.kind='income'">收入</button></div><label>金额 <span class="required">*</span><div class="amount-input"><span>{{ data.accounts.find(a=>a.id===transactionForm.account_id)?.currency || currency }}</span><input v-model="transactionForm.amount" type="number" min="0" step="any" placeholder="0.00" required /></div></label><div class="form-two"><label>账户<select v-model="transactionForm.account_id" required><option v-for="account in data.accounts.filter(a => !a.archived || a.id === transactionForm.account_id)" :key="account.id" :value="account.id">{{ account.name }} · {{ account.currency }}{{ account.archived ? '（已归档）' : '' }}</option></select></label><label>日期<input v-model="transactionForm.occurred_on" type="date" required /></label></div><label>消费分类<select v-model="transactionForm.category_id"><option value="">未分类</option><option v-for="category in categoryOptions" :key="category.id" :value="category.id">{{ category.name }}</option></select></label><label>商户 / 项目<input v-model="transactionForm.counterparty" placeholder="例如：超市购物、工资发放" maxlength="120" /></label><label>备注<textarea v-model="transactionForm.note" rows="2" maxlength="500" placeholder="补充说明（选填）"></textarea></label><div class="modal-actions"><button type="button" class="secondary-btn" @click="showTransactionForm=false">取消</button><button class="primary-btn" :disabled="busy">{{ busy ? '保存中…' : '保存账单' }}</button></div></form></section></div>

    <div v-if="showAccountForm" class="modal-backdrop" @click.self="showAccountForm=false"><section class="modal-card compact-modal"><div class="modal-heading"><div><p class="eyebrow">ACCOUNT</p><h2>添加账户</h2></div><button class="icon-btn" @click="showAccountForm=false">×</button></div><form class="modal-form" @submit.prevent="saveAccount"><label>账户名称<input v-model="accountForm.name" placeholder="例如：工资卡、现金" maxlength="60" required /></label><div class="form-two"><label>账户类型<select v-model="accountForm.account_type"><option value="cash">现金</option><option value="bank">银行卡 / 银行账户</option><option value="credit">信用卡</option><option value="wallet">电子钱包</option><option value="investment">投资账户</option><option value="other">其他</option></select></label><label>币种<select v-model="accountForm.currency"><option v-for="cur in currencies" :key="cur.code" :value="cur.code">{{ cur.code }}</option></select></label></div><label>期初余额<input v-model="accountForm.opening_balance" type="number" step="any" placeholder="0" /></label><label>账户标识色<input v-model="accountForm.color" type="color" class="color-input" /></label><div class="modal-actions"><button type="button" class="secondary-btn" @click="showAccountForm=false">取消</button><button class="primary-btn" :disabled="busy">保存账户</button></div></form></section></div>

    <div v-if="showBudgetForm" class="modal-backdrop" @click.self="showBudgetForm=false"><section class="modal-card compact-modal"><div class="modal-heading"><div><p class="eyebrow">MONTHLY BUDGET</p><h2>设置月度预算</h2></div><button class="icon-btn" @click="showBudgetForm=false">×</button></div><form class="modal-form" @submit.prevent="saveBudget"><label>预算月份<input v-model="budgetForm.period_month" type="month" required /></label><label>预算分类<select v-model="budgetForm.category_id"><option value="">总预算（全部支出）</option><option v-for="category in expenseCategories" :key="category.id" :value="category.id">{{ category.name }}</option></select></label><div class="form-two"><label>预算金额<input v-model="budgetForm.amount" type="number" min="0" step="any" placeholder="0.00" required /></label><label>币种<select v-model="budgetForm.currency"><option v-for="cur in currencies" :key="cur.code" :value="cur.code">{{ cur.code }}</option></select></label></div><p class="field-hint">同一月份、币种、分类的预算会更新已有记录；总预算与分类预算分别计算。</p><div class="modal-actions"><button type="button" class="secondary-btn" @click="showBudgetForm=false">取消</button><button class="primary-btn" :disabled="busy">保存预算</button></div></form></section></div>

    <div v-if="showCategoryForm" class="modal-backdrop" @click.self="showCategoryForm=false"><section class="modal-card compact-modal"><div class="modal-heading"><div><p class="eyebrow">CATEGORY</p><h2>添加收支分类</h2></div><button class="icon-btn" @click="showCategoryForm=false">×</button></div><form class="modal-form" @submit.prevent="saveCategory"><label>分类名称<input v-model="categoryForm.name" placeholder="例如：宠物、教育、兼职" maxlength="40" required /></label><label>分类类型<select v-model="categoryForm.kind"><option value="expense">支出</option><option value="income">收入</option></select></label><label>分类颜色<input v-model="categoryForm.color" type="color" class="color-input" /></label><p class="field-hint">默认分类不会被删除。删除自定义分类后，历史账单仍保留并标记为未分类。</p><div class="modal-actions"><button type="button" class="secondary-btn" @click="showCategoryForm=false">取消</button><button class="primary-btn" :disabled="busy">保存分类</button></div></form></section></div>

    <input ref="transactionFileInput" type="file" accept=".csv,.xlsx,.xls" hidden @change="handleImportFile" />
    <input ref="restoreInput" type="file" accept=".json,application/json" hidden @change="handleRestoreFile" />
    <transition name="toast"><div v-if="toastMessage" class="toast-message">{{ toastMessage }}</div></transition>
  </div>
</template>
