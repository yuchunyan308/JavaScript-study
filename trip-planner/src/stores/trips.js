import { defineStore } from 'pinia'
import { sb, run } from '../lib/supabase'
import { planMove, applyChange, dayList } from '../lib/logic'
let channel
export const useTrips = defineStore('trips', {
  state: () => ({ user: null, list: [], trashed: [], trip: null, acts: [], members: [], error: '', rev: 0, busy: false, online: [] }),
  getters: {
    isOwner: s => !!s.user && s.trip?.owner_id === s.user.id,
    canEdit() { return this.isOwner || this.members.some(m => m.user_id === this.user?.id && m.role === 'editor') }
  },
  actions: {
    async safe(fn) {
      this.error = ''; this.busy = true
      try { await fn(); return true } catch (e) { this.error = e.message; return false } finally { this.busy = false }
    },
    loadList() {
      return this.safe(async () => {
        const all = await run(sb.from('trips').select().order('start_date'))
        this.list = all.filter(t => !t.deleted_at)
        this.trashed = all.filter(t => t.deleted_at && t.owner_id === this.user.id)
      })
    },
    setTrashed(id, on) { return this.safe(async () => { await run(sb.rpc('trash_trip', { p_trip: id, p_on: on })) }) },
    async open(id) {
      this.close()
      await this.refresh(id)
      if (!this.trip) return
      const mine = `trip_id=eq.${id}`
      const on = (event, table, filter, fn) =>
        channel.on('postgres_changes', { event, schema: 'public', table, ...(filter && { filter }) }, fn)
      // DELETE 事件不能按列过滤，只带主键：activities 靠 id 匹配本地列表，collaborators 的主键含 trip_id
      const act = p => { if (p.eventType === 'DELETE' || p.new.trip_id === id) this.acts = applyChange(this.acts, p) }
      const members = () => this.loadMembers(id)
      channel = sb.channel('trip-' + id, { config: { private: true, presence: { key: this.user.id } } })
      on('INSERT', 'activities', mine, act); on('UPDATE', 'activities', mine, act); on('DELETE', 'activities', null, act)
      on('UPDATE', 'trips', `id=eq.${id}`, p => { this.trip = { ...this.trip, ...p.new } })
      on('INSERT', 'collaborators', mine, members); on('UPDATE', 'collaborators', mine, members)
      on('DELETE', 'collaborators', null, p => {
        if (p.old.trip_id !== id) return
        p.old.user_id === this.user.id ? (location.hash = '/') : members()
      })
      // 首次连接和断线重连后都全量校准一次，补上离线期间漏掉的变更
      channel.on('presence', { event: 'sync' }, () => {
        this.online = Object.entries(channel.presenceState()).map(([uid, m]) => ({ uid, email: m.at(-1).email, editing: m.at(-1).editing }))
      })
      channel.subscribe(s => { if (s === 'SUBSCRIBED') { this.track(null); this.refresh(id) } })
    },
    // 广播自己的在线状态和正在编辑的活动
    track(editing) { channel?.track({ email: this.user.email, editing })?.catch(() => {}) },
    async purgeNow(id) { if (await this.safe(() => run(sb.from('trips').delete().eq('id', id)))) await this.loadList() },
    loadMembers(id) {
      return run(sb.from('collaborators').select('user_id,role,users(email)').eq('trip_id', id))
        .then(m => { this.members = m }).catch(() => {})
    },
    refresh(id) {
      return this.safe(async () => {
        const [trip, acts, members] = await Promise.all([
          run(sb.from('trips').select().eq('id', id).maybeSingle()),
          run(sb.from('activities').select().eq('trip_id', id)),
          run(sb.from('collaborators').select('user_id,role,users(email)').eq('trip_id', id))
        ])
        Object.assign(this, { trip, acts, members })
        this.rev++
      })
    },
    close() {
      if (channel) sb.removeChannel(channel)
      channel = null
      Object.assign(this, { trip: null, acts: [], members: [], online: [] })
    },
    mutate(query) {
      const id = this.trip?.id
      return this.safe(async () => { await run(query()); if (id) await this.refresh(id) })
    },
    create(form) { return this.safe(async () => { await run(sb.from('trips').insert(form)); await this.loadList() }) },
    updateTrip(form) {
      const { title, destination, start_date, end_date, budget, currency, rates } = form
      return this.mutate(() => sb.from('trips').update({ title, destination, start_date, end_date, budget, currency, rates }).eq('id', this.trip.id))
    },
    async saveActivity(a) {
      const row = { ...a, trip_id: this.trip.id, start_time: a.start_time || null, end_time: a.end_time || null }
      delete row.updated_at
      const old = this.acts.find(x => x.id === a.id)
      if (!old || old.day !== a.day) row.position = 1 + Math.max(-1, ...this.acts.filter(x => x.day === a.day).map(x => x.position))
      const ok = await this.safe(async () => {
        // 乐观并发：只有版本未变才允许更新
        const q = a.id ? sb.from('activities').update(row).eq('id', a.id).eq('updated_at', a.updated_at) : sb.from('activities').insert(row)
        const rows = await run(q.select())
        if (!rows.length) throw new Error('该安排刚被他人修改或删除，已为你刷新，请重新编辑')
        this.acts = applyChange(this.acts, { eventType: a.id ? 'UPDATE' : 'INSERT', new: rows[0] })
      })
      if (!ok) { const m = this.error; await this.refresh(this.trip.id); this.error = m }
      return ok
    },
    removeActivity(id) {
      return this.safe(async () => {
        await run(sb.from('activities').delete().eq('id', id))
        this.acts = applyChange(this.acts, { eventType: 'DELETE', old: { id } })
      })
    },
    async move(id, day, index) {
      const plan = planMove(this.acts, id, day, index)
      for (const p of plan) p.ids.forEach((x, i) => Object.assign(this.acts.find(a => a.id === x), { day: p.day, position: i }))
      this.rev++
      // 单次 RPC = 单个事务：要么全部成功，要么全部回滚
      const ok = await this.safe(() => run(sb.rpc('move_activities', { p_moves: plan })))
      if (!ok) { const m = this.error; await this.refresh(this.trip.id); this.error = m }
    },
    // 上移/下移按钮：拖拽的键盘与触屏替代方案，到边界时自动跨天
    nudge(id, dir) {
      const a = this.acts.find(x => x.id === id)
      const same = this.acts.filter(x => x.day === a.day).sort((p, q) => p.position - q.position)
      const j = same.findIndex(x => x.id === id) + dir
      if (j >= 0 && j < same.length) return this.move(id, a.day, j)
      const d = a.day + dir
      if (d < 0 || d >= dayList(this.trip, this.acts).length) return
      return this.move(id, d, dir > 0 ? 0 : this.acts.filter(x => x.day === d).length)
    }
  }
})
