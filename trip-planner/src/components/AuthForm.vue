<script setup>
import { ref } from 'vue'
import { sb, run } from '../lib/supabase'
import { useTrips } from '../stores/trips'
const store = useTrips(), email = ref(''), password = ref(''), note = ref('')
const go = signup => store.safe(async () => {
  const c = { email: email.value, password: password.value }
  const d = await run(signup ? sb.auth.signUp(c) : sb.auth.signInWithPassword(c))
  if (signup && !d.session) note.value = '请到邮箱完成验证后登录'
})
</script>
<template>
  <form class="card" @submit.prevent="go(false)">
    <h1>登录后规划旅行</h1>
    <input v-model="email" type="email" placeholder="邮箱" required>
    <input v-model="password" type="password" placeholder="密码（至少 6 位）" minlength="6" required>
    <button>登录</button><button type="button" @click="$event.target.form.reportValidity() && go(true)">注册</button>
    <p>{{ note }}</p>
  </form>
</template>
