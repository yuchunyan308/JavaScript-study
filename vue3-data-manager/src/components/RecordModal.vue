<script setup>
import { reactive, watch, computed } from 'vue'
import { useUserStore } from '@/stores/userStore'

const props = defineProps({
  visible: { type: Boolean, default: false },
  editData: { type: Object, default: null }
})

const emit = defineEmits(['close'])
const store = useUserStore()

const isEditMode = computed(() => Boolean(props.editData))

const form = reactive({
  name: '',
  email: '',
  phone: '',
  role: '开发工程师',
  status: 'active'
})

const errors = reactive({
  name: '',
  email: '',
  phone: '',
  role: ''
})

const clearErrors = () => {
  errors.name = ''
  errors.email = ''
  errors.phone = ''
  errors.role = ''
}

watch(
  () => props.visible,
  (val) => {
    if (val) {
      clearErrors()
      if (props.editData) {
        form.name = props.editData.name
        form.email = props.editData.email
        form.phone = props.editData.phone
        form.role = props.editData.role
        form.status = props.editData.status
      } else {
        form.name = ''
        form.email = ''
        form.phone = ''
        form.role = '开发工程师'
        form.status = 'active'
      }
    }
  }
)

const validateField = (field) => {
  if (field === 'name') {
    const val = form.name.trim()
    if (!val) {
      errors.name = '姓名不能为空'
    } else if (val.length < 2 || val.length > 20) {
      errors.name = '姓名长度需在 2 到 20 个字符之间'
    } else {
      errors.name = ''
    }
  }

  if (field === 'email') {
    const val = form.email.trim()
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!val) {
      errors.email = '邮箱不能为空'
    } else if (val.length > 50) {
      errors.email = '邮箱长度不能超过 50 个字符'
    } else if (!emailRegex.test(val)) {
      errors.email = '请输入有效的邮箱格式（如 name@domain.com）'
    } else {
      errors.email = ''
    }
  }

  if (field === 'phone') {
    const val = form.phone.trim()
    const phoneRegex = /^1[3-9]\d{9}$/
    if (!val) {
      errors.phone = '手机号不能为空'
    } else if (!phoneRegex.test(val)) {
      errors.phone = '请输入有效的 11 位中国大陆手机号'
    } else {
      errors.phone = ''
    }
  }

  if (field === 'role') {
    if (!form.role) {
      errors.role = '请选择所属角色'
    } else {
      errors.role = ''
    }
  }
}

const validateAll = () => {
  validateField('name')
  validateField('email')
  validateField('phone')
  validateField('role')
  return !errors.name && !errors.email && !errors.phone && !errors.role
}

const handleSubmit = async () => {
  if (!validateAll()) return

  const payload = {
    name: form.name.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    role: form.role,
    status: form.status
  }

  if (isEditMode.value) {
    await store.editRecord(props.editData.id, payload)
  } else {
    await store.addRecord(payload)
  }
  emit('close')
}
</script>

<template>
  <div v-if="visible" class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-sm p-4">
    <div class="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-slate-200">
      <div class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
        <h3 class="text-lg font-semibold text-slate-900">
          {{ isEditMode ? '编辑成员信息' : '新增成员记录' }}
        </h3>
        <button
          type="button"
          @click="emit('close')"
          class="text-slate-400 hover:text-slate-600 rounded-lg p-1"
        >
          <svg class="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
          </svg>
        </button>
      </div>

      <form @submit.prevent="handleSubmit" class="p-6 space-y-4" novalidate>
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">
            姓名 <span class="text-rose-500">*</span>
          </label>
          <input
            v-model="form.name"
            type="text"
            placeholder="请输入 2-20 位字符"
            @blur="validateField('name')"
            @input="errors.name && validateField('name')"
            :class="[
              'w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2',
              errors.name ? 'border-rose-500 focus:ring-rose-200' : 'border-slate-300 focus:ring-indigo-500'
            ]"
          />
          <p v-if="errors.name" class="mt-1 text-xs text-rose-600">{{ errors.name }}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">
            邮箱 <span class="text-rose-500">*</span>
          </label>
          <input
            v-model="form.email"
            type="email"
            placeholder="例如：zhangsan@company.com"
            @blur="validateField('email')"
            @input="errors.email && validateField('email')"
            :class="[
              'w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2',
              errors.email ? 'border-rose-500 focus:ring-rose-200' : 'border-slate-300 focus:ring-indigo-500'
            ]"
          />
          <p v-if="errors.email" class="mt-1 text-xs text-rose-600">{{ errors.email }}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">
            手机号 <span class="text-rose-500">*</span>
          </label>
          <input
            v-model="form.phone"
            type="tel"
            maxlength="11"
            placeholder="请输入 11 位手机号码"
            @blur="validateField('phone')"
            @input="errors.phone && validateField('phone')"
            :class="[
              'w-full px-3 py-2 text-sm border rounded-lg focus:outline-none focus:ring-2',
              errors.phone ? 'border-rose-500 focus:ring-rose-200' : 'border-slate-300 focus:ring-indigo-500'
            ]"
          />
          <p v-if="errors.phone" class="mt-1 text-xs text-rose-600">{{ errors.phone }}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">
            所属角色 <span class="text-rose-500">*</span>
          </label>
          <select
            v-model="form.role"
            @change="validateField('role')"
            class="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="管理员">管理员</option>
            <option value="开发工程师">开发工程师</option>
            <option value="产品经理">产品经理</option>
            <option value="设计师">设计师</option>
            <option value="运营专员">运营专员</option>
          </select>
          <p v-if="errors.role" class="mt-1 text-xs text-rose-600">{{ errors.role }}</p>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">账号状态</label>
          <div class="flex items-center gap-6 pt-1">
            <label class="inline-flex items-center gap-2 cursor-pointer text-sm">
              <input type="radio" v-model="form.status" value="active" class="text-indigo-600 focus:ring-indigo-500" />
              <span>启用</span>
            </label>
            <label class="inline-flex items-center gap-2 cursor-pointer text-sm">
              <input type="radio" v-model="form.status" value="inactive" class="text-indigo-600 focus:ring-indigo-500" />
              <span>停用</span>
            </label>
          </div>
        </div>

        <div class="pt-4 border-t border-slate-200 flex justify-end gap-3">
          <button
            type="button"
            :disabled="store.submitting"
            @click="emit('close')"
            class="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
          >
            取消
          </button>
          <button
            type="submit"
            :disabled="store.submitting"
            class="px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-2"
          >
            <span v-if="store.submitting" class="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
            <span>{{ store.submitting ? '保存中...' : '确认保存' }}</span>
          </button>
        </div>
      </form>
    </div>
  </div>
</template>
