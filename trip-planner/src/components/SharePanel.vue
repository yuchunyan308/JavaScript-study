<script setup>
import { computed, ref } from 'vue'
import { useTrips } from '../stores/trips'
import { sb } from '../lib/supabase'
const store = useTrips(), email = ref(''), role = ref('editor')
const link = computed(() => `${location.origin}${location.pathname}#/share/${store.trip.share_token}`)
const invite = () => store.mutate(() => sb.rpc('invite', { p_trip: store.trip.id, p_email: email.value, p_role: role.value }))
const share = on => store.mutate(() => sb.rpc('set_share', { p_trip: store.trip.id, p_on: on }))
const kick = id => store.mutate(() => sb.from('collaborators').delete().match({ trip_id: store.trip.id, user_id: id }))
</script>
<template>
  <div class="card">
    <h2>协作与分享</h2>
    <p v-for="m in store.members" :key="m.user_id">{{ m.users?.email }}（{{ m.role === 'editor' ? '可编辑' : '只读' }}）
      <button v-if="store.isOwner" @click="kick(m.user_id)">移除</button></p>
    <template v-if="store.isOwner">
      <form @submit.prevent="invite">
        <input v-model="email" type="email" placeholder="对方的注册邮箱" required>
        <select v-model="role"><option value="editor">可编辑</option><option value="viewer">只读</option></select>
        <button>邀请</button>
      </form>
      <template v-if="store.trip.share_enabled">
        <input :value="link" readonly @focus="$event.target.select()">
        <button @click="share(false)">关闭分享</button>
      </template>
      <button v-else @click="share(true)">生成分享链接</button>
    </template>
  </div>
</template>
