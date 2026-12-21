import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { PAGE_BY_KEY } from './pages'
import { profile, siteSettings, siteState } from './data'
import { siteBase } from './site'

const title = (k: keyof typeof PAGE_BY_KEY) => (k === 'home' ? profile.siteTitle : `${PAGE_BY_KEY[k].nav} · ${profile.name}`)

// 三种情况:入口页 / 某个人的站点 / 站点不存在。路由 base 是 /u/<用户名>,站点里的链接都按 `/timeline` 这样写。
const routes: RouteRecordRaw[] =
  siteState === 'portal'
    ? [
        { path: '/', component: () => import('./views/PortalView.vue'), meta: { key: 'home', title: 'FRAMES · 生活点滴' } },
        { path: '/:pathMatch(.*)*', redirect: '/' },
      ]
    : siteState === 'missing'
      ? [{ path: '/:pathMatch(.*)*', component: () => import('./views/NotFoundView.vue'), meta: { key: 'home', title: '没有这个站点 · FRAMES' } }]
      : [
          { path: '/', component: () => import('./views/HomeView.vue'), meta: { key: 'home', title: title('home') } },
          { path: '/timeline', component: () => import('./views/TimelineView.vue'), meta: { key: 'timeline', title: title('timeline') } },
          { path: '/albums', component: () => import('./views/AlbumsView.vue'), meta: { key: 'albums', title: title('albums') } },
          { path: '/map', component: () => import('./views/MapView.vue'), meta: { key: 'map', title: title('map') } },
          { path: '/wishlist', component: () => import('./views/WishlistView.vue'), meta: { key: 'wishlist', title: title('wishlist') } },
          ...(siteSettings.guestbook ? [{ path: '/guestbook', component: () => import('./views/GuestbookView.vue'), meta: { key: 'guestbook', title: title('guestbook') } }] : []),
          { path: '/:pathMatch(.*)*', redirect: '/' },
        ]

export const router = createRouter({
  history: createWebHistory(siteBase || '/'),
  routes,
  scrollBehavior(to, _from, saved) {
    if (saved) return saved
    if (to.hash) return { el: to.hash, top: 100, behavior: 'smooth' }
    return false
  },
})

router.afterEach((to) => { document.title = String(to.meta.title ?? profile.siteTitle) })
