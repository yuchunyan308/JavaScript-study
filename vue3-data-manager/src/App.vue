<script setup>
import { ref, onMounted } from 'vue'
import { useUserStore } from '@/stores/userStore'
import SearchToolbar from '@/components/SearchToolbar.vue'
import DataTable from '@/components/DataTable.vue'
import PaginationBar from '@/components/PaginationBar.vue'
import RecordModal from '@/components/RecordModal.vue'
import ConfirmModal from '@/components/ConfirmModal.vue'

const store = useUserStore()

const formModalVisible = ref(false)
const currentEditRow = ref(null)

const confirmVisible = ref(false)
const confirmTitle = ref('')
const confirmMessage = ref('')
const pendingDeleteIds = ref([])

onMounted(() => {
  store.loadData()
})

const handleOpenCreate = () => {
  currentEditRow.value = null
  formModalVisible.value = true
}

const handleOpenEdit = (row) => {
  currentEditRow.value = { ...row }
  formModalVisible.value = true
}

const handleSingleDelete = (row) => {
  pendingDeleteIds.value = [row.id]
  confirmTitle.value = '删除成员确认'
  confirmMessage.value = `确定要删除成员「${row.name}」吗？删除后数据将无法恢复。`
  confirmVisible.value = true
}

const handleBatchDelete = () => {
  const count = store.selectedIds.length
  if (count === 0) return
  pendingDeleteIds.value = [...store.selectedIds]
  confirmTitle.value = '批量删除确认'
  confirmMessage.value = `确定要删除选中的 ${count} 条成员记录吗？此操作不可撤销。`
  confirmVisible.value = true
}

const executeDelete = async () => {
  await store.removeRecords(pendingDeleteIds.value)
  confirmVisible.value = false
  pendingDeleteIds.value = []
}
</script>

<template>
  <div class="min-h-screen py-8 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto space-y-5">
    <header>
      <h1 class="text-2xl font-bold text-slate-900">团队成员数据管理</h1>
      <p class="text-sm text-slate-500 mt-1">基于 Vue 3 + Pinia + Tailwind CSS 构建的纯 JavaScript 数据管理模块</p>
    </header>

    <SearchToolbar
      @open-create="handleOpenCreate"
      @batch-delete="handleBatchDelete"
    />

    <DataTable
      @edit-row="handleOpenEdit"
      @delete-row="handleSingleDelete"
    />

    <PaginationBar />

    <RecordModal
      :visible="formModalVisible"
      :edit-data="currentEditRow"
      @close="formModalVisible = false"
    />

    <ConfirmModal
      :visible="confirmVisible"
      :title="confirmTitle"
      :message="confirmMessage"
      :loading="store.submitting"
      @confirm="executeDelete"
      @cancel="confirmVisible = false"
    />
  </div>
</template>
