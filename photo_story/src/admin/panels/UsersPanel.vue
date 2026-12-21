<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { api, type UserRow } from '../api'
import { me, toast } from '../store'

interface Disk { free: number; total: number }
const users = ref<UserRow[]>([])
const disk = ref<Disk | null>(null)
const defaultMax = ref(500)
const loading = ref(true)
const busy = ref(false)
/** 刚创建的账号(密码只在这里显示一次,方便复制发给对方) */
const created = ref<{ username: string; password: string } | null>(null)

const form = reactive({ username: '', password: '', maxPhotos: '', role: 'user' as 'user' | 'admin' })
const gb = (n: number) => (n / 1073741824).toFixed(1)
const mb = (n: number) => (n / 1048576).toFixed(1)
const totalPhotos = computed(() => users.value.reduce((n, u) => n + u.photoCount, 0))
const totalBytes = computed(() => users.value.reduce((n, u) => n + u.usedBytes, 0))

async function load() {
  loading.value = true
  try {
    const r = await api<{ users: UserRow[]; disk: Disk | null; defaultMaxPhotos: number }>('GET', '/api/admin/users')
    users.value = r.users
    disk.value = r.disk
    defaultMax.value = r.defaultMaxPhotos
  } catch (e) {
    toast((e as Error).message, 'err')
  } finally {
    loading.value = false
  }
}
onMounted(load)

// ---- 全站设置:留言板开关、备案号 ----
const site = reactive({ guestbook: true, icp: '', police: '' })
const savingSite = ref(false)
onMounted(async () => {
  try { Object.assign(site, await api<typeof site>('GET', '/api/admin/settings')) } catch { /* 读不到就用默认值 */ }
})
async function saveSite() {
  savingSite.value = true
  try {
    Object.assign(site, await api<typeof site>('PUT', '/api/admin/settings', { ...site }))
    toast('全站设置已保存,前台刷新后生效')
  } catch (e) {
    toast((e as Error).message, 'err')
  } finally {
    savingSite.value = false
  }
}

/** 随机生成一个好念的初始密码(发给对方后让他自己改) */
function randomPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  form.password = [...bytes].map((b) => chars[b % chars.length]).join('')
}

async function create() {
  busy.value = true
  try {
    await api('POST', '/api/admin/users', {
      username: form.username, password: form.password, role: form.role,
      ...(form.maxPhotos !== '' ? { maxPhotos: Number(form.maxPhotos) } : {}),
    })
    created.value = { username: form.username.trim().toLowerCase(), password: form.password }
    toast(`已创建 ${created.value.username}`)
    form.username = form.password = form.maxPhotos = ''
    form.role = 'user'
    await load()
  } catch (e) {
    toast((e as Error).message, 'err')
  } finally {
    busy.value = false
  }
}

const loginText = () => created.value
  ? `站点后台:${location.origin}/admin
用户名:${created.value.username}
初始密码:${created.value.password}
你的站点:${location.origin}/u/${created.value.username}/
登录后请先在「账号」页修改密码。`
  : ''
async function copyLogin() {
  try { await navigator.clipboard.writeText(loginText()); toast('已复制,发给对方即可') } catch { toast('复制失败,请手动选中文字复制', 'err') }
}

async function patch(u: UserRow, body: Record<string, unknown>, ok: string) {
  try {
    await api('PATCH', `/api/admin/users/${u.id}`, body)
    toast(ok)
    await load()
  } catch (e) {
    toast((e as Error).message, 'err')
    await load()
  }
}
function setQuota(u: UserRow, v: string) {
  const n = Number(v)
  if (!Number.isFinite(n) || n < 0 || String(n) === String(u.maxPhotos)) return
  void patch(u, { maxPhotos: n }, `${u.username} 的额度改为 ${n} 张`)
}
function resetPassword(u: UserRow) {
  const pw = prompt(`给 ${u.username} 设置新密码(至少 8 位)。\n设置后他所有已登录的设备都会被登出。`)
  if (pw) void patch(u, { password: pw }, `已重置 ${u.username} 的密码,请告诉他`)
}
function rename(u: UserRow) {
  const name = prompt(`把「${u.username}」改名为:\n(小写字母、数字、下划线、短横线,2~24 位。改名后他的站点地址也会变,旧地址失效)`, u.username)
  if (name && name !== u.username) void patch(u, { username: name }, `已改名为 ${name.toLowerCase()}`)
}
async function remove(u: UserRow) {
  const typed = prompt(`删除账号会连同他的所有内容和 ${u.photoCount} 张照片一起永久删除,无法恢复。\n如果确定,请输入他的用户名「${u.username}」:`)
  if (typed !== u.username) return
  try {
    await api('DELETE', `/api/admin/users/${u.id}`)
    toast(`已删除 ${u.username}`)
    await load()
  } catch (e) {
    toast((e as Error).message, 'err')
  }
}
</script>

