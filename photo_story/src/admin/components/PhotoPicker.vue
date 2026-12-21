<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { photoIds, photos, thumbUrl, today, uploadDay } from '../store'

const props = defineProps<{ exclude?: string[]; title?: string }>()
const emit = defineEmits<{ (e: 'pick', ids: string[]): void; (e: 'close'): void }>()

const picked = ref<string[]>([])
const toggle = (id: string) => {
  const i = picked.value.indexOf(id)
  if (i >= 0) picked.value.splice(i, 1)
  else picked.value.push(id)
}

// ---- 筛选:按上传时间 / 拍摄日期的范围 ----
const basis = ref<'upload' | 'taken'>('upload')
const from = ref('')
const to = ref('')
const dayOf = (id: string) => (basis.value === 'upload' ? uploadDay(id) : photos[id]?.takenAt ?? '')

const addDays = (n: number) => {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const presets = [
  { label: '今天', set: () => { from.value = to.value = today() } },
  { label: '昨天', set: () => { from.value = to.value = addDays(-1) } },
  { label: '最近 7 天', set: () => { from.value = addDays(-6); to.value = today() } },
  { label: '最近 30 天', set: () => { from.value = addDays(-29); to.value = today() } },
  { label: '本月', set: () => { from.value = today().slice(0, 8) + '01'; to.value = today() } },
  { label: '全部', set: () => { from.value = to.value = '' } },
]
const filtered = computed(() => {
  const ids = photoIds.value.filter((id) => !props.exclude?.includes(id))
  const hasRange = from.value || to.value
  const out = hasRange
    ? ids.filter((id) => {
        const d = dayOf(id)
        return d && (!from.value || d >= from.value) && (!to.value || d <= to.value)
      })
    : ids
  // 按当前依据倒序:最新的在前面
  return [...out].sort((a, b) => dayOf(b).localeCompare(dayOf(a)) || (photos[b]?.uploadedAt ?? '').localeCompare(photos[a]?.uploadedAt ?? '') || b.localeCompare(a))
})
const totalAvailable = computed(() => photoIds.value.filter((id) => !props.exclude?.includes(id)).length)

// 全选/取消全选只作用于“当前筛选出来的”,已选的其他照片不受影响
const allOn = computed(() => filtered.value.length > 0 && filtered.value.every((id) => picked.value.includes(id)))
function toggleAll() {
  if (allOn.value) picked.value = picked.value.filter((id) => !filtered.value.includes(id))
  else picked.value.push(...filtered.value.filter((id) => !picked.value.includes(id)))
}

const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') emit('close') }
onMounted(() => window.addEventListener('keydown', onKey))
onUnmounted(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="modal" role="dialog" aria-modal="true" @click.self="emit('close')">
    <div class="sheet">
      <header>
        <h3>{{ title ?? '从照片库选择' }}</h3>
        <button v-if="filtered.length" class="btn ghost" @click="toggleAll">{{ allOn ? '取消全选' : '全选' }}({{ filtered.length }})</button>
        <button class="btn ghost" @click="emit('close')">取消</button>
      </header>

      <div v-if="totalAvailable" class="filters">
        <div class="frow">
          <select v-model="basis" aria-label="按什么时间筛选">
            <option value="upload">上传时间</option>
            <option value="taken">拍摄日期</option>
          </select>
          <input v-model="from" type="date" :max="to || undefined" aria-label="开始日期" />
          <span>至</span>
          <input v-model="to" type="date" :min="from || undefined" aria-label="结束日期" />
        </div>
        <div class="presets">
          <button v-for="p in presets" :key="p.label" class="chipbtn" @click="p.set()">{{ p.label }}</button>
        </div>
      </div>

      <div class="pick-scroll">
        <p v-if="!totalAvailable" class="hint">没有可选的照片。先到“照片库”上传。</p>
        <p v-else-if="!filtered.length" class="hint">这个时间范围内没有照片。<button class="linkbtn" @click="presets[5].set()">清除筛选</button></p>
        <div class="pick-grid">
          <button v-for="id in filtered" :key="id" class="pick" :class="{ on: picked.includes(id) }" @click="toggle(id)">
            <img :src="thumbUrl(id)" alt="" loading="lazy" />
            <span class="tick">{{ picked.indexOf(id) + 1 || '' }}</span>
            <small>{{ dayOf(id) }}</small>
          </button>
        </div>
      </div>

      <footer>
        <span class="hint">已选 {{ picked.length }} 张<template v-if="from || to">(当前筛选出 {{ filtered.length }} / {{ totalAvailable }} 张)</template>,按点击顺序添加</span>
        <button class="btn primary" :disabled="!picked.length" @click="emit('pick', picked)">添加</button>
      </footer>
    </div>
  </div>
</template>
