// 初始模拟数据库
let mockDatabase = Array.from({ length: 28 }, (_, index) => {
  const id = index + 1
  const roles = ['管理员', '开发工程师', '产品经理', '设计师', '运营专员']
  const statuses = ['active', 'inactive']
  return {
    id,
    name: `成员_${String(id).padStart(2, '0')}`,
    email: `user${id}@example.com`,
    phone: `138${String(10000000 + id * 12345).slice(0, 8)}`,
    role: roles[id % roles.length],
    status: statuses[id % 4 === 0 ? 1 : 0],
    createdAt: new Date(Date.now() - id * 86400000).toISOString().split('T')[0]
  }
})

// 模拟网络延迟
const delay = (ms = 400) => new Promise((resolve) => setTimeout(resolve, ms))

export const api = {
  /**
   * 获取分页列表数据
   */
  async fetchList({ page = 1, pageSize = 10, keyword = '', sortBy = 'id', sortOrder = 'desc', simulateError = false }) {
    await delay(450)

    if (simulateError) {
      throw new Error('服务器连接超时，请检查网络后重试 (503 Service Unavailable)')
    }

    let result = [...mockDatabase]

    // 1. 搜索过滤（支持姓名、邮箱、手机号、角色）
    if (keyword.trim()) {
      const kw = keyword.trim().toLowerCase()
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(kw) ||
          item.email.toLowerCase().includes(kw) ||
          item.phone.includes(kw) ||
          item.role.toLowerCase().includes(kw)
      )
    }

    // 2. 排序
    if (sortBy) {
      result.sort((a, b) => {
        let valA = a[sortBy]
        let valB = b[sortBy]
        if (typeof valA === 'string') {
          valA = valA.localeCompare(valB)
          return sortOrder === 'asc' ? valA : -valA
        }
        return sortOrder === 'asc' ? valA - valB : valB - valA
      })
    }

    // 3. 分页计算
    const total = result.length
    const start = (page - 1) * pageSize
    const list = result.slice(start, start + pageSize)

    return {
      list,
      total,
      page,
      pageSize
    }
  },

  /**
   * 新增记录
   */
  async createRecord(payload) {
    await delay(350)
    const maxId = mockDatabase.reduce((max, item) => Math.max(max, item.id), 0)
    const newRecord = {
      ...payload,
      id: maxId + 1,
      createdAt: new Date().toISOString().split('T')[0]
    }
    mockDatabase.unshift(newRecord)
    return newRecord
  },

  /**
   * 更新记录
   */
  async updateRecord(id, payload) {
    await delay(350)
    const index = mockDatabase.findIndex((item) => item.id === id)
    if (index === -1) throw new Error('记录不存在或已被删除')
    mockDatabase[index] = { ...mockDatabase[index], ...payload }
    return mockDatabase[index]
  },

  /**
   * 删除单条或批量删除记录
   */
  async deleteRecords(ids) {
    await delay(350)
    const idSet = new Set(ids)
    mockDatabase = mockDatabase.filter((item) => !idSet.has(item.id))
    return true
  }
}
