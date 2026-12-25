<script setup>
import { reactive } from 'vue'
import { CURRENCIES, parseRates, formatRates } from '../lib/logic'
const props = defineProps({ initial: Object, label: String })
const emit = defineEmits(['save'])
const f = reactive({ title: '', destination: '', start_date: '', end_date: '', budget: 0, currency: 'CNY', ...props.initial, ratesText: formatRates(props.initial?.rates) })
function save() { const { ratesText, ...rest } = f; emit('save', { ...rest, rates: parseRates(ratesText) }) }
</script>
<template>
  <form class="card grid" @submit.prevent="save">
    <label>名称<input v-model="f.title" required></label>
    <label>目的地<input v-model="f.destination" required></label>
    <label>出发<input v-model="f.start_date" type="date" required></label>
    <label>返回<input v-model="f.end_date" type="date" :min="f.start_date" required></label>
    <label>基准币种<select v-model="f.currency"><option v-for="c in CURRENCIES" :key="c">{{ c }}</option></select></label>
    <label>总预算（{{ f.currency }}）<input v-model.number="f.budget" type="number" min="0" step="0.01"></label>
    <label>汇率（1 单位外币 = 多少 {{ f.currency }}）<input v-model="f.ratesText" placeholder="USD=7.2, JPY=0.048"></label>
    <button>{{ label }}</button>
  </form>
</template>
