<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import PhotoPicker from '../components/PhotoPicker.vue'
import SaveBar from '../components/SaveBar.vue'
import { clearDoc, docs, move, moveTo, photos, thumbUrl, toast, uid } from '../store'

const currentId = ref(docs.albums[0]?.id ?? '')
const album = computed(() => docs.albums.find((a) => a.id === currentId.value))
watch(() => docs.albums.length, () => { if (!album.value) currentId.value = docs.albums[0]?.id ?? '' })
const picking = ref(false)

// ---- 批量选择 ----
const selected = ref(new Set<string>())
watch(currentId, () => selected.value.clear())
const count = computed(() => selected.value.size)
const allOn = computed(() => !!album.value?.photos.length && count.value === album.value.photos.length)
function toggle(src: string) {
  const s = selected.value
  if (s.has(src)) s.delete(src)
  else s.add(src)
}
function toggleAll() {
  const a = album.value
  if (!a) return
  if (allOn.value) selected.value.clear()
  else a.photos.forEach((p) => selected.value.add(p.src))
}
const chosen = () => album.value!.photos.filter((p) => selected.value.has(p.src))

const batchCaption = ref('')
const batchDate = ref('')
const targetId = ref('')
const otherAlbums = computed(() => docs.albums.filter((a) => a.id !== currentId.value))

/** {n} = 在选中照片里的序号(从 1 开始),{date} = 这张照片自己的日期 */
function applyCaption(clear = false) {
  chosen().forEach((p, i) => {
    p.caption = clear ? '' : batchCaption.value.replace(/\{n\}/g, String(i + 1)).replace(/\{date\}/g, p.date)
  })
  toast(clear ? `已清空 ${count.value} 张的说明` : `已设置 ${count.value} 张的说明(还需保存)`)
}
function applyDate() {
  if (!batchDate.value) return
  chosen().forEach((p) => { p.date = batchDate.value })
  toast(`已设置 ${count.value} 张的日期(还需保存)`)
}
function resetDates() {
  let n = 0
  chosen().forEach((p) => { const t = photos[p.src]?.takenAt; if (t) { p.date = t; n++ } })
  toast(n ? `已把 ${n} 张恢复为拍摄日期(还需保存)` : '这些照片没有拍摄日期可恢复', n ? 'ok' : 'err')
}
function removeSelected() {
  const a = album.value!
  if (!confirm(`把选中的 ${count.value} 张移出相册?(照片本身不会删除)`)) return
  a.photos = a.photos.filter((p) => !selected.value.has(p.src))
  if (!a.photos.some((p) => p.src === a.cover)) a.cover = a.photos[0]?.src ?? ''
  selected.value.clear()
}
function moveSelected() {
  const from = album.value!
  const to = docs.albums.find((a) => a.id === targetId.value)
  if (!to) return
  const items = chosen()
  const have = new Set(to.photos.map((p) => p.src))
  to.photos.push(...items.filter((p) => !have.has(p.src)).map((p) => ({ ...p })))
  if (!to.cover) to.cover = to.photos[0]?.src ?? ''
  from.photos = from.photos.filter((p) => !selected.value.has(p.src))
  if (!from.photos.some((p) => p.src === from.cover)) from.cover = from.photos[0]?.src ?? ''
  selected.value.clear()
  toast(`已移动 ${items.length} 张到“${to.title}”(还需保存)`)
  targetId.value = ''
}
/** 在序号框里输入数字:把这一项移到第 N 位;输入不合法就还原 */
function setPos(list: unknown[], from: number, e: Event) {
  const el = e.target as HTMLInputElement
  const n = Math.round(Number(el.value))
  if (Number.isFinite(n) && n >= 1) moveTo(list, from, n - 1)
  el.value = String(list.length ? Math.min(Math.max(1, Number.isFinite(n) ? n : from + 1), list.length) : 1)
}
/** 把选中的照片(保持它们原有的先后顺序)整体移到第 N 位 */
const batchPos = ref<number | null>(null)
function moveSelectedTo() {
  const a = album.value!
  const n = Math.round(Number(batchPos.value))
  if (!Number.isFinite(n) || n < 1) return
  const rest = a.photos.filter((p) => !selected.value.has(p.src))
  const group = a.photos.filter((p) => selected.value.has(p.src))
  const at = Math.min(n - 1, rest.length)
  a.photos = [...rest.slice(0, at), ...group, ...rest.slice(at)]
  toast(`已把选中的 ${group.length} 张移到第 ${at + 1} 位起(还需保存)`)
}
function sortByDate(dir: 1 | -1) {
  album.value!.photos.sort((a, b) => dir * a.date.localeCompare(b.date))
}

function addAlbum() {
  const id = uid('album')
  docs.albums.push({ id, title: '新相册', desc: '', cover: '', photos: [] })
  currentId.value = id
}
function removeAlbum() {
  const a = album.value
  if (!a || !confirm(`删除相册“${a.title}”?(照片本身不会删除)`)) return
  docs.albums.splice(docs.albums.indexOf(a), 1)
}
function addPhotos(ids: string[]) {
  const a = album.value
  if (!a) return
  for (const id of ids) a.photos.push({ src: id, caption: '', date: photos[id]?.takenAt ?? '' })
  if (!a.cover) a.cover = a.photos[0]?.src ?? ''
  picking.value = false
}
function removePhoto(i: number) {
  const a = album.value!
  const [gone] = a.photos.splice(i, 1)
  selected.value.delete(gone.src)
  if (a.cover === gone.src) a.cover = a.photos[0]?.src ?? ''
}
</script>

