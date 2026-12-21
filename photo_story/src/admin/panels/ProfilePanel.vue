<script setup lang="ts">
import { computed } from 'vue'
import SaveBar from '../components/SaveBar.vue'
import { docs, today, uid } from '../store'

// datetime-local 只认 YYYY-MM-DDTHH:mm;保存时补上东八区
const start = computed({
  get: () => (docs.profile.startDate || '').slice(0, 16),
  set: (v: string) => { if (v) docs.profile.startDate = `${v}:00+08:00` },
})
function addMilestone() {
  docs.milestones.push({ id: uid('m'), title: '', date: today(), repeat: 'yearly' })
}
</script>

<template>
  <section>
    <h2 class="sub">个人资料</h2>
    <div class="grid2">
      <label>英文名(页眉/标题)<input v-model="docs.profile.name" maxlength="30" /></label>
      <label>中文名<input v-model="docs.profile.nameZh" maxlength="30" /></label>
      <label>英文标语(首页大标题)<input v-model="docs.profile.tagline" maxlength="60" /></label>
      <label>中文标语<input v-model="docs.profile.taglineZh" maxlength="80" /></label>
      <label>浏览器标题<input v-model="docs.profile.siteTitle" maxlength="60" /></label>
      <label>页脚署名<input v-model="docs.profile.owner" maxlength="20" /></label>
      <label>计时起点(首页“已经 N 天”)<input v-model="start" type="datetime-local" /></label>
      <label>计时说明<input v-model="docs.profile.startLabel" maxlength="20" placeholder="例如:来到这个世界" /></label>
      <label class="span">关于<textarea v-model="docs.profile.about" rows="3" maxlength="400" /></label>
    </div>

    <div class="bar">
      <h2 class="sub">纪念日 / 倒数日</h2>
      <button class="btn" @click="addMilestone">+ 新增</button>
    </div>
    <p v-if="!docs.milestones.length" class="hint">还没有纪念日。</p>
    <ul class="items">
      <li v-for="(m, i) in docs.milestones" :key="m.id" class="item">
        <div class="fields">
          <input v-model="m.title" placeholder="名称,例如:生日" maxlength="30" />
          <div class="inline">
            <input v-model="m.date" type="date" />
            <select v-model="m.repeat">
              <option value="yearly">每年重复</option>
              <option value="once">仅一次</option>
            </select>
          </div>
        </div>
        <div class="ops">
          <button class="danger" aria-label="删除" @click="docs.milestones.splice(i, 1)">×</button>
        </div>
      </li>
    </ul>
    <SaveBar :keys="['profile', 'milestones']" />
  </section>
</template>
