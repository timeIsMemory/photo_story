<script setup lang="ts">
import { computed, ref } from 'vue'
import PageHead from '../components/PageHead.vue'
import { formatDate, wishlist } from '../data'

const cats = [...new Set(wishlist.map((w) => w.category))]
const cat = ref('')
const status = ref<'all' | 'todo' | 'done'>('all')
const done = wishlist.filter((w) => w.done).length
const pct = Math.round((done / Math.max(1, wishlist.length)) * 100)

const list = computed(() =>
  wishlist
    .filter((w) => (!cat.value || w.category === cat.value) && (status.value === 'all' || (status.value === 'done') === w.done))
    .sort((a, b) => Number(a.done) - Number(b.done)),
)
</script>

<template>
  <div>
    <PageHead page="wishlist" title="Ascent" zh="人 生 清 单" :lede="`想做的 ${wishlist.length} 件事，已经完成 ${done} 件。一级一级往上走。`" />
    <section class="shell body">
      <div class="progress card">
        <div class="ring" :style="{ '--p': pct + '%' }"><b>{{ pct }}<small>%</small></b></div>
        <div class="p-text"><strong>{{ done }} / {{ wishlist.length }}</strong><span>已完成的心愿</span></div>
        <div class="bar" aria-hidden="true"><i :style="{ width: pct + '%' }"></i></div>
      </div>

      <div class="filters">
        <button class="tag" :class="{ on: status === 'all' }" @click="status = 'all'">全部</button>
        <button class="tag" :class="{ on: status === 'todo' }" @click="status = 'todo'">未完成</button>
        <button class="tag" :class="{ on: status === 'done' }" @click="status = 'done'">已完成</button>
        <span class="sep"></span>
        <button v-for="c in cats" :key="c" class="tag" :class="{ on: cat === c }" @click="cat = cat === c ? '' : c">{{ c }}</button>
      </div>

      <ul class="wishes">
        <li v-for="w in list" :key="w.id" class="wish" :class="{ done: w.done }">
          <span class="box" aria-hidden="true">
            <svg v-if="w.done" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 10.5l4 4 8-9" /></svg>
          </span>
          <div class="txt">
            <h3>{{ w.title }}</h3>
            <p v-if="w.note">{{ w.note }}</p>
          </div>
          <span class="meta">
            <span class="tag">{{ w.category }}</span>
            <time v-if="w.done && w.doneDate">{{ formatDate(w.doneDate) }}</time>
          </span>
        </li>
      </ul>
      <p v-if="!list.length" class="empty">没有符合条件的心愿。</p>
    </section>
  </div>
</template>

<style scoped>
.body { padding-bottom: 80px; }
.body > * { max-width: 880px; }
.progress { display: grid; grid-template-columns: auto auto 1fr; gap: 24px; align-items: center; padding: 22px 26px; margin-bottom: 26px; }
.ring { width: 78px; height: 78px; border-radius: 50%; display: grid; place-items: center; background: conic-gradient(var(--ember) var(--p), rgba(127, 183, 196, .15) 0); position: relative; }
.ring::before { content: ''; position: absolute; inset: 6px; border-radius: 50%; background: #0c131a; }
.ring b { position: relative; font: italic 400 26px / 1 var(--serif); }
.ring small { font-size: 12px; color: var(--muted); }
.p-text strong { display: block; font: italic 400 30px / 1.1 var(--serif); }
.p-text span { color: var(--muted); font-size: 13px; }
.bar { height: 3px; background: var(--line-soft); border-radius: 3px; overflow: hidden; }
.bar i { display: block; height: 100%; background: linear-gradient(90deg, var(--sea), var(--ember)); }
.filters { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 22px; align-items: center; }
.sep { width: 1px; height: 18px; background: var(--line); margin: 0 6px; }
.wishes { list-style: none; margin: 0; padding: 0; }
.wish { display: grid; grid-template-columns: 28px 1fr auto; gap: 18px; align-items: start; padding: 18px 0; border-bottom: 1px solid var(--line-soft); }
.box { width: 24px; height: 24px; margin-top: 3px; border-radius: 7px; border: 1px solid var(--line); display: grid; place-items: center; color: var(--void); }
.box svg { width: 16px; height: 16px; }
.wish.done .box { background: var(--ember); border-color: var(--ember); }
.txt h3 { font: 500 18px / 1.4 var(--cn); }
.wish.done .txt h3 { color: var(--muted); text-decoration: line-through; text-decoration-color: rgba(236, 232, 221, .3); }
.txt p { margin-top: 2px; color: var(--muted); font-size: 13px; }
.meta { display: flex; flex-direction: column; align-items: flex-end; gap: 6px; }
.meta time { font: 10px / 1 var(--mono); letter-spacing: .16em; color: var(--ember); }
.empty { color: var(--muted); padding: 30px 0; }
@media (max-width: 760px) { .progress { grid-template-columns: auto 1fr; } .bar { grid-column: 1 / -1; } .wish { grid-template-columns: 28px 1fr; } .meta { grid-column: 2; flex-direction: row; align-items: center; } }
</style>
