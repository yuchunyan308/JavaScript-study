<script setup>
import { ref } from 'vue'
import { useUserStore } from '@/stores/userStore'

const emit = defineEmits(['open-create', 'batch-delete'])
const store = useUserStore()
const searchInput = ref(store.queryParams.keyword)

const handleSearch = () => {
  store.setSearch(searchInput.value)
}

const handleReset = () => {
  searchInput.value = ''
  store.setSearch('')
}
</script>

<template>
  <div class="bg-white p-4 rounded-xl shadow-sm border border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
    <!-- 左侧：搜索表单 -->
    <div class="flex flex-wrap items-center gap-2 flex-1">
      <div class="relative flex-1 max-w-xs">
        <input
          v-model="searchInput"
          type="text"
          placeholder="搜索姓名、邮箱、手机号或角色..."
          class="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500"
          @keyup.enter="handleSearch"
        />
        <svg class="w-4 h-4 text-slate-400 absolute left-3 top-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
        </svg>
      </div>

      <button
        type="button"
        @click="handleSearch"
        class="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors"
      >
        搜索
      </button>
      <button
        v-if="searchInput || store.queryParams.keyword"
        type="button"
        @click="handleReset"
        class="px-3 py-2 text-sm font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors"
      >
        重置
      </button>
    </div>

    <!-- 右侧：操作按钮组 -->
    <div class="flex flex-wrap items-center gap-2">
      <button
        type="button"
        @click="store.loadData(true)"
        title="点击模拟接口请求异常"
        class="px-3 py-2 text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100 transition-colors"
      >
        模拟请求异常
      </button>

      <button
        type="button"
        :disabled="!store.hasSelected"
        @click="emit('batch-delete')"
        :class="[
          'px-4 py-2 text-sm font-medium rounded-lg transition-colors flex items-center gap-1.5',
          store.hasSelected
            ? 'bg-rose-600 text-white hover:bg-rose-700 cursor-pointer'
            : 'bg-slate-100 text-slate-400 cursor-not-allowed'
        ]"
      >
        <span>批量删除</span>
        <span v-if="store.hasSelected" class="bg-rose-800 text-white text-xs px-1.5 py-0.5 rounded-full">
          {{ store.selectedIds.length }}
        </span>
      </button>

      <button
        type="button"
        @click="emit('open-create')"
        class="px-4 py-2 text-sm font-medium text-white bg-emerald-600 rounded-lg hover:bg-emerald-700 transition-colors flex items-center gap-1"
      >
        <svg class="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
        </svg>
        <span>新增成员</span>
      </button>
    </div>
  </div>
</template>
