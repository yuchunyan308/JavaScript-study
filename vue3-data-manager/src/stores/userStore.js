import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import { api } from '@/api/mockApi'

export const useUserStore = defineStore('user', () => {
  // --- 状态定义 ---
  const list = ref([])
  const total = ref(0)
  const loading = ref(false)
  const submitting = ref(false)
  const error = ref(null)

  // 查询与分页参数
  const queryParams = ref({
    page: 1,
    pageSize: 10,
    keyword: '',
    sortBy: 'id',
    sortOrder: 'desc'
  })

  // 多选状态（存储选中的 ID 数组）
  const selectedIds = ref([])

  // --- 计算属性 ---
  const totalPages = computed(() => Math.max(1, Math.ceil(total.value / queryParams.value.pageSize)))
  
  const isAllSelected = computed(() => {
    if (list.value.length === 0) return false
    return list.value.every((item) => selectedIds.value.includes(item.id))
  })

  const hasSelected = computed(() => selectedIds.value.length > 0)

  // --- 核心 Actions ---
  async function loadData(simulateError = false) {
    loading.value = true
    error.value = null
    try {
      const res = await api.fetchList({
        ...queryParams.value,
        simulateError
      })
      list.value = res.list
      total.value = res.total
      selectedIds.value = []
    } catch (err) {
      error.value = err.message || '数据加载失败'
      list.value = []
    } finally {
      loading.value = false
    }
  }

  function setSearch(keyword) {
    queryParams.value.keyword = keyword
    queryParams.value.page = 1
    loadData()
  }

  function toggleSort(field) {
    if (queryParams.value.sortBy === field) {
      queryParams.value.sortOrder = queryParams.value.sortOrder === 'asc' ? 'desc' : 'asc'
    } else {
      queryParams.value.sortBy = field
      queryParams.value.sortOrder = 'asc'
    }
    loadData()
  }

  function setPage(page) {
    if (page < 1 || page > totalPages.value) return
    queryParams.value.page = page
    loadData()
  }

  function setPageSize(size) {
    queryParams.value.pageSize = Number(size)
    queryParams.value.page = 1
    loadData()
  }

  function toggleSelectRow(id) {
    const idx = selectedIds.value.indexOf(id)
    if (idx > -1) {
      selectedIds.value.splice(idx, 1)
    } else {
      selectedIds.value.push(id)
    }
  }

  function toggleSelectAll() {
    if (isAllSelected.value) {
      selectedIds.value = []
    } else {
      selectedIds.value = list.value.map((item) => item.id)
    }
  }

  async function addRecord(formData) {
    submitting.value = true
    try {
      await api.createRecord(formData)
      queryParams.value.page = 1
      await loadData()
    } finally {
      submitting.value = false
    }
  }

  async function editRecord(id, formData) {
    submitting.value = true
    try {
      await api.updateRecord(id, formData)
      await loadData()
    } finally {
      submitting.value = false
    }
  }

  async function removeRecords(ids) {
    submitting.value = true
    try {
      await api.deleteRecords(ids)
      if (list.value.length === ids.length && queryParams.value.page > 1) {
        queryParams.value.page -= 1
      }
      selectedIds.value = []
      await loadData()
    } finally {
      submitting.value = false
    }
  }

  return {
    list,
    total,
    loading,
    submitting,
    error,
    queryParams,
    selectedIds,
    totalPages,
    isAllSelected,
    hasSelected,
    loadData,
    setSearch,
    toggleSort,
    setPage,
    setPageSize,
    toggleSelectRow,
    toggleSelectAll,
    addRecord,
    editRecord,
    removeRecords
  }
})
