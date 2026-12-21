<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import Lightbox from './components/Lightbox.vue'
import { PAGES } from './pages'
import { profile, siteSettings, siteState } from './data'

const route = useRoute()
/** 只有某个人的站点里才有导航;入口页和“站点不存在”页只有品牌和后台入口 */
const inSite = siteState === 'site'
const navPages = PAGES.filter((p) => p.key !== 'guestbook' || siteSettings.guestbook)
/** 公安备案号里的数字串,用来拼查询链接 */
const policeCode = (siteSettings.police.match(/\d{6,}/) ?? [''])[0]
const menuOpen = ref(false)
const root = document.documentElement

function onScroll() {
  root.classList.toggle('scrolled', scrollY > 25)
  root.classList.toggle('scrolled-far', scrollY > 600)
}
watch(menuOpen, (v) => root.classList.toggle('menu-open', v))
watch(() => route.fullPath, () => { menuOpen.value = false })

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') menuOpen.value = false
}
onMounted(() => {
  addEventListener('scroll', onScroll, { passive: true })
  addEventListener('keydown', onKey)
  onScroll()
})
onBeforeUnmount(() => {
  removeEventListener('scroll', onScroll)
  removeEventListener('keydown', onKey)
})
</script>

<template>
  <a class="skip-link" href="#main">跳到正文</a>

  <header id="site-header">
    <div class="shell header-inner">
      <RouterLink class="brand" to="/" :aria-label="`${inSite ? profile.name : 'frames'} 首页`">
        <svg class="brand-mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <g stroke="currentColor" stroke-width="1.2" stroke-linejoin="round">
            <path d="M16 3l6 3.4.4 7" /><path d="M27.5 10.5l-2 6.8L19.4 20" /><path d="M25 22.6l-6 3.4-6-3.4" />
            <path d="M10.6 25.6L4.5 22l-.4-7" /><path d="M4.5 21.5l2-6.8L12.6 12" /><path d="M7 9.4l6-3.4 6 3.4" />
          </g>
          <circle cx="16" cy="16" r="2.2" fill="#e0a96d" />
        </svg>
        <span class="brand-name">{{ inSite ? profile.name.toLowerCase() : 'frames' }}<i>.</i></span>
      </RouterLink>
      <nav v-if="inSite" id="navigation" class="navigation" aria-label="主要导航">
        <RouterLink v-for="p in navPages" :key="p.key" :to="p.path"><small>{{ p.number }}</small>{{ p.nav }}</RouterLink>
      </nav>
      <div class="header-tools">
        <span v-if="inSite" class="header-edition">PERSONAL<br />ARCHIVE</span>
        <a v-else class="header-edition" href="/admin">管理后台<br />ADMIN →</a>
        <button v-if="inSite" class="menu-button" aria-controls="navigation" :aria-expanded="menuOpen" aria-label="打开导航菜单" @click="menuOpen = !menuOpen">
          <span></span><span></span>
        </button>
      </div>
    </div>
  </header>

  <main id="main">
    <RouterView v-slot="{ Component }">
      <Transition name="page" mode="out-in"><component :is="Component" /></Transition>
    </RouterView>
  </main>

  <footer id="site-footer">
    <div class="shell">
      <span v-if="inSite">© {{ new Date().getFullYear() }} {{ profile.name }} · {{ profile.owner }}的纪念册</span>
      <span v-else>© {{ new Date().getFullYear() }} FRAMES</span>
      <span class="beian">
        <a v-if="siteSettings.icp" href="https://beian.miit.gov.cn/" target="_blank" rel="noopener">{{ siteSettings.icp }}</a>
        <a v-if="siteSettings.police" :href="`https://beian.mps.gov.cn/#/query/webSearch?code=${policeCode}`" target="_blank" rel="noopener">{{ siteSettings.police }}</a>
        <template v-if="!siteSettings.icp && !siteSettings.police">SMALL DAYS, KEPT.</template>
      </span>
    </div>
  </footer>
  <Lightbox />
</template>
