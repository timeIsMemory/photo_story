<script setup lang="ts">
import { reactive, ref } from 'vue'
import { api } from '../api'
import { newPhotoId, processImage } from '../image'
import { loadAll, me, photoIds, photos, thumbUrl, toast, usageOf } from '../store'

interface Job { key: number; name: string; state: 'wait' | 'work' | 'done' | 'fail'; note: string }
const jobs = reactive<Job[]>([])
const input = ref<HTMLInputElement>()
const over = ref(false)
let seq = 0

async function upload(file: File, job: Job) {
  job.state = 'work'
  job.note = '压缩中…'
  try {
    const p = await processImage(file)
    const id = newPhotoId(p.takenAt)
    job.note = '上传中…'
    for (const size of ['thumb', 'medium', 'full'] as const) {
      await api('PUT', `/api/admin/photos/${id}/${size}`, p[size], { raw: true, contentType: 'image/webp' })
    }
    const res = await api<{ photo: { w: number; h: number; takenAt?: string; up: true } }>('POST', `/api/admin/photos/${id}`, { w: p.w, h: p.h, takenAt: p.takenAt })
    photos[id] = res.photo
    job.state = 'done'
    job.note = p.takenAt
  } catch (e) {
    job.state = 'fail'
    job.note = (e as Error).message
  }
}

async function addFiles(files: FileList | File[]) {
  const list = [...files]
  if (!list.length) return
  const batch = list.map((f) => { const j = reactive<Job>({ key: ++seq, name: f.name, state: 'wait', note: '排队中' }); jobs.unshift(j); return { f, j } })
  // 同时处理 2 张:手机内存有限,太多并发会卡
  let next = 0
  const worker = async () => { while (next < batch.length) { const { f, j } = batch[next++]; await upload(f, j) } }
  await Promise.all([worker(), worker()])
  const ok = batch.filter((b) => b.j.state === 'done').length
  if (ok) toast(`已上传 ${ok} 张`)
}

function onPick(e: Event) {
  const el = e.target as HTMLInputElement
  if (el.files) void addFiles(el.files)
  el.value = ''
}
function onDrop(e: DragEvent) {
  over.value = false
  if (e.dataTransfer?.files) void addFiles(e.dataTransfer.files)
}

async function remove(id: string) {
  const n = usageOf(id)
  const msg = n ? `这张照片在时光轴/相册里被用了 ${n} 次,删除后会一并从那里移除。确定删除?` : '确定删除这张照片?'
  if (!confirm(msg)) return
  try {
    await api('DELETE', `/api/admin/photos/${id}`)
    await loadAll() // 服务器会同步摘掉引用,重新拉一遍保持一致
    toast('已删除')
  } catch (e) {
    toast((e as Error).message, 'err')
  }
}
</script>

<template>
  <section>
    <div class="drop" :class="{ over }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="onDrop">
      <p><b>拖拽照片到这里</b>,或</p>
      <button class="btn primary" @click="input?.click()">选择照片</button>
      <input ref="input" type="file" accept="image/*" multiple hidden @change="onPick" />
      <small>可一次选多张。浏览器会先在本地压缩并去掉位置等隐私信息(EXIF),再上传;拍摄日期会自动读取。</small>
    </div>

    <ul v-if="jobs.length" class="jobs">
      <li v-for="j in jobs.slice(0, 12)" :key="j.key" :class="j.state">
        <span class="name">{{ j.name }}</span>
        <span class="note">{{ j.state === 'done' ? '完成 · ' + j.note : j.note }}</span>
      </li>
    </ul>

    <h2 class="sub">照片库 <small>{{ photoIds.length }}<template v-if="me"> / {{ me.maxPhotos }}</template> 张</small></h2>
    <p v-if="me && photoIds.length >= me.maxPhotos" class="err">照片已达额度上限,不能再上传了。请先删掉一些,或联系管理员提高额度。</p>
    <p v-if="!photoIds.length" class="hint">还没有照片。</p>
    <div class="lib">
      <figure v-for="id in photoIds" :key="id" class="card">
        <img :src="thumbUrl(id)" alt="" loading="lazy" />
        <figcaption>
          <span class="when">{{ photos[id]?.takenAt ?? '—' }}</span>
          <span class="used" :title="'在时光轴/相册里使用的次数'">{{ usageOf(id) ? `用 ${usageOf(id)} 次` : '未使用' }}</span>
          <button class="del" aria-label="删除" @click="remove(id)">删除</button>
        </figcaption>
      </figure>
    </div>
  </section>
</template>