<template>
  <section>
    <h2 class="sub">全站设置 <small>对所有站点生效</small></h2>
    <form class="box" @submit.prevent="saveSite">
      <label class="check"><input v-model="site.guestbook" type="checkbox" />开放留言板(关闭后前台隐藏“留言”页,也不再接收新留言;已有留言保留)</label>
      <div class="grid2">
        <label>ICP 备案号(显示在前台页脚,链接到工信部)<input v-model="site.icp" maxlength="40" placeholder="例如 粤ICP备2026000000号-1" /></label>
        <label>公安备案号(可选)<input v-model="site.police" maxlength="40" placeholder="例如 粤公网安备44010602000000号" /></label>
      </div>
      <div><button class="btn primary" :disabled="savingSite">{{ savingSite ? '保存中…' : '保存全站设置' }}</button></div>
    </form>

    <h2 class="sub">服务器空间</h2>
    <div class="box">
      <template v-if="disk">
        <div class="bar2"><i :style="{ width: Math.round(((disk.total - disk.free) / disk.total) * 100) + '%' }"></i></div>
        <p class="hint">磁盘剩余 {{ gb(disk.free) }} GB / 共 {{ gb(disk.total) }} GB · 所有用户共 {{ totalPhotos }} 张照片,占用约 {{ mb(totalBytes) }} MB。剩余不足 1 GB 时会自动拒绝上传。</p>
      </template>
      <p v-else class="hint">读不到磁盘信息。所有用户共 {{ totalPhotos }} 张照片,占用约 {{ mb(totalBytes) }} MB。</p>
    </div>

    <h2 class="sub">新建账号 <small>只有管理员能创建账号</small></h2>
    <form class="box create" @submit.prevent="create">
      <div class="grid2">
        <label>用户名(会出现在站点地址里)<input v-model="form.username" maxlength="24" placeholder="例如 alice" autocomplete="off" required /></label>
        <label>初始密码(至少 8 位)
          <span class="inline"><input v-model="form.password" minlength="8" autocomplete="off" required /><button type="button" class="btn sm ghost short" @click="randomPassword">随机生成</button></span>
        </label>
        <label>照片额度(张)<input v-model="form.maxPhotos" type="number" min="0" :placeholder="`默认 ${defaultMax}`" /></label>
        <label>身份
          <select v-model="form.role"><option value="user">普通用户</option><option value="admin">管理员(能管理所有用户)</option></select>
        </label>
      </div>
      <div><button class="btn primary" :disabled="busy || !form.username || form.password.length < 8">{{ busy ? '创建中…' : '创建账号' }}</button></div>
    </form>

    <div v-if="created" class="box ok">
      <strong>账号已创建,这份登录信息只显示这一次:</strong>
      <pre>{{ loginText() }}</pre>
      <div class="acts"><button class="btn primary sm" @click="copyLogin">复制登录信息</button><button class="btn sm ghost" @click="created = null">我已发给对方,关闭</button></div>
    </div>

    <div class="bar"><h2 class="sub">全部账号 <small>{{ users.length }} 个</small></h2><button class="btn ghost" :disabled="loading" @click="load">刷新</button></div>
    <p v-if="loading && !users.length" class="hint">加载中…</p>
    <ul class="users">
      <li v-for="u in users" :key="u.id" :class="{ off: u.disabled }">
        <div class="head">
          <a :href="`/u/${u.username}/`" target="_blank" rel="noopener" class="name">{{ u.username }} ↗</a>
          <span v-if="u.role === 'admin'" class="tag">管理员</span>
          <span v-if="u.id === me?.id" class="tag">我</span>
          <span v-if="u.disabled" class="tag warn">已停用</span>
          <span v-if="u.pending" class="tag hot">{{ u.pending }} 条待审留言</span>
          <span class="spacer"></span>
          <small>{{ new Date(u.createdAt).toLocaleDateString('zh-CN') }} 创建</small>
        </div>
        <div class="line">
          <span>照片 {{ u.photoCount }} /
            <input class="quota" type="number" min="0" :value="u.maxPhotos" aria-label="照片额度" @change="setQuota(u, ($event.target as HTMLInputElement).value)" /> 张</span>
          <span>占用 {{ mb(u.usedBytes) }} MB</span>
        </div>
        <div class="acts">
          <button class="btn sm ghost" @click="resetPassword(u)">重置密码</button>
          <button class="btn sm ghost" @click="rename(u)">改名</button>
          <button v-if="u.id !== me?.id" class="btn sm ghost" @click="patch(u, { disabled: !u.disabled }, u.disabled ? `已启用 ${u.username}` : `已停用 ${u.username}`)">{{ u.disabled ? '启用' : '停用' }}</button>
          <button v-if="u.id !== me?.id" class="btn sm ghost danger" @click="remove(u)">删除</button>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.box { padding: 16px 18px; margin-bottom: 26px; background: var(--surface); border: 1px solid var(--line-soft); border-radius: 12px; display: grid; gap: 12px; }
.create .grid2 { margin-bottom: 0; }
.box.ok { border-color: var(--sea); }
.box pre { white-space: pre-wrap; user-select: all; font: 13px/1.7 var(--mono); color: var(--paper); margin: 0; }
.bar2 { height: 8px; border-radius: 99px; background: var(--void); overflow: hidden; border: 1px solid var(--line-soft); }
.bar2 i { display: block; height: 100%; background: var(--sea); }
.users { list-style: none; display: grid; gap: 10px; }
.users li { padding: 14px 16px; background: var(--surface); border: 1px solid var(--line-soft); border-radius: 12px; display: grid; gap: 10px; }
.users li.off { opacity: .6; }
.head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.name { font-weight: 600; font-size: 16px; color: var(--paper); }
.name:hover { color: var(--ember); }
.spacer { flex: 1; }
.head small { font: 11px var(--mono); color: var(--dim); }
.tag { padding: 1px 8px; border: 1px solid var(--line); border-radius: 99px; font-size: 12px; color: var(--sea); }
.tag.warn { color: var(--rose); border-color: var(--rose); }
.tag.hot { color: var(--ember); border-color: var(--ember); }
.line { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 22px; color: var(--muted); }
input.quota { width: 84px; display: inline-block; padding: 4px 8px; font: 600 13px var(--mono); }
.acts { display: flex; flex-wrap: wrap; gap: 8px; }
</style>
