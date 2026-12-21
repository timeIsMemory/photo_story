<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHead from '../components/PageHead.vue'
import { albums, formatDate, photoRatio, photoUrl } from '../data'
import { openLightbox } from '../lightbox'

const currentId = ref(albums[0]?.id ?? '')
const album = computed(() => albums.find((a) => a.id === currentId.value) ?? albums[0])
const total = albums.reduce((n, a) => n + a.photos.length, 0)

function open(i: number) {
  const a = album.value
  if (!a) return
  openLightbox(
    a.photos.map((p) => ({ src: photoUrl(p.src, 'medium'), thumb: photoUrl(p.src, 'thumb'), full: photoUrl(p.src, 'full'), caption: p.caption, meta: formatDate(p.date) })),
    i,
  )
}
</script>

<template>
  <div>
    <PageHead page="albums" title="Albums" zh="相 册" :lede="`${albums.length} 本相册，共 ${total} 张。点开可以全屏看，键盘左右键或滑动切换。`" />
    <section class="shell body" v-if="album">
      <div class="tabs" role="tablist">
        <button v-for="a in albums" :key="a.id" role="tab" :aria-selected="a.id === currentId" class="tab" :class="{ on: a.id === currentId }" @click="currentId = a.id">
          {{ a.title }}<small>{{ a.photos.length }}</small>
        </button>
      </div>
      <p class="desc">{{ album.desc }}</p>
      <div class="wall" :key="album.id">
        <button v-for="(p, i) in album.photos" :key="p.src + i" class="ph tile" :style="{ aspectRatio: String(photoRatio(p.src)) }" :aria-label="`查看：${p.caption}`" @click="open(i)">
          <img :src="photoUrl(p.src, 'thumb')" :alt="p.caption" loading="lazy" />
          <span class="cap"><b>{{ p.caption }}</b><small>{{ formatDate(p.date) }}</small></span>
        </button>
      </div>
    </section>
    <section v-else class="shell body"><p class="empty">还没有相册。</p></section>
  </div>
</template>

<style scoped>
.body { padding-bottom: 80px; }
.empty { color: var(--muted); padding: 40px 0; }
.tabs { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
.tab { padding: 8px 20px; border: 1px solid var(--line); border-radius: 99px; font-size: 14px; color: var(--muted); transition: all .25s; display: inline-flex; align-items: baseline; gap: 8px; }
.tab small { font: 10px / 1 var(--mono); color: var(--dim); }
.tab:hover { color: var(--paper); }
.tab.on { background: var(--paper); color: var(--void); border-color: var(--paper); }
.tab.on small { color: #55616a; }
.desc { color: var(--muted); margin-bottom: 26px; font-family: var(--cn); }
.wall { columns: 3 260px; column-gap: 14px; }
.tile { display: block; width: 100%; margin: 0 0 14px; break-inside: avoid; border-radius: 10px; cursor: zoom-in; }
.cap { position: absolute; left: 0; right: 0; bottom: 0; padding: 36px 16px 14px; text-align: left; display: flex; justify-content: space-between; align-items: baseline; gap: 10px;
  background: linear-gradient(180deg, transparent, rgba(4, 7, 10, .82)); opacity: 0; transform: translateY(8px); transition: opacity .35s, transform .35s; }
.cap b { font: 500 14px / 1.3 var(--cn); }
.cap small { font: 10px / 1 var(--mono); letter-spacing: .14em; color: var(--sea); }
.tile:hover .cap, .tile:focus-visible .cap { opacity: 1; transform: none; }
@media (hover: none) { .cap { opacity: 1; transform: none; } }
</style>
