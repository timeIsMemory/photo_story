<script setup lang="ts">
import { computed } from 'vue'
import SaveBar from '../components/SaveBar.vue'
import { clearDoc, docs, move, today, uid } from '../store'

const categories = computed(() => [...new Set(docs.wishlist.map((w) => w.category).filter(Boolean))])
const done = computed(() => docs.wishlist.filter((w) => w.done).length)

function add() {
  docs.wishlist.unshift({ id: uid('w'), title: '', category: categories.value[0] ?? '', done: false, note: '' })
}
function toggle(i: number) {
  const w = docs.wishlist[i]
  w.done = !w.done
  if (w.done && !w.doneDate) w.doneDate = today()
}
function remove(i: number) {
  const w = docs.wishlist[i]
  if (confirm(`删除“${w.title || '未命名'}”?`)) docs.wishlist.splice(i, 1)
}
</script>

<template>
  <section>
    <div class="bar">
      <h3>心愿 <small>{{ done }} / {{ docs.wishlist.length }} 已完成</small></h3>
      <button class="btn" @click="add">+ 新增心愿</button>
    </div>
    <datalist id="wish-cats"><option v-for="c in categories" :key="c" :value="c" /></datalist>
    <p v-if="!docs.wishlist.length" class="hint">还没有心愿。</p>
    <ul class="items wish">
      <li v-for="(w, i) in docs.wishlist" :key="w.id" class="item" :class="{ done: w.done }">
        <button class="tickbox" :aria-pressed="w.done" :aria-label="w.done ? '标为未完成' : '标为已完成'" @click="toggle(i)">{{ w.done ? '✓' : '' }}</button>
        <div class="fields">
          <input v-model="w.title" placeholder="想做的事" maxlength="60" />
          <div class="inline">
            <input v-model="w.category" list="wish-cats" placeholder="分类" maxlength="12" class="short" />
            <input v-model="w.note" placeholder="备注" maxlength="120" />
            <input v-if="w.done" v-model="w.doneDate" type="date" class="short" aria-label="完成日期" />
          </div>
        </div>
        <div class="ops">
          <button aria-label="上移" @click="move(docs.wishlist, i, -1)">↑</button>
          <button aria-label="下移" @click="move(docs.wishlist, i, 1)">↓</button>
          <button class="danger" aria-label="删除" @click="remove(i)">×</button>
        </div>
      </li>
    </ul>
    <SaveBar :keys="['wishlist']" :clearable="() => clearDoc('wishlist')" />
  </section>
</template>
