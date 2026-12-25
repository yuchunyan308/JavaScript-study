import { supabase } from '../lib/supabase'

const PAGE_SIZE = 1000

export async function fetchAllTransactions(userId) {
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .eq('user_id', userId)
      .order('occurred_on', { ascending: false })
      .order('created_at', { ascending: false })
      .order('id')
      .range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) break
  }
  return rows
}

async function fetchAllRows(table, userId, configure = (query) => query) {
  const rows = []
  for (let from = 0; ; from += PAGE_SIZE) {
    let query = supabase.from(table).select('*').eq('user_id', userId)
    query = configure(query).order('id')
    const { data, error } = await query.range(from, from + PAGE_SIZE - 1)
    if (error) throw error
    rows.push(...(data ?? []))
    if (!data || data.length < PAGE_SIZE) break
  }
  return rows
}

export async function fetchFinanceData(userId) {
  const [accounts, categories, budgets, transactions] = await Promise.all([
    fetchAllRows('accounts', userId, (query) => query.order('created_at')),
    fetchAllRows('categories', userId, (query) => query.order('kind').order('name')),
    fetchAllRows('budgets', userId, (query) => query.order('period_month', { ascending: false })),
    fetchAllTransactions(userId),
  ])
  return { accounts, categories, budgets, transactions }
}

export async function insertMany(table, rows, userId) {
  if (!rows.length) return
  const payload = rows.map((row) => ({ ...row, user_id: userId }))
  for (let index = 0; index < payload.length; index += 250) {
    const { error } = await supabase.from(table).upsert(payload.slice(index, index + 250), { onConflict: 'id' })
    if (error) throw error
  }
}

export async function restoreBackup(backup, userId) {
  if (!backup || backup.format !== 'simple-ledger-backup' || backup.version !== 1) {
    throw new Error('备份文件格式不正确或版本不受支持')
  }
  const data = backup.data ?? {}
  const ownerId = backup.ownerId ?? data.accounts?.[0]?.user_id ?? data.categories?.[0]?.user_id ?? data.transactions?.[0]?.user_id ?? data.budgets?.[0]?.user_id
  if (ownerId && ownerId !== userId) throw new Error('该备份来自其他账号。为避免覆盖或混合不同用户数据，只能恢复当前账号导出的备份。')
  await insertMany('accounts', data.accounts ?? [], userId)
  await insertMany('categories', data.categories ?? [], userId)
  await insertMany('transactions', data.transactions ?? [], userId)
  await insertMany('budgets', data.budgets ?? [], userId)
}
