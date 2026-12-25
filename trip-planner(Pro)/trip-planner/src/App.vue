<script setup>
import { ref, watch } from 'vue'
import { sb, run } from './lib/supabase'
import { useTrips } from './stores/trips'
import AuthForm from './components/AuthForm.vue'
import TripList from './components/TripList.vue'
import TripDetail from './components/TripDetail.vue'
const store = useTrips(), hash = ref(location.hash), ready = ref(false), shared = ref(null)
addEventListener('hashchange', () => hash.value = location.hash)
sb.auth.onAuthStateChange((_, s) => {
  if (store.user?.id !== s?.user?.id) { store.close(); store.list = [] }
  store.user = s?.user ?? null
  ready.value = true
})
watch([hash, () => store.user?.id], async () => {
  const [, kind, id] = hash.value.split('/')
  store.close(); shared.value = null; store.error = ''
  if (kind === 'share') await store.safe(async () => {
    shared.value = await run(sb.rpc('shared_trip', { p_token: id }))
    if (!shared.value) throw new Error('分享链接无效或已关闭')
  })
  else if (store.user) kind === 'trip' ? await store.open(id) : await store.loadList()
})
async function copyShared() {
  await store.safe(async () => { location.hash = '/trip/' + await run(sb.rpc('copy_trip', { p_token: hash.value.split('/')[2] })) })
}
</script>
<template>
  <header class="no-print"><a href="#/">行程本</a><span v-if="store.busy">同步中…</span><button v-if="store.user" @click="sb.auth.signOut()">退出</button></header>
  <main v-if="ready">
    <p v-if="store.error" class="error" role="alert">{{ store.error }} <button @click="store.error = ''">知道了</button></p>
    <template v-if="hash.startsWith('#/share/')">
      <template v-if="shared">
        <button v-if="store.user" class="no-print" @click="copyShared">复制到我的行程</button>
        <p v-else class="no-print"><a href="#/">登录</a>后重新打开链接即可复制。</p>
        <TripDetail :shared="shared" />
      </template>
    </template>
    <AuthForm v-else-if="!store.user" />
    <TripDetail v-else-if="store.trip" :key="store.trip.id" />
    <TripList v-else-if="!hash.startsWith('#/trip/')" />
  </main>
</template>
