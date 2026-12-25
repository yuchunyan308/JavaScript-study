<script setup>
import Sortable from 'sortablejs'
import { useTrips } from '../stores/trips'
import { TYPES, dayTotal, conflictIds } from '../lib/logic'
defineProps({ days: Array, edit: Boolean, trip: Object })
defineEmits(['add', 'edit'])
const store = useTrips()
const vSortable = {
  mounted(el, { value }) {
    if (value) el._s = Sortable.create(el, { group: 'days', handle: '.grip', animation: 150,
      onEnd: e => {
        if (e.from === e.to && e.oldIndex === e.newIndex) return
        // store.rev 变化后整组列表重建，避免与 Sortable 的 DOM 改动冲突
        store.move(e.item.dataset.id, Number(e.to.dataset.day), e.newIndex)
      } })
  },
  beforeUnmount(el) { el._s?.destroy() }
}
const clash = (d, a) => conflictIds(d.items).has(a.id)
const editor = a => store.online.find(u => u.uid !== store.user?.id && u.editing === a.id)
const hhmm = t => t?.slice(0, 5)
</script>
<template>
  <div :key="store.rev + '-' + edit">
    <section v-for="d in days" :key="d.index">
      <h2>第 {{ d.index + 1 }} 天 <small>{{ d.date }}{{ d.outside ? '（超出行程日期）' : '' }}　小计 {{ dayTotal(d.items, trip) }}</small></h2>
      <ul v-sortable="edit" :data-day="d.index">
        <li v-for="a in d.items" :key="a.id" :data-id="a.id" :class="[a.type, { clash: clash(d, a) }]">
          <span v-if="edit" class="grip no-print" aria-hidden="true">⠿</span>
          <div>
            <b>{{ a.title }}</b>
            <small>{{ TYPES[a.type] }}　{{ hhmm(a.start_time) }}{{ a.end_time ? '–' + hhmm(a.end_time) : '' }}　费用 {{ a.cost }} {{ a.currency }}{{ a.booked ? '　已预订' : '' }}</small>
            <small v-if="a.address">{{ a.address }}</small>
            <small v-if="a.note">{{ a.note }}</small>
            <small v-if="editor(a)" class="error">{{ editor(a).email }} 正在编辑</small>
            <small v-if="clash(d, a)" class="error">时间与相邻安排重叠</small>
          </div>
          <span v-if="edit" class="no-print">
            <button aria-label="上移" @click="store.nudge(a.id, -1)">↑</button>
            <button aria-label="下移" @click="store.nudge(a.id, 1)">↓</button>
            <button @click="$emit('edit', a)">编辑</button>
            <button @click="store.removeActivity(a.id)">删除</button>
          </span>
        </li>
      </ul>
      <p v-if="!d.items.length" class="muted">这一天还没有安排{{ edit ? '，点下面的按钮添加，或把其他天的安排拖过来。' : '。' }}</p>
      <button v-if="edit" class="no-print" @click="$emit('add', d.index)">添加安排</button>
    </section>
  </div>
</template>
