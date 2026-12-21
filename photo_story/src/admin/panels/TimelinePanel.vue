<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import SaveBar from '../components/SaveBar.vue'
import { clearDoc, docs, thumbUrl, toast, today, uid } from '../store'

const MAX_PHOTOS = 200 // 和服务端 MAX_ENTRY_PHOTOS 一致

// 列表按日期倒序显示,但数据本身顺序不重要(前台会自己排序)
const sorted = computed(() => [...docs.timeline].sort((a, b) => b.date.localeCompare(a.date)))
const currentId = ref(sorted.value[0]?.id ?? '')
const entry = computed(() => docs.timeline.find((t) => t.id === currentId.value))
watch(() => docs.timeline.length, () => { if (!entry.value) currentId.value = sorted.value[0]?.id ?? '' })
const picking = ref(false)

// 标签:输入框里用逗号分隔,失焦时整理成数组
const tagText = ref('')
watch(entry, (e) => { tagText.value = e ? e.tags.join('、') : '' }, { immediate: true })
function commitTags() {
  if (entry.value) entry.value.tags = tagText.value.split(/[,，、\s]+/).map((s) => s.trim()).filter(Boolean).slice(0, 10)
  tagText.value = entry.value?.tags.join('、') ?? ''
}

function add() {
  const date = today()
  const id = uid('t-' + date)
  docs.timeline.push({ id, date, title: '', text: '', location: '', tags: [], photos: [] })
  currentId.value = id
}
function remove() {
  const e = entry.value
  if (!e || !confirm(`删除这条记录“${e.title || e.date}”?`)) return
  docs.timeline.splice(docs.timeline.indexOf(e), 1)
}
function addPhotos(ids: string[]) {
  const e = entry.value
  if (e) {
    const room = Math.max(0, MAX_PHOTOS - e.photos.length)
    e.photos.push(...ids.slice(0, room))
    if (ids.length > room) toast(`一条记录最多 ${MAX_PHOTOS} 张照片,有 ${ids.length - room} 张没加进去`, 'err')
  }
  picking.value = false
}
</script>

<template>
  <section class="split">
    <aside class="side">
      <button class="btn wide" @click="add">+ 新增一条记录</button>
      <button v-for="t in sorted" :key="t.id" class="row" :class="{ on: t.id === currentId }" @click="currentId = t.id">
        <small class="d">{{ t.date || '无日期' }}</small>
        <span class="t">{{ t.title || '(无标题)' }}</span>
      </button>
    </aside>

    <div class="editor">
      <template v-if="entry">
        <div class="grid2">
          <label>日期<input v-model="entry.date" type="date" required /></label>
          <label>标题<input v-model="entry.title" maxlength="60" /></label>
          <label>地点<input v-model="entry.location" maxlength="60" placeholder="例如:青岛 · 燕儿岛" /></label>
          <label>标签<input v-model="tagText" placeholder="用顿号或逗号分隔" @blur="commitTags" @keydown.enter.prevent="commitTags" /></label>
        </div>
        <label>正文<textarea v-model="entry.text" rows="6" maxlength="2000" /></label>
        <div class="bar">
          <h3>照片 <small>{{ entry.photos.length }} / {{ MAX_PHOTOS }}</small></h3>
          <button class="btn" @click="picking = true">+ 添加照片</button>
          <button class="btn ghost danger" @click="remove">删除这条记录</button>
        </div>
        <div class="chips">
          <figure v-for="(id, i) in entry.photos" :key="id + i" class="chip">
            <img :src="thumbUrl(id)" alt="" />
            <button aria-label="移除" @click="entry.photos.splice(i, 1)">×</button>
          </figure>
          <p v-if="!entry.photos.length" class="hint">没有配图。</p>
        </div>
      </template>
      <p v-else class="hint">还没有记录,点左边“新增”。</p>
    </div>

    <PhotoPicker v-if="picking && entry" :exclude="entry.photos" title="添加到这条记录" @pick="addPhotos" @close="picking = false" />
    <SaveBar :keys="['timeline']" :clearable="() => clearDoc('timeline')" />
  </section>
</template>
