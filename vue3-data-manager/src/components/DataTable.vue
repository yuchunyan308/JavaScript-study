<script setup>
import { useUserStore } from '@/stores/userStore'

const emit = defineEmits(['edit-row', 'delete-row'])
const store = useUserStore()

const columns = [
  { key: 'id', label: 'ID', sortable: true },
  { key: 'name', label: '姓名', sortable: true },
  { key: 'email', label: '邮箱', sortable: false },
  { key: 'phone', label: '手机号', sortable: false },
  { key: 'role', label: '角色', sortable: true },
  { key: 'status', label: '状态', sortable: true },
  { key: 'createdAt', label: '创建日期', sortable: true }
]
</script>

<template>
  <div class="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
    <!-- 状态 1：错误状态 -->
    <div v-if="store.error" class="py-16 px-4 text-center">
      <div class="inline-flex items-center justify-center w-12 h-12 rounded-full bg-rose-100 text-rose-600 mb-3">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      </div>
      <h3 class="text-base font-semibold text-slate-800">数据加载失败</h3>
      <p class="text-sm text-slate-500 mt-1 mb-4">{{ store.error }}</p>
      <button
        type="button"
        @click="store.loadData(false)"
        class="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700"
      >
        重新加载
      </button>
    </div>

    <!-- 状态 2：加载状态 -->
    <div v-else-if="store.loading" class="p-6 space-y-4">
      <div class="flex items-center justify-center py-8 text-indigo-600 gap-2">
        <svg class="animate-spin h-5 w-5" fill="none" viewBox="0 0 24 24">
          <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="4"></circle>
          <path class="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"></path>
        </svg>
        <span class="text-sm font-medium">正在加载数据，请稍候...</span>
      </div>
      <div v-for="i in 5" :key="i" class="h-10 bg-slate-100 rounded animate-pulse"></div>
    </div>

    <!-- 状态 3：空状态 -->
    <div v-else-if="store.list.length === 0" class="py-16 px-4 text-center">
      <div class="inline-flex items-center justify-center w-12 h-12 rounded-full bg-slate-100 text-slate-400 mb-3">
        <svg class="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
        </svg>
      </div>
      <h3 class="text-base font-semibold text-slate-800">暂无匹配记录</h3>
      <p class="text-sm text-slate-500 mt-1">当前列表为空，您可以尝试清除搜索条件或新增一条记录。</p>
    </div>

    <!-- 状态 4：正常数据表格 -->
    <div v-else class="overflow-x-auto">
      <table class="w-full text-left border-collapse">
        <thead>
          <tr class="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600 uppercase tracking-wider">
            <th class="py-3.5 px-4 w-10">
              <input
                type="checkbox"
                :checked="store.isAllSelected"
                @change="store.toggleSelectAll"
                class="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
            </th>
            <th
              v-for="col in columns"
              :key="col.key"
              @click="col.sortable && store.toggleSort(col.key)"
              :class="[
                'py-3.5 px-4 select-none',
                col.sortable ? 'cursor-pointer hover:bg-slate-100 transition-colors' : ''
              ]"
            >
              <div class="flex items-center gap-1">
                <span>{{ col.label }}</span>
                <span v-if="col.sortable" class="inline-flex flex-col text-[10px] leading-none">
                  <span :class="store.queryParams.sortBy === col.key && store.queryParams.sortOrder === 'asc' ? 'text-indigo-600 font-bold' : 'text-slate-300'">▲</span>
                  <span :class="store.queryParams.sortBy === col.key && store.queryParams.sortOrder === 'desc' ? 'text-indigo-600 font-bold' : 'text-slate-300'">▼</span>
                </span>
              </div>
            </th>
            <th class="py-3.5 px-4 text-right">操作</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-200 text-sm">
          <tr
            v-for="row in store.list"
            :key="row.id"
            :class="[
              'hover:bg-slate-50 transition-colors',
              store.selectedIds.includes(row.id) ? 'bg-indigo-50/40' : ''
            ]"
          >
            <td class="py-3.5 px-4">
              <input
                type="checkbox"
                :checked="store.selectedIds.includes(row.id)"
                @change="store.toggleSelectRow(row.id)"
                class="w-4 h-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
              />
            </td>
            <td class="py-3.5 px-4 font-mono text-slate-500">#{{ row.id }}</td>
            <td class="py-3.5 px-4 font-medium text-slate-900">{{ row.name }}</td>
            <td class="py-3.5 px-4 text-slate-600">{{ row.email }}</td>
            <td class="py-3.5 px-4 text-slate-600">{{ row.phone }}</td>
            <td class="py-3.5 px-4">
              <span class="px-2.5 py-1 text-xs font-medium rounded-md bg-slate-100 text-slate-700">
                {{ row.role }}
              </span>
            </td>
            <td class="py-3.5 px-4">
              <span
                :class="[
                  'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium',
                  row.status === 'active'
                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                ]"
              >
                <span :class="['w-1.5 h-1.5 rounded-full', row.status === 'active' ? 'bg-emerald-500' : 'bg-slate-400']"></span>
                {{ row.status === 'active' ? '启用' : '停用' }}
              </span>
            </td>
            <td class="py-3.5 px-4 text-slate-500">{{ row.createdAt }}</td>
            <td class="py-3.5 px-4 text-right space-x-2 whitespace-nowrap">
              <button
                type="button"
                @click="emit('edit-row', row)"
                class="text-indigo-600 hover:text-indigo-900 font-medium text-xs px-2 py-1 rounded hover:bg-indigo-50 transition-colors"
              >
                编辑
              </button>
              <button
                type="button"
                @click="emit('delete-row', row)"
                class="text-rose-600 hover:text-rose-900 font-medium text-xs px-2 py-1 rounded hover:bg-rose-50 transition-colors"
              >
                删除
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
