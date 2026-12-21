export type PageKey = 'home' | 'timeline' | 'albums' | 'map' | 'wishlist' | 'guestbook'

export interface PageMeta {
  key: PageKey
  path: string
  number: string
  /** 导航里的中文名 */
  nav: string
}

export const PAGES: PageMeta[] = [
  { key: 'home', path: '/', number: '00', nav: '首页' },
  { key: 'timeline', path: '/timeline', number: '01', nav: '时光轴' },
  { key: 'albums', path: '/albums', number: '02', nav: '相册' },
  { key: 'map', path: '/map', number: '03', nav: '足迹' },
  { key: 'wishlist', path: '/wishlist', number: '04', nav: '清单' },
  { key: 'guestbook', path: '/guestbook', number: '05', nav: '留言' },
]

export const PAGE_BY_KEY = Object.fromEntries(PAGES.map(p => [p.key, p])) as Record<PageKey, PageMeta>
export const pageByPath = (path: string): PageMeta => PAGES.find(p => p.path === path) ?? PAGES[0]
