<script setup>
import { ref } from 'vue'
import { supabase } from '../lib/supabase'

const emit = defineEmits(['authenticated'])
const mode = ref('signin')
const email = ref('')
const password = ref('')
const displayName = ref('')
const busy = ref(false)
const message = ref('')
const error = ref('')

async function submit() {
  error.value = ''
  message.value = ''
  if (!email.value.trim() || password.value.length < 6) {
    error.value = '请输入邮箱和至少 6 位密码。'
    return
  }
  busy.value = true
  try {
    if (mode.value === 'signup') {
      const { data, error: authError } = await supabase.auth.signUp({
        email: email.value.trim(),
        password: password.value,
        options: { data: { display_name: displayName.value.trim() } },
      })
      if (authError) throw authError
      if (data.session) emit('authenticated', data.session)
      else message.value = '注册成功。请检查邮箱并完成验证，然后回来登录。'
    } else {
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: email.value.trim(),
        password: password.value,
      })
      if (authError) throw authError
      emit('authenticated', data.session)
    }
  } catch (err) {
    error.value = err.message || '操作失败，请重试。'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="auth-page">
    <section class="auth-aside">
      <div class="brand brand-light"><span class="brand-mark">简</span><span>简账</span></div>
      <div class="auth-aside-copy">
        <p class="eyebrow">PERSONAL FINANCE</p>
        <h1>把每一笔收支，<br />都记得清清楚楚。</h1>
        <p>管理账户、规划预算、看懂自己的现金流。你的数据由独立账号保护。</p>
      </div>
      <div class="auth-note"><span class="dot"></span> 私人账本 · 安全隔离 · 数据可备份</div>
    </section>
    <section class="auth-main">
      <div class="auth-card">
        <div class="mobile-brand brand"><span class="brand-mark">简</span><span>简账</span></div>
        <p class="eyebrow">WELCOME BACK</p>
        <h2>{{ mode === 'signin' ? '登录你的账本' : '创建个人账本' }}</h2>
        <p class="muted">{{ mode === 'signin' ? '继续管理你的日常财务。' : '注册后即可开始记录收支。' }}</p>
        <form class="auth-form" @submit.prevent="submit">
          <label v-if="mode === 'signup'">昵称<input v-model="displayName" placeholder="怎么称呼你" maxlength="50" /></label>
          <label>邮箱<input v-model="email" type="email" placeholder="name@example.com" autocomplete="email" required /></label>
          <label>密码<input v-model="password" type="password" placeholder="至少 6 位" autocomplete="current-password" minlength="6" required /></label>
          <p v-if="error" class="form-error">{{ error }}</p>
          <p v-if="message" class="form-success">{{ message }}</p>
          <button class="primary-btn full-btn" :disabled="busy">{{ busy ? '请稍候…' : mode === 'signin' ? '登录' : '注册' }}</button>
        </form>
        <p class="auth-switch">{{ mode === 'signin' ? '还没有账号？' : '已经有账号？' }}
          <button class="text-btn" @click="mode = mode === 'signin' ? 'signup' : 'signin'; error = ''; message = ''">{{ mode === 'signin' ? '立即注册' : '返回登录' }}</button>
        </p>
        <p class="auth-foot">登录即表示你正在使用自己的 Supabase 项目保存数据。</p>
      </div>
    </section>
  </main>
</template>
