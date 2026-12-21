<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { allPhotoIds, daysUntil, formatDate, milestones, nextMilestone, photoUrl, places, profile, timeline, wishlist, siteSettings } from '../data'
import { PAGES } from '../pages'
import { openLightbox } from '../lightbox'

const now = ref(Date.now())
let timer = 0
onMounted(() => { timer = window.setInterval(() => { now.value = Date.now() }, 1000) })
onBeforeUnmount(() => clearInterval(timer))

const elapsed = computed(() => {
  const ms = Math.max(0, now.value - new Date(profile.startDate).getTime())
  const s = Math.floor(ms / 1000)
  return { d: Math.floor(s / 86400), h: Math.floor(s / 3600) % 24, m: Math.floor(s / 60) % 60, s: s % 60 }
})
const pad = (n: number) => String(n).padStart(2, '0')

const next = computed(() => nextMilestone(new Date(now.value)))
const upcoming = computed(() =>
  milestones.map((m) => ({ m, days: daysUntil(m, new Date(now.value)) })).filter((x) => x.days >= 0).sort((a, b) => a.days - b.days).slice(0, 4))
const recent = timeline.slice(0, 3)
const strip = allPhotoIds.slice(0, 8)
const done = wishlist.filter((w) => w.done).length

function openStrip(i: number) {
  openLightbox(strip.map((id) => ({ src: photoUrl(id, 'medium'), thumb: photoUrl(id, 'thumb'), full: photoUrl(id, 'full') })), i)
}
const entries = PAGES.filter((p) => p.key !== 'home' && (p.key !== 'guestbook' || siteSettings.guestbook))
</script>

<template>
  <div class="home">
    <section class="hero">
      <div class="shell">
        <div class="hero-copy">
          <p class="kicker">PERSONAL ARCHIVE · {{ new Date().getFullYear() }}</p>
          <h1 class="headline">{{ profile.tagline }}</h1>
          <p class="hero-zh">{{ profile.taglineZh }}</p>
          <div class="clock" aria-label="已经走过的时间">
            <span class="clock-label">{{ profile.startLabel }}</span>
            <div class="clock-row">
              <div><b>{{ elapsed.d }}</b><small>天</small></div>
              <div><b>{{ pad(elapsed.h) }}</b><small>时</small></div>
              <div><b>{{ pad(elapsed.m) }}</b><small>分</small></div>
              <div><b>{{ pad(elapsed.s) }}</b><small>秒</small></div>
            </div>
          </div>
          <div class="hero-actions">
            <RouterLink class="btn" to="/timeline">翻开时光轴 <span aria-hidden="true">→</span></RouterLink>
            <RouterLink class="btn ghost" to="/albums">看看相册</RouterLink>
          </div>
        </div>
      </div>
    </section>

    <section class="shell section">
      <div class="section-title"><h2>最近的日子</h2><span>RECENT</span><RouterLink to="/timeline">全部记录 →</RouterLink></div>
      <div class="recent">
        <RouterLink v-for="e in recent" :key="e.id" :to="`/timeline#${e.id}`" class="recent-card card">
          <div class="ph" v-if="e.photos[0]"><img :src="photoUrl(e.photos[0], 'thumb')" :alt="e.title" loading="lazy" /></div>
          <div class="recent-body">
            <time>{{ formatDate(e.date) }}</time>
            <h3>{{ e.title }}</h3>
            <p>{{ e.text }}</p>
            <span class="loc" v-if="e.location">{{ e.location }}</span>
          </div>
        </RouterLink>
      </div>
    </section>

    <section class="shell section split">
      <div>
        <div class="section-title"><h2>重要的日子</h2><span>MILESTONES</span></div>
        <ul class="miles">
          <li v-for="u in upcoming" :key="u.m.id">
            <div><strong>{{ u.m.title }}</strong><small>{{ formatDate(u.m.date) }}</small></div>
            <span class="count"><b>{{ u.days }}</b> 天</span>
          </li>
        </ul>
        <p v-if="next" class="miles-note">下一个：{{ next.m.title }}，还有 {{ next.days }} 天。</p>
      </div>
      <div>
        <div class="section-title"><h2>一眼看全</h2><span>AT A GLANCE</span></div>
        <div class="stats">
          <RouterLink to="/timeline" class="stat card"><b>{{ timeline.length }}</b><span>则记录</span></RouterLink>
          <RouterLink to="/albums" class="stat card"><b>{{ allPhotoIds.length }}</b><span>张照片</span></RouterLink>
          <RouterLink to="/map" class="stat card"><b>{{ places.length }}</b><span>个地点</span></RouterLink>
          <RouterLink to="/wishlist" class="stat card"><b>{{ done }}/{{ wishlist.length }}</b><span>个心愿</span></RouterLink>
        </div>
      </div>
    </section>

    <section class="shell section" v-if="strip.length">
      <div class="section-title"><h2>照片一瞥</h2><span>FRAMES</span><RouterLink to="/albums">全部相册 →</RouterLink></div>
      <div class="strip">
        <button v-for="(id, i) in strip" :key="id" class="ph" :aria-label="`查看照片 ${i + 1}`" @click="openStrip(i)">
          <img :src="photoUrl(id, 'thumb')" alt="" loading="lazy" />
        </button>
      </div>
    </section>

    <section class="shell section">
      <div class="section-title"><h2>去别处看看</h2><span>INDEX</span></div>
      <ul class="index">
        <li v-for="p in entries" :key="p.key">
          <RouterLink :to="p.path"><small>{{ p.number }}</small><span>{{ p.nav }}</span><i aria-hidden="true">→</i></RouterLink>
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.hero { min-height: calc(100vh - var(--header-h)); display: flex; align-items: center; padding: 6vh 0 10vh; }
.hero-copy { max-width: 620px; }
.headline { font: italic 400 clamp(48px, 7.4vw, 104px) / 1.02 var(--serif); letter-spacing: -.025em; }
.hero-zh { margin-top: 20px; font: 400 clamp(15px, 1.6vw, 19px) / 1.8 var(--cn); color: var(--sea); letter-spacing: .12em; }
.clock { margin-top: 38px; }
.clock-label { display: block; font: 11px / 1 var(--mono); letter-spacing: .26em; color: var(--dim); margin-bottom: 14px; }
.clock-row { display: flex; gap: clamp(14px, 2.4vw, 30px); }
.clock-row div { display: flex; align-items: baseline; gap: 6px; }
.clock-row b { font: italic 400 clamp(30px, 4vw, 52px) / 1 var(--serif); font-variant-numeric: tabular-nums; }
.clock-row div:first-child b { color: var(--ember); }
.clock-row small { color: var(--muted); font-size: 12px; }
.hero-actions { margin-top: 38px; display: flex; gap: 14px; flex-wrap: wrap; }
.btn.ghost { border-color: var(--line); color: var(--muted); }
.btn.ghost:hover { color: var(--void); }