<template>
  <section class="split">
    <aside class="side">
      <div v-for="(a, i) in docs.albums" :key="a.id" class="row" :class="{ on: a.id === currentId }" role="button" tabindex="0" @click="currentId = a.id" @keydown.enter.self="currentId = a.id">
        <span class="t">{{ a.title || '(未命名)' }}</span>
        <small>{{ a.photos.length }} 张</small>
        <span class="mv" @click.stop>
          <input class="pos" type="number" min="1" :max="docs.albums.length" :value="i + 1" aria-label="相册顺序" title="输入数字,回车移到该位置" @change="setPos(docs.albums, i, $event)" @keydown.enter="($event.target as HTMLInputElement).blur()" />
          <i role="button" aria-label="上移" @click.stop="move(docs.albums, i, -1)">↑</i>
          <i role="button" aria-label="下移" @click.stop="move(docs.albums, i, 1)">↓</i>
        </span>
      </div>
      <button class="btn ghost wide" @click="addAlbum">+ 新建相册</button>
    </aside>

    <div class="editor">
      <template v-if="album">
        <div class="grid2">
          <label>相册名<input v-model="album.title" maxlength="30" /></label>
          <label>一句话介绍<input v-model="album.desc" maxlength="120" /></label>
        </div>
        <div class="bar">
          <h3>照片 <small>{{ album.photos.length }}</small></h3>
          <button class="btn" @click="picking = true">+ 添加照片</button>
          <button class="btn ghost danger" @click="removeAlbum">删除此相册</button>
        </div>

        <div v-if="album.photos.length" class="batch" :class="{ active: count }">
          <div class="batch-head">
            <label class="check"><input type="checkbox" :checked="allOn" @change="toggleAll" />{{ count ? `已选 ${count} 张` : '全选' }}</label>
            <span class="sp"></span>
            <button class="btn ghost sm" title="按各自的日期从新到旧排列" @click="sortByDate(-1)">日期 新→旧</button>
            <button class="btn ghost sm" title="按各自的日期从旧到新排列" @click="sortByDate(1)">日期 旧→新</button>
          </div>
          <div v-if="count" class="batch-body">
            <div class="brow">
              <input v-model="batchCaption" placeholder="说明,可用 {n} 序号、{date} 日期,例如:周日 · {n}" maxlength="80" />
              <button class="btn sm" @click="applyCaption()">设置说明</button>
              <button class="btn ghost sm" @click="applyCaption(true)">清空说明</button>
            </div>
            <div class="brow">
              <input v-model="batchDate" type="date" />
              <button class="btn sm" :disabled="!batchDate" @click="applyDate">设置日期</button>
              <button class="btn ghost sm" title="把日期恢复成照片 EXIF 里的拍摄日期" @click="resetDates">恢复拍摄日期</button>
            </div>
            <div class="brow">
              <input v-model.number="batchPos" type="number" min="1" :max="album.photos.length" placeholder="把选中的整体移到第几位(输入序号)" @keydown.enter="moveSelectedTo" />
              <button class="btn sm" :disabled="!batchPos" @click="moveSelectedTo">移到该位置</button>
            </div>
            <div class="brow">
              <select v-model="targetId" :disabled="!otherAlbums.length">
                <option value="">{{ otherAlbums.length ? '移动到其他相册…' : '没有其他相册' }}</option>
                <option v-for="o in otherAlbums" :key="o.id" :value="o.id">{{ o.title || '(未命名)' }}</option>
              </select>
              <button class="btn sm" :disabled="!targetId" @click="moveSelected">移动</button>
              <button class="btn ghost sm danger" @click="removeSelected">移出相册</button>
            </div>
          </div>
        </div>

        <p v-if="!album.photos.length" class="hint">这个相册还是空的。</p>
        <ul class="items">
          <li v-for="(p, i) in album.photos" :key="p.src" class="item" :class="{ sel: selected.has(p.src) }">
            <label class="thumbsel" :aria-label="`选择第 ${i + 1} 张`">
              <img :src="thumbUrl(p.src)" alt="" />
              <input type="checkbox" :checked="selected.has(p.src)" @change="toggle(p.src)" />
            </label>
            <div class="fields">
              <input v-model="p.caption" placeholder="照片说明" maxlength="80" />
              <div class="inline">
                <input v-model="p.date" type="date" />
                <label class="check"><input type="radio" :checked="album.cover === p.src" @change="album.cover = p.src" />封面</label>
              </div>
            </div>
            <div class="ops">
              <input class="pos" type="number" min="1" :max="album.photos.length" :value="i + 1" aria-label="顺序" title="输入数字,回车移到该位置" @change="setPos(album.photos, i, $event)" @keydown.enter="($event.target as HTMLInputElement).blur()" />
              <button aria-label="前移" @click="move(album.photos, i, -1)">←</button>
              <button aria-label="后移" @click="move(album.photos, i, 1)">→</button>
              <button class="danger" aria-label="移出相册" @click="removePhoto(i)">×</button>
            </div>
          </li>
        </ul>
      </template>
      <p v-else class="hint">没有相册,点左边“新建相册”开始。</p>
    </div>

    <PhotoPicker v-if="picking && album" :exclude="album.photos.map((p) => p.src)" title="添加到相册" @pick="addPhotos" @close="picking = false" />
    <SaveBar :keys="['albums']" :clearable="() => clearDoc('albums')" />
  </section>
</template>
