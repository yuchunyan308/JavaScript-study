<script setup>
import { computed, ref, watch } from 'vue'
import { useTrips } from '../stores/trips'
import { sb, run } from '../lib/supabase'
import { dayList, budgetSummary, categoryTotals, TYPES } from '../lib/logic'
import TripForm from './TripForm.vue'
import ActivityForm from './ActivityForm.vue'
import DayList from './DayList.vue'
import MapView from './MapView.vue'
import SharePanel from './SharePanel.vue'
const props = defineProps({ shared: Object })
const store = useTrips()
const trip = computed(() => props.shared?.trip ?? store.trip)
const acts = computed(() => props.shared?.activities ?? store.acts)
const edit = computed(() => !props.shared && store.canEdit)
const days = computed(() => dayList(trip.value, acts.value))
const money = computed(() => budgetSummary(trip.value.budget, acts.value, trip.value))
const cats = computed(() => categoryTotals(acts.value, trip.value))
async function remove() {
  if (confirm('行程将移入回收站，分享链接会关闭，可随时恢复。继续？') && await store.setTrashed(trip.value.id, true)) location.hash = '/'
}
const draft = ref(null), picked = ref(null), settings = ref(false)
watch(draft, d => store.track(d?.id ?? null))
const print = () => window.print()
async function save(a) { if (await store.saveActivity(a)) { draft.value = null; picked.value = null } }
async function saveTrip(f) { if (await store.updateTrip(f)) settings.value = false }
const copy = () => store.safe(async () => { location.hash = '/trip/' + await run(sb.rpc('copy_trip', { p_trip: trip.value.id })) })
</script>
<template>
  <h1>{{ trip.title }}</h1>
  <p>{{ trip.destination }}，{{ trip.start_date }} 至 {{ trip.end_date }}</p>
  <p :class="{ error: money.over }">总预算 {{ trip.budget }} {{ trip.currency }}，已安排 {{ money.spent }}，{{ money.over ? '超支' : '剩余' }} {{ Math.abs(money.left) }}</p>
  <p v-if="money.missing.length" class="error">缺少 {{ money.missing.join('、') }} 的汇率，这些费用暂未计入总额，请在“修改信息”中补充。</p>
  <p v-if="store.online.length" class="muted no-print">在线：{{ store.online.map(u => u.email).join('、') }}</p>
  <p class="muted">{{ Object.entries(cats).map(([k, v]) => TYPES[k] + ' ' + v).join('　') }}</p>
  <p v-if="trip.deleted_at" class="error">这个行程已在回收站中。</p>
  <div class="no-print">
    <button @click="print">导出 PDF</button>
    <button v-if="!shared" @click="copy">复制行程</button>
    <button v-if="edit" @click="settings = !settings">修改信息</button>
    <button v-if="store.isOwner && !shared" @click="remove">删除行程</button>
  </div>
  <TripForm v-if="settings && edit" :initial="trip" label="保存修改" @save="saveTrip" />
  <div class="cols">
    <DayList :days="days" :edit="edit" :trip="trip" @add="d => draft = { day: d, currency: trip.currency }" @edit="a => draft = { ...a }" />
    <aside class="no-print">
      <ActivityForm v-if="draft && edit" :key="draft.id ?? 'new' + draft.day" :initial="draft" :point="picked" :days="days" @save="save" @cancel="draft = null; picked = null" />
      <MapView :acts="acts" @pick="p => draft && (picked = p)" />
      <SharePanel v-if="!shared" />
    </aside>
  </div>
</template>
