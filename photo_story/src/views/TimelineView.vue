<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHead from '../components/PageHead.vue'
import { formatDate, photoRatio, photoUrl, timeline, type TimelineEntry } from '../data'
import { openLightbox } from '../lightbox'

const tags = [...new Set(timeline.flatMap((t) => t.tags))]
const active = ref<string>('')
const list = computed(() => (active.value ? timeline.filter((t) => t.tags.includes(active.value)) : timeline))
const groups = computed(() => {
  const map = new Map<string, TimelineEntry[]>()
  for (const e of list.value) {
    const y = e.date.slice(0, 4)
    if (!map.has(y)) map.set(y, [])
    map.get(y)!.push(e)
  }
  return [...map.entries()]
})

function open(e: TimelineEntry, i: number) {
  openLightbox(
    e.photos.map((id) => ({ src: photoUrl(id, 'medium'), thumb: photoUrl(id, 'thumb'), full: photoUrl(id, 'full'), caption: e.title, meta: `${formatDate(e.date)}${e.location ? ' · ' + e.location : ''}` })),
    i,
  )
}
</script>

<template>
  <div>
    <PageHead page="timeline" title="Timeline" zh="时 光 轴" :lede="`${timeline.length} 则记录，按时间倒序。每一条都是一个值得停一停的日子。`" />
    <section class="shell body">
      <div class="filters">
        <button class="tag" :class="{ on: !active }" @click="active = ''">全部</button>
        <button v-for="t in tags" :key="t" class="tag" :class="{ on: active === t }" @click="active = active === t ? '' : t">{{ t }}</button>
      </div>

      <div v-for="[year, items] in groups" :key="year" class="year">
        <h2 class="year-label"><span>{{ year }}</span></h2>
        <article v-for="e in items" :id="e.id" :key="e.id" class="entry">
          <div class="when">
            <time>{{ formatDate(e.date) }}</time>
            <span v-if="e.location" class="loc">{{ e.location }}</span>
          </div>
          <div class="what card">
            <h3>{{ e.title }}</h3>
            <p>{{ e.text }}</p>
            <div class="tags" v-if="e.tags.length"><span v-for="t in e.tags" :key="t" class="tag">{{ t }}</span></div>
            <div v-if="e.photos.length" class="shots" :class="`n${Math.min(e.photos.length, 3)}`">
              <button v-for="(id, i) in e.photos" :key="id" class="ph" :style="{ aspectRatio: String(e.photos.length === 1 ? Math.max(1.3, photoRatio(id)) : 1.2) }" :aria-label="`查看照片 ${i + 1}`" @click="open(e, i)">
                <img :src="photoUrl(id, 'thumb')" alt="" loading="lazy" />
              </button>
            </div>
          </div>
        </article>
      </div>
      <p v-if="!list.length" class="empty">{{ timeline.length ? '这个标签下还没有记录。' : '还没有记录，去管理后台添加第一条吧。' }}</p>
    </section>
  </div>
</template>

<style scoped>
.body { padding-bottom: 80px; }
.filters { display: flex; gap: 10px; flex-wrap: wrap; margin-bottom: 36px; }
.year { position: relative; }
.year-label { margin: 28px 0 22px; font: italic 400 56px / 1 var(--serif); color: transparent; -webkit-text-stroke: 1px rgba(236, 232, 221, .28); }
.entry { display: grid; grid-template-columns: 200px 1fr; gap: 28px; margin-bottom: 26px; scroll-margin-top: 100px; }
.when { padding-top: 22px; display: flex; flex-direction: column; gap: 8px; position: relative; }
.when::after { content: ''; position: absolute; right: -15px; top: 30px; width: 7px; height: 7px; border-radius: 50%; background: var(--void); border: 1px solid var(--ember); }
.when time { font: 12px / 1 var(--mono); letter-spacing: .2em; color: var(--ember); }
.loc { font-size: 13px; color: var(--sea); }
.what { padding: 22px 26px 26px; max-width: 760px; border-left: 1px solid var(--line); }
.what h3 { font: italic 400 30px / 1.15 var(--serif); margin-bottom: 10px; }
.what p { color: var(--muted); font-family: var(--cn); }
.tags { display: flex; gap: 8px; margin-top: 14px; flex-wrap: wrap; }
.shots { display: grid; gap: 10px; margin-top: 20px; }
.shots.n1 { grid-template-columns: minmax(0, 520px); }
.shots.n2 { grid-template-columns: repeat(2, 1fr); }
.shots.n3 { grid-template-columns: repeat(3, 1fr); }
.shots .ph { border-radius: 8px; cursor: zoom-in; }
.empty { color: var(--muted); padding: 40px 0; }
@media (max-width: 760px) {
  .entry { grid-template-columns: 1fr; gap: 8px; }
  .when { flex-direction: row; align-items: baseline; gap: 14px; padding-top: 0; }
  .when::after { display: none; }
  .year-label { font-size: 44px; }
}
</style>
