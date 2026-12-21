<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import PageHead from '../components/PageHead.vue'
import { formatDate, places } from '../data'

const el = ref<HTMLElement | null>(null)
const activeId = ref('')
let map: L.Map | null = null
const markers = new Map<string, L.Marker>()

function popupNode(p: (typeof places)[number]) {
  const box = document.createElement('div')
  box.className = 'pop'
  const h = document.createElement('b'); h.textContent = p.name
  const d = document.createElement('small'); d.textContent = formatDate(p.date)
  const n = document.createElement('p'); n.textContent = p.note
  box.append(h, d, n)
  return box
}

function focusPlace(id: string) {
  const p = places.find((x) => x.id === id)
  if (!p || !map) return
  activeId.value = id
  map.flyTo([p.lat, p.lng], Math.max(map.getZoom(), 6), { duration: 0.9 })
  markers.get(id)?.openPopup()
}

onMounted(() => {
  if (!el.value) return
  map = L.map(el.value, { zoomControl: false, attributionControl: true, scrollWheelZoom: false, worldCopyJump: true }).setView([32.5, 112], 4)
  L.control.zoom({ position: 'bottomright' }).addTo(map)
  // 高德瓦片（GCJ-02 坐标；content/places.json 里的经纬度请用高德坐标拾取器）。深色效果由 CSS 滤镜实现。
  L.tileLayer('https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}', {
    subdomains: '1234', maxZoom: 18, minZoom: 3, attribution: '© 高德地图',
  }).addTo(map)

  const latlngs = places.map((p) => [p.lat, p.lng] as [number, number])
  if (latlngs.length > 1) L.polyline(latlngs, { color: '#e0a96d', weight: 1.2, opacity: 0.7, dashArray: '4 7' }).addTo(map)
  places.forEach((p, i) => {
    const icon = L.divIcon({ className: 'pin', html: `<span>${i + 1}</span>`, iconSize: [26, 26], iconAnchor: [13, 13], popupAnchor: [0, -14] })
    const m = L.marker([p.lat, p.lng], { icon }).addTo(map!).bindPopup(popupNode(p))
    m.on('click', () => { activeId.value = p.id })
    markers.set(p.id, m)
  })
  if (latlngs.length) map.fitBounds(L.latLngBounds(latlngs).pad(0.35), { maxZoom: 6 })
  setTimeout(() => map?.invalidateSize(), 600)
})
onBeforeUnmount(() => { map?.remove(); map = null; markers.clear() })
</script>

<template>
  <div>
    <PageHead page="map" title="Footprints" zh="足 迹" :lede="`去过的 ${places.length} 个地方，按时间连成一条虚线。点列表或图钉看看当时的事。`" />
    <section class="shell body">
      <div class="layout">
        <div class="mapbox card">
          <div ref="el" class="map" role="application" aria-label="足迹地图"></div>
        </div>
        <ol class="list">
          <li v-for="(p, i) in places" :key="p.id" :class="{ on: activeId === p.id }">
            <button @click="focusPlace(p.id)">
              <span class="n">{{ i + 1 }}</span>
              <span class="t"><b>{{ p.name }}</b><small>{{ formatDate(p.date) }}</small><em>{{ p.note }}</em></span>
            </button>
            <RouterLink v-if="p.timelineId" :to="`/timeline#${p.timelineId}`" class="go" aria-label="查看这一天的记录">→</RouterLink>
          </li>
        </ol>
      </div>
    </section>
  </div>
</template>

<style scoped>
.body { padding-bottom: 80px; }
/* 右侧有固定的章节读数（CHAPTER 03 …），桌面宽度下把地图和列表整体让到它下面，免得文字叠在一起 */
@media (min-width: 961px) { .layout { margin-top: 64px; } }
.layout { display: grid; grid-template-columns: minmax(0, 1fr) 320px; gap: 24px; align-items: start; }
.mapbox { padding: 6px; overflow: hidden; }
.map { height: min(62vh, 560px); min-height: 360px; border-radius: 10px; background: #0b1218; }
.list { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.list li { display: flex; align-items: center; border: 1px solid transparent; border-radius: 10px; transition: background .25s, border-color .25s; }
.list li:hover, .list li.on { background: rgba(127, 183, 196, .07); border-color: var(--line-soft); }
.list button { flex: 1; display: flex; gap: 14px; align-items: flex-start; padding: 12px 12px; text-align: left; }
.n { flex: none; width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--ember); color: var(--ember); font: 11px / 1 var(--mono); }
.t b { display: block; font: 500 16px / 1.3 var(--cn); }
.t small { font: 10px / 1 var(--mono); letter-spacing: .16em; color: var(--dim); }
.t em { display: block; margin-top: 4px; font-style: normal; font-size: 13px; color: var(--muted); }
.go { padding: 12px 16px; color: var(--sea); transition: transform .2s; }
.go:hover { transform: translateX(3px); color: var(--ember); }
@media (max-width: 960px) { .layout { grid-template-columns: 1fr; } }
</style>

<style>
/* 深色地图：把亮色瓦片反相并压低饱和 */
.map .leaflet-tile-pane { filter: invert(1) hue-rotate(188deg) brightness(.78) contrast(.92) saturate(.55); }
.map .leaflet-container { background: #0b1218; font-family: var(--sans); }
.map .leaflet-control-attribution { background: rgba(7, 11, 16, .7); color: var(--dim); font-size: 10px; }
.map .leaflet-control-attribution a { color: var(--muted); }
.map .leaflet-bar a { background: rgba(14, 21, 28, .9); color: var(--paper); border-color: var(--line); }
.map .leaflet-bar a:hover { background: #17222c; }
.pin span { width: 26px; height: 26px; display: grid; place-items: center; border-radius: 50%; background: var(--void); border: 1.5px solid var(--ember); color: var(--ember); font: 600 11px / 1 var(--mono); box-shadow: 0 0 0 4px rgba(224, 169, 109, .15); transition: transform .2s; }
.pin:hover span { transform: scale(1.15); }
.map .leaflet-popup-content-wrapper { background: rgba(14, 21, 28, .96); color: var(--paper); border: 1px solid var(--line); border-radius: 10px; }
.map .leaflet-popup-tip { background: rgba(14, 21, 28, .96); }
.pop b { display: block; font: 500 15px / 1.4 var(--cn); }
.pop small { font: 10px / 1 var(--mono); letter-spacing: .16em; color: var(--ember); }
.pop p { margin-top: 6px; font-size: 13px; color: var(--muted); }
</style>
