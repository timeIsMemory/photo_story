<script setup lang="ts">
import { computed, ref } from 'vue'
import { api, type MeResponse } from '../api'
import { me, photoIds, toast } from '../store'

const siteUrl = computed(() => `${location.origin}/u/${me.value?.username}/`)
const used = computed(() => photoIds.value.length)
const percent = computed(() => (me.value?.maxPhotos ? Math.min(100, Math.round((used.value / me.value.maxPhotos) * 100)) : 100))
const mb = computed(() => ((me.value?.usedBytes ?? 0) / 1048576).toFixed(1))

const oldPassword = ref('')
const newPassword = ref('')
const again = ref('')
const busy = ref(false)
const problem = computed(() => {
  if (newPassword.value && newPassword.value.length < 8) return '新密码至少 8 位'
  if (again.value && again.value !== newPassword.value) return '两次输入的新密码不一致'
  return ''
})

async function change() {
  busy.value = true
  try {
    await api('POST', '/api/admin/password', { oldPassword: oldPassword.value, newPassword: newPassword.value })
    oldPassword.value = newPassword.value = again.value = ''
    toast('密码已修改(其他设备上的登录会失效)')
    const r = await api<MeResponse>('GET', '/api/admin/me')
    me.value = r.user
  } catch (e) {
    toast((e as Error).message, 'err')
  } finally {
    busy.value = false
  }
}
async function copy() {
  try { await navigator.clipboard.writeText(siteUrl.value); toast('已复制') } catch { toast('复制失败,请手动选中地址', 'err') }
}
</script>

<template>
  <section v-if="me">
    <h2 class="sub">我的站点</h2>
    <div class="box">
      <p>账号:<b>{{ me.username }}</b> <span class="tag">{{ me.role === 'admin' ? '管理员' : '普通用户' }}</span></p>
      <p class="url">
        前台地址:<a :href="siteUrl" target="_blank" rel="noopener">{{ siteUrl }}</a>
        <button class="btn sm ghost" @click="copy">复制</button>
      </p>
      <div class="quota">
        <div class="bar2"><i :style="{ width: percent + '%' }" :class="{ full: percent >= 90 }"></i></div>
        <p class="hint">照片 {{ used }} / {{ me.maxPhotos }} 张 · 占用空间约 {{ mb }} MB<template v-if="percent >= 90"> · 快用完了,可以先删掉不要的,或联系管理员提高额度</template></p>
      </div>
    </div>

    <h2 class="sub">修改密码</h2>
    <form class="box pw" @submit.prevent="change">
      <label>当前密码<input v-model="oldPassword" type="password" autocomplete="current-password" required /></label>
      <label>新密码(至少 8 位)<input v-model="newPassword" type="password" autocomplete="new-password" minlength="8" required /></label>
      <label>再输入一次<input v-model="again" type="password" autocomplete="new-password" required /></label>
      <p v-if="problem" class="err" role="alert">{{ problem }}</p>
      <div><button class="btn primary" :disabled="busy || !!problem || !oldPassword || !newPassword || !again">{{ busy ? '保存中…' : '修改密码' }}</button></div>
    </form>
  </section>
</template>

<style scoped>
.box { padding: 16px 18px; margin-bottom: 26px; background: var(--surface); border: 1px solid var(--line-soft); border-radius: 12px; display: grid; gap: 12px; max-width: 560px; }
.tag { margin-left: 8px; padding: 1px 8px; border: 1px solid var(--line); border-radius: 99px; font-size: 12px; color: var(--sea); }
.url { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; overflow-wrap: anywhere; }
.url a { color: var(--ember); }
.bar2 { height: 8px; border-radius: 99px; background: var(--void); overflow: hidden; border: 1px solid var(--line-soft); }
.bar2 i { display: block; height: 100%; background: var(--sea); transition: width .4s; }
.bar2 i.full { background: var(--ember); }
.quota { display: grid; gap: 8px; }
.pw { max-width: 420px; }
</style>
