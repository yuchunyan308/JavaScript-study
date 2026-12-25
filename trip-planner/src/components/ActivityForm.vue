<script setup>
import { reactive, watch } from 'vue'
import { TYPES, CURRENCIES } from '../lib/logic'
const props = defineProps({ initial: Object, point: Object, days: Array })
const emit = defineEmits(['save', 'cancel'])
const f = reactive({ type: 'sight', title: '', start_time: '', end_time: '', address: '', booked: false, currency: 'CNY', cost: 0, lat: null, lng: null, note: '', ...props.initial })
watch(() => props.point, p => p && Object.assign(f, p))
function submit() {
  const hasPoint = typeof f.lat === 'number' && typeof f.lng === 'number'
  emit('save', { ...f, cost: f.cost || 0, lat: hasPoint ? f.lat : null, lng: hasPoint ? f.lng : null })
}
</script>
<template>
  <form class="card grid" @submit.prevent="submit">
    <label>类型<select v-model="f.type"><option v-for="(v, k) in TYPES" :key="k" :value="k">{{ v }}</option></select></label>
    <label>日期<select v-model="f.day"><option v-for="d in days" :key="d.index" :value="d.index">{{ d.date }}</option></select></label>
    <label>名称<input v-model="f.title" required></label>
    <label>开始<input v-model="f.start_time" type="time"></label>
    <label>结束<input v-model="f.end_time" type="time" :min="f.start_time || undefined"></label>
    <label>费用<input v-model.number="f.cost" type="number" min="0" step="0.01"></label>
    <label>币种<select v-model="f.currency"><option v-for="c in CURRENCIES" :key="c">{{ c }}</option></select></label>
    <label>地址<input v-model="f.address"></label>
    <label>备注<input v-model="f.note"></label>
    <label><input v-model="f.booked" type="checkbox"> 已预订</label>
    <label>纬度<input v-model.number="f.lat" type="number" step="any" min="-90" max="90"></label>
    <label>经度<input v-model.number="f.lng" type="number" step="any" min="-180" max="180"></label>
    <p>点击地图可填入坐标。</p>
    <button>保存</button><button type="button" @click="emit('cancel')">取消</button>
  </form>
</template>
