<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import SaveBar from '../components/SaveBar.vue'
import { clearDoc, docs, today, uid } from '../store'

const sorted = computed(() => [...docs.places].sort((a, b) => b.date.localeCompare(a.date)))
const currentId = ref(sorted.value[0]?.id ?? '')
const place = computed(() => docs.places.find((p) => p.id === currentId.value))
watch(() => docs.places.length, () => { if (!place.value) currentId.value = sorted.value[0]?.id ?? '' })
const timelineOptions = computed(() => [...docs.timeline].sort((a, b) => b.date.localeCompare(a.date)))

// ---- 地图选点:点一下地图就把坐标填进去(底图是高德,坐标系和前台地图一致) ----
const el = ref<HTMLElement>()
let map: L.Map | null = null
let marker: L.CircleMarker | null = null
const others = L.layerGroup()

function syncMarker(fly = false) {
  if (!map) return
  const p = place.value
  others.clearLayers()
  for (const o of docs.places) {
    if (o.id !== p?.id) L.circleMarker([o.lat, o.lng], { radius: 4, color: '#7fb7c4', weight: 1, fillOpacity: 0.5 }).addTo(others)
  }
  if (!p) { marker?.remove(); marker = null; return }
  if (!marker) marker = L.circleMarker([p.lat, p.lng], { radius: 8, color: '#e0a96d', weight: 2, fillColor: '#e0a96d', fillOpacity: 0.7 }).addTo(map)
  marker.setLatLng([p.lat, p.lng])
  if (fly) map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 6), { duration: 0.6 })
}

onMounted(async () => {
  await nextTick()
  if (!el.value) return
  map = L.map(el.value, { zoomControl: true, worldCopyJump: true }).setView([place.value?.lat ?? 33, place.value?.lng ?? 108], place.value ? 6 : 4)
  L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
    subdomains: '1234', maxZoom: 18, minZoom: 3, attribution: '© 高德地图',
  }).addTo(map)
  others.addTo(map)
  map.on('click', (e: L.LeafletMouseEvent) => {
    const p = place.value
    if (!p) return
    p.lat = Math.round(e.latlng.lat * 1e5) / 1e5
    p.lng = Math.round(e.latlng.lng * 1e5) / 1e5
  })
  syncMarker()
})
onBeforeUnmount(() => { map?.remove(); map = null })
onActivated(() => setTimeout(() => map?.invalidateSize(), 50)) // 从别的标签切回来时地图尺寸要重算
watch(currentId, () => syncMarker(true))
watch(() => [place.value?.lat, place.value?.lng, docs.places.length], () => syncMarker())

function add() {
  const id = uid('place')
  const c = map?.getCenter()
  docs.places.push({ id, name: '', lat: c?.lat ?? 33, lng: c?.lng ?? 108, date: today(), note: '' })
  currentId.value = id
}
function remove() {
  const p = place.value
  if (!p || !confirm(`删除地点“${p.name || '未命名'}”?`)) return
  docs.places.splice(docs.places.indexOf(p), 1)
}
</script>

<template>
  <section class="split">
    <aside class="side">
      <button class="btn wide" @click="add">+ 新增地点</button>
      <button v-for="p in sorted" :key="p.id" class="row" :class="{ on: p.id === currentId }" @click="currentId = p.id">
        <small class="d">{{ p.date }}</small>
        <span class="t">{{ p.name || '(未命名)' }}</span>
      </button>
    </aside>

    <div class="editor">
      <template v-if="place">
        <div class="grid2">
          <label>地名<input v-model="place.name" maxlength="30" /></label>
          <label>到访日期<input v-model="place.date" type="date" /></label>
          <label class="span">一句话<input v-model="place.note" maxlength="120" /></label>
          <label>关联时光轴
            <select v-model="place.timelineId">
              <option :value="undefined">不关联</option>
              <option v-for="t in timelineOptions" :key="t.id" :value="t.id">{{ t.date }} {{ t.title }}</option>
            </select>
          </label>
          <div class="inline">
            <label>纬度<input v-model.number="place.lat" type="number" step="0.00001" min="-90" max="90" /></label>
            <label>经度<input v-model.number="place.lng" type="number" step="0.00001" min="-180" max="180" /></label>
          </div>
        </div>
        <p class="hint">在下面的地图上点一下,就会把坐标填进上面的经纬度(橙色点是当前地点,蓝色点是其他地点)。</p>
      </template>
      <p v-else class="hint">还没有地点,点左边“新增地点”。</p>
      <div ref="el" class="pickmap"></div>
      <div v-if="place" class="bar"><button class="btn ghost danger" @click="remove">删除这个地点</button></div>
    </div>

    <SaveBar :keys="['places']" :clearable="() => clearDoc('places')" />
  </section>
</template>