.recent { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
.recent-card { display: flex; flex-direction: column; overflow: hidden; transition: transform .4s, border-color .3s; }
.recent-card:hover { transform: translateY(-4px); border-color: var(--line); }
.recent-card .ph { aspect-ratio: 3 / 2; }
.recent-body { padding: 18px 20px 22px; }
.recent-body time { font: 11px / 1 var(--mono); letter-spacing: .2em; color: var(--ember); }
.recent-body h3 { margin: 10px 0 8px; font: italic 400 24px / 1.2 var(--serif); }
.recent-body p { color: var(--muted); font-size: 14px; display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; font-family: var(--cn); }
.loc { display: inline-block; margin-top: 12px; font-size: 12px; color: var(--sea); }

.split { display: grid; grid-template-columns: 1fr 1fr; gap: 56px; }
.miles { list-style: none; margin: 0; padding: 0; }
.miles li { display: flex; justify-content: space-between; align-items: center; padding: 16px 0; border-bottom: 1px solid var(--line-soft); }
.miles strong { display: block; font: 500 17px / 1.3 var(--cn); }
.miles small { color: var(--dim); font: 11px / 1 var(--mono); letter-spacing: .16em; }
.count b { font: italic 400 34px / 1 var(--serif); color: var(--ember); margin-right: 4px; }
.miles-note { margin-top: 18px; color: var(--muted); font-size: 13px; }
.stats { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
.stat { padding: 22px; display: flex; flex-direction: column; gap: 4px; transition: border-color .3s, transform .3s; }
.stat:hover { border-color: var(--line); transform: translateY(-3px); }
.stat b { font: italic 400 42px / 1 var(--serif); }
.stat span { color: var(--muted); font-size: 13px; }

.strip { display: grid; grid-template-columns: repeat(8, 1fr); gap: 10px; }
.strip .ph { aspect-ratio: 1; border-radius: 8px; cursor: zoom-in; }

.index { list-style: none; margin: 0; padding: 0; }
.index a { display: grid; grid-template-columns: 56px 1fr 24px; align-items: baseline; gap: 14px; padding: 18px 4px; border-bottom: 1px solid var(--line-soft); transition: padding .3s, color .3s; }
.index a:hover { padding-left: 14px; color: var(--ember); }
.index small { font: 11px / 1 var(--mono); color: var(--dim); letter-spacing: .2em; }
.index span { font: italic 400 28px / 1 var(--serif); }
.index em { font: normal 13px / 1 var(--cn); color: var(--muted); letter-spacing: .1em; }

@media (max-width: 960px) {
  .recent { grid-template-columns: 1fr; }
  .split { grid-template-columns: 1fr; gap: 36px; }
  .strip { grid-template-columns: repeat(4, 1fr); }
}
@media (max-width: 760px) {
  .hero { align-items: flex-end; padding-top: 52vh; min-height: 100vh; }
  .index a { grid-template-columns: 40px 1fr 20px; } .index em { display: none; }
}
</style>
