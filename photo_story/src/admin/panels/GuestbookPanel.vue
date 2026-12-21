<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { api, type GuestItem } from '../api'
import { toast } from '../store'

const emit = defineEmits<{ (e: 'pending', n: number): void }>()
const items = ref<GuestItem[]>([])
const loading = ref(true)
const pending = computed(() => items.value.filter((m) => m.status === 'pending'))
const published = computed(() => items.value.filter((m) => m.status === 'published'))
const when = (iso: string) => new Date(iso).toLocaleString('zh-CN', { hour12: false }).slice(0, 16)

async function load() {
  loading.value = true
  try {
    items.value = (await api<{ messages: GuestItem[] }>('GET', '/api/admin/guestbook')).messages
    emit('pending', pending.value.length)
  } catch (e) {
    toast((e as Error).message, 'err')
  } finally {
    loading.value = false
  }
}
async function act(m: GuestItem, action: 'approve' | 'unpublish' | 'delete') {
  if (action === 'delete' && !confirm(`删除 ${m.name} 的留言?`)) return
  try {
    if (action === 'delete') await api('DELETE', `/api/admin/guestbook/${m.id}`)
    else await api('POST', `/api/admin/guestbook/${m.id}`, { action })
    await load()
  } catch (e) {
    toast((e as Error).message, 'err')
  }
}
onMounted(load)
</script>

<template>
  <section>
    <div class="bar">
      <h2 class="sub">待审核 <small>{{ pending.length }}</small></h2>
      <button class="btn ghost" :disabled="loading" @click="load">刷新</button>
    </div>
    <p v-if="!pending.length" class="hint">{{ loading ? '加载中…' : '没有待审核的留言。' }}</p>
    <ul class="msgs">
      <li v-for="m in pending" :key="m.id">
        <header><b>{{ m.name }}</b><time>{{ when(m.createdAt) }}</time></header>
        <p>{{ m.text }}</p>
        <div class="acts">
          <button class="btn primary" @click="act(m, 'approve')">通过并显示</button>
          <button class="btn ghost danger" @click="act(m, 'delete')">删除</button>
        </div>
      </li>
    </ul>

    <h2 class="sub">已显示 <small>{{ published.length }}</small></h2>
    <p v-if="!published.length" class="hint">还没有已显示的留言。</p>
    <ul class="msgs">
      <li v-for="m in published" :key="m.id">
        <header><b>{{ m.name }}</b><time>{{ when(m.createdAt) }}</time></header>
        <p>{{ m.text }}</p>
        <div class="acts">
          <button class="btn ghost" @click="act(m, 'unpublish')">撤回(隐藏)</button>
          <button class="btn ghost danger" @click="act(m, 'delete')">删除</button>
        </div>
      </li>
    </ul>
  </section>
</template>
