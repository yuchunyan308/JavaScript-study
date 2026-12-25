<script setup>
defineProps({
  visible: { type: Boolean, default: false },
  title: { type: String, default: '确认删除' },
  message: { type: String, default: '此操作不可恢复，是否继续？' },
  loading: { type: Boolean, default: false }
})

const emit = defineEmits(['confirm', 'cancel'])
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 border border-slate-200">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
          </svg>
        </div>
        <div>
          <h3 class="text-base font-semibold text-slate-900">{{ title }}</h3>
          <p class="text-sm text-slate-500 mt-1">{{ message }}</p>
        </div>
      </div>

      <div class="mt-6 flex justify-end gap-3">
        <button
          type="button"
          :disabled="loading"
          @click="emit('cancel')"
          class="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
        >
          取消
        </button>
        <button
          type="button"
          :disabled="loading"
          @click="emit('confirm')"
          class="px-4 py-2 text-sm font-medium text-white bg-rose-600 rounded-lg hover:bg-rose-700 disabled:opacity-50"
        >
          {{ loading ? '删除中...' : '确认删除' }}
        </button>
      </div>
    </div>
  </div>
</template>
