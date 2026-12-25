import { createClient } from '@supabase/supabase-js'
export const sb = createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
export async function run(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data
}
