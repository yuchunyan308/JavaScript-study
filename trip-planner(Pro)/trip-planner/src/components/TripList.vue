<script setup>
import { ref } from 'vue'
import { useTrips } from '../stores/trips'
import TripForm from './TripForm.vue'
import { trashDaysLeft } from '../lib/logic'
const store = useTrips(), n = ref(0)
const purge = id => confirm('永久删除后无法恢复，继续？') && store.purgeNow(id)
async function create(f) { if (await store.create(f)) n.value++ }
</script>
<template>
  <h1>我的行程</h1>
  <p v-if="!store.list.length">还没有行程，在下面创建第一个。</p>
  <a v-for="t in store.list" :key="t.id" class="card trip" :href="'#/trip/' + t.id">
    <b>{{ t.title }}</b><span>{{ t.destination }}，{{ t.start_date }} 至 {{ t.end_date }}</span>
  </a>
  <details v-if="store.trashed.length" class="card"><summary>回收站（{{ store.trashed.length }}）</summary>
    <p v-for="t in store.trashed" :key="t.id">{{ t.title }}　还剩 {{ trashDaysLeft(t.deleted_at) }} 天自动清理　<button @click="store.setTrashed(t.id, false).then(store.loadList)">恢复</button><button @click="purge(t.id)">永久删除</button></p>
  </details>
  <h2>新建行程</h2>
  <TripForm :key="n" label="创建行程" @save="create" />
</template>
