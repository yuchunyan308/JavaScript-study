<script setup>
import { useUserStore } from '@/stores/userStore'

const store = useUserStore()
</script>

<template>
  <div
    v-if="!store.error && store.total > 0"
    class="bg-white px-4 py-3 rounded-xl shadow-sm border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-slate-600"
  >
    <div class="flex items-center gap-3">
      <span>
        共 <strong class="text-slate-900">{{ store.total }}</strong> 条记录，
        第 <strong class="text-slate-900">{{ store.queryParams.page }}</strong> / {{ store.totalPages }} 页
      </span>
      <select
        :value="store.queryParams.pageSize"
        @change="store.setPageSize($event.target.value)"
        class="border border-slate-300 rounded-lg px-2 py-1 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
      >
        <option :value="5">5 条/页</option>
        <option :value="10">10 条/页</option>
        <option :value="20">20 条/页</option>
      </select>
    </div>

    <div class="flex items-center gap-1.5">
      <button
        type="button"
        :disabled="store.queryParams.page <= 1 || store.loading"
        @click="store.setPage(store.queryParams.page - 1)"
        class="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        上一页
      </button>

      <button
        v-for="pageNum in store.totalPages"
        :key="pageNum"
        type="button"
        :disabled="store.loading"
        @click="store.setPage(pageNum)"
        :class="[
          'w-8 h-8 rounded-lg font-medium transition-colors',
          store.queryParams.page === pageNum
            ? 'bg-indigo-600 text-white'
            : 'hover:bg-slate-100 text-slate-700'
        ]"
      >
        {{ pageNum }}
      </button>

      <button
        type="button"
        :disabled="store.queryParams.page >= store.totalPages || store.loading"
        @click="store.setPage(store.queryParams.page + 1)"
        class="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
      >
        下一页
      </button>
    </div>
  </div>
</template>
