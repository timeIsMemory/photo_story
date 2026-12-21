<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref } from 'vue'
import { api, ApiError, setUnauthorizedHandler, type GuestItem, type MeResponse } from './api'
import { anyDirty, loadAll, loaded, me, toast, toasts } from './store'
import PhotosPanel from './panels/PhotosPanel.vue'
import AlbumsPanel from './panels/AlbumsPanel.vue'
import TimelinePanel from './panels/TimelinePanel.vue'
import WishlistPanel from './panels/WishlistPanel.vue'
import ProfilePanel from './panels/ProfilePanel.vue'
import GuestbookPanel from './panels/GuestbookPanel.vue'
import AccountPanel from './panels/AccountPanel.vue'
import UsersPanel from './panels/UsersPanel.vue'
import DashboardPanel from './panels/DashboardPanel.vue'
// 地图(leaflet)只在打开“足迹”页时才加载
const PlacesPanel = defineAsyncComponent(() => import('./panels/PlacesPanel.vue'))

type State = 'checking' | 'login' | 'ready' | 'offline'
const state = ref<State>('checking')
const problem = ref('')
const USER_KEY = 'ps-admin-user'
const username = ref(localStorage.getItem(USER_KEY) ?? '')
const password = ref('')
const busy = ref(false)
const pendingCount = ref(0)

const tabs = [
  { id: 'photos', label: '照片库', comp: PhotosPanel },
  { id: 'albums', label: '相册', comp: AlbumsPanel },
  { id: 'timeline', label: '时光轴', comp: TimelinePanel },
  { id: 'places', label: '足迹', comp: PlacesPanel },
  { id: 'wishlist', label: '清单', comp: WishlistPanel },
  { id: 'profile', label: '资料', comp: ProfilePanel },
  { id: 'guestbook', label: '留言', comp: GuestbookPanel },
  { id: 'dashboard', label: '看板', comp: DashboardPanel },
  { id: 'account', label: '账号', comp: AccountPanel },
  { id: 'users', label: '用户', comp: UsersPanel, adminOnly: true },
] as const
type TabId = (typeof tabs)[number]['id']
/** “用户”页只有管理员看得到 */
const visibleTabs = computed(() => tabs.filter((t) => !('adminOnly' in t) || me.value?.role === 'admin'))
const fromHash = (): TabId => (tabs.find((t) => t.id === location.hash.slice(1))?.id ?? 'photos')
const tab = ref<TabId>(fromHash())
const current = computed(() => visibleTabs.value.find((t) => t.id === tab.value) ?? visibleTabs.value[0])
function go(id: TabId) { tab.value = id; history.replaceState(null, '', '#' + id) }

async function enter() {
  try {
    await loadAll()
    state.value = 'ready'
    api<{ messages: GuestItem[] }>('GET', '/api/admin/guestbook')
      .then((r) => { pendingCount.value = r.messages.filter((m) => m.status === 'pending').length })
      .catch(() => {})
  } catch (e) {
    problem.value = (e as Error).message
    state.value = 'offline'
  }
}
async function boot() {
  try {
    me.value = (await api<MeResponse>('GET', '/api/admin/me')).user
    await enter()
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) state.value = 'login'
    else { problem.value = (e as Error).message; state.value = 'offline' }
  }
}
async function login() {
  busy.value = true
  problem.value = ''
  try {
    const r = await api<MeResponse>('POST', '/api/admin/login', { username: username.value.trim(), password: password.value })
    me.value = r.user
    localStorage.setItem(USER_KEY, r.user.username)
    password.value = ''
    await enter()
  } catch (e) {
    problem.value = (e as Error).message
  } finally {
    busy.value = false
  }
}
async function logout() {
  if (anyDirty.value && !confirm('还有未保存的修改,确定退出?')) return
  await api('POST', '/api/admin/logout', {}).catch(() => {})
  loaded.value = false
  me.value = null
  state.value = 'login'
}

const warnLeave = (e: BeforeUnloadEvent) => { if (anyDirty.value) e.preventDefault() }
const onHash = () => { tab.value = fromHash() }
onMounted(() => {
  setUnauthorizedHandler(() => { if (state.value === 'ready') { toast('登录已过期,请重新登录', 'err'); state.value = 'login' } })
  window.addEventListener('beforeunload', warnLeave)
  window.addEventListener('hashchange', onHash)
  void boot()
})
onUnmounted(() => {
  window.removeEventListener('beforeunload', warnLeave)
  window.removeEventListener('hashchange', onHash)
})
</script>

<template>
  <div class="admin">
    <p v-if="state === 'checking'" class="center hint">加载中…</p>

    <div v-else-if="state === 'offline'" class="center">
      <h1>连不上后台</h1>
      <p class="hint">{{ problem }}</p>
      <button class="btn primary" @click="state = 'checking'; boot()">重试</button>
    </div>

    <form v-else-if="state === 'login'" class="login" @submit.prevent="login">
      <h1>管理后台</h1>
      <p class="hint">用你的账号登录,管理自己的站点。还没有账号?请联系站长开通。</p>
      <label>用户名<input v-model="username" autocomplete="username" autocapitalize="none" :autofocus="!username" required /></label>
      <label>密码<input v-model="password" type="password" autocomplete="current-password" :autofocus="!!username" required /></label>
      <p v-if="problem" class="err" role="alert">{{ problem }}</p>
      <button class="btn primary wide" :disabled="busy || !username || !password">{{ busy ? '登录中…' : '登录' }}</button>
    </form>

    <template v-else>
      <header class="top">
        <strong class="brand">FRAMES<i>.</i> <small>后台</small></strong>
        <nav class="tabs" aria-label="内容分类">
          <button v-for="t in visibleTabs" :key="t.id" :class="{ on: current.id === t.id }" @click="go(t.id)">
            {{ t.label }}<em v-if="t.id === 'guestbook' && pendingCount">{{ pendingCount }}</em>
          </button>
        </nav>
        <a class="link" :href="`/u/${me?.username}/`" target="_blank" rel="noopener">看前台 ↗</a>
        <button class="link" :title="'账号设置'" @click="go('account')">{{ me?.username }}</button>
        <button class="link" @click="logout">退出</button>
      </header>
      <main class="main">
        <KeepAlive>
          <component :is="current.comp" :key="current.id" @pending="(n: number) => (pendingCount = n)" />
        </KeepAlive>
      </main>
    </template>

    <div class="toasts" aria-live="polite">
      <p v-for="t in toasts" :key="t.id" :class="t.kind">{{ t.text }}</p>
    </div>
  </div>
</template>
