import profileJson from '@content/profile.json'
import timelineJson from '@content/timeline.json'
import albumsJson from '@content/albums.json'
import placesJson from '@content/places.json'
import wishlistJson from '@content/wishlist.json'
import milestonesJson from '@content/milestones.json'
import photosJson from '@content/photos.generated.json'
import { DEMO, siteUser } from './site'

export interface Profile {
  name: string; nameZh: string; tagline: string; taglineZh: string
  siteTitle: string; owner: string; startDate: string; startLabel: string; about: string
}
export interface TimelineEntry {
  id: string; date: string; title: string; text: string; location: string; tags: string[]; photos: string[]
}
export interface AlbumPhoto { src: string; caption: string; date: string }
export interface Album { id: string; title: string; desc: string; cover: string; photos: AlbumPhoto[] }
export interface Place { id: string; name: string; lat: number; lng: number; date: string; note: string; timelineId?: string }
export interface Wish { id: string; title: string; category: string; done: boolean; doneDate?: string; note: string }
export interface Milestone { id: string; title: string; date: string; repeat: 'yearly' | 'once' }
interface PhotoMeta { ext?: string; w: number; h: number; takenAt?: string; up?: boolean }

/** 管理后台保存过的内容(服务器 /api/u/<用户名>/content)。取不到(纯静态部署、本地没开后端)就用打包进来的默认内容。 */
/** 全站设置(服务器 /api/site,或随站点内容一起返回) */
export interface SiteSettings { guestbook: boolean; icp: string; police: string }

interface Remote {
  user?: { id: number; username: string }
  site?: SiteSettings
  profile?: Profile; timeline?: TimelineEntry[]; albums?: Album[]; places?: Place[]
  wishlist?: Wish[]; milestones?: Milestone[]; photos?: Record<string, PhotoMeta>
}
/** 'portal' 入口页 · 'site' 某个人的站点 · 'missing' 这个用户名不存在(或已被停用) */
export type SiteState = 'portal' | 'site' | 'missing'

async function getJson(url: string): Promise<{ status: number; body: unknown }> {
  try {
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) })
    if (!(res.headers.get('content-type') || '').includes('json')) return { status: res.ok ? 200 : res.status, body: {} }
    return { status: res.status, body: await res.json() }
  } catch {
    return { status: 0, body: {} }
  }
}
async function loadSite(): Promise<{ state: SiteState; remote: Remote }> {
  if (DEMO) return { state: 'site', remote: {} } // 演示站没有后端,直接用打包进来的示例内容
  if (!siteUser) return { state: 'portal', remote: {} }
  const { status, body } = await getJson(`/api/u/${siteUser}/content`)
  if (status === 404) return { state: 'missing', remote: {} }
  return { state: 'site', remote: status === 200 ? (body as Remote) : {} }
}
const loaded = await loadSite()
const remote = loaded.remote
export const siteState: SiteState = loaded.state
/** 当前站点主人的用户 id(照片文件放在 /uploads/<id>/ 下) */
export const siteUid = remote.user?.id ?? 0
/** 留言板开关和备案号;后端不可用时默认开着留言板、不显示备案号 */
export const siteSettings: SiteSettings = {
  guestbook: !DEMO, icp: '', police: '', // 演示站没有后端,关掉留言板
  ...(remote.site ?? (siteState === 'site' ? {} : ((await getJson('/api/site')).body as Partial<SiteSettings>))),
}

export const profile = (remote.profile ?? (siteUser && !DEMO ? { ...profileJson, name: siteUser, owner: siteUser, siteTitle: `${siteUser} · 生活点滴` } : profileJson)) as Profile
export const timeline = [...((remote.timeline ?? timelineJson) as TimelineEntry[])].sort((a, b) => b.date.localeCompare(a.date))
export const albums = (remote.albums ?? albumsJson) as Album[]
export const places = [...((remote.places ?? placesJson) as Place[])].sort((a, b) => a.date.localeCompare(b.date))
export const wishlist = (remote.wishlist ?? wishlistJson) as Wish[]
export const milestones = (remote.milestones ?? milestonesJson) as Milestone[]
const photoMeta: Record<string, PhotoMeta> = { ...(photosJson as Record<string, PhotoMeta>), ...remote.photos }

export type PhotoSize = 'thumb' | 'medium' | 'full'
/** 照片 id -> 地址。后台上传的在 /uploads/<用户id>/;放进 public/photos 的由 scripts/make-thumbs.mjs 生成缩略图 */
export function photoUrl(id: string, size: PhotoSize = 'medium'): string {
  const m = photoMeta[id]
  if (m?.up) return `/uploads/${siteUid}/${id}-${size}.webp`
  const base = import.meta.env.BASE_URL // 普通部署是 '/',演示站在子路径下
  if (size === 'full') return `${base}photos/${id}${m?.ext ?? '.jpg'}`
  return `${base}photos/${size}/${id}.webp`
}
export function photoRatio(id: string): number {
  const m = photoMeta[id]
  return m ? m.w / m.h : 1.5
}

/** 全部不重复的照片 id（时光轴 + 相册） */
export const allPhotoIds: string[] = [...new Set([
  ...timeline.flatMap(t => t.photos),
  ...albums.flatMap(a => a.photos.map(p => p.src)),
])]

export function formatDate(d: string): string {
  if (!d) return ''
  const [y, m, day] = d.split('-')
  return `${y}.${m}.${day}`
}

const DAY = 86400000
/** 距离下一次发生还有多少天（今天 = 0）；once 且已过去返回负数 */
export function daysUntil(m: Milestone, now = new Date()): number {
  const [y, mo, d] = m.date.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  if (m.repeat === 'once') return Math.round((new Date(y, mo - 1, d).getTime() - today) / DAY)
  let next = new Date(now.getFullYear(), mo - 1, d).getTime()
  if (next < today) next = new Date(now.getFullYear() + 1, mo - 1, d).getTime()
  return Math.round((next - today) / DAY)
}
export function daysSince(date: string, now = new Date()): number {
  const [y, mo, d] = date.split('-').map(Number)
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime()
  return Math.floor((today - new Date(y, mo - 1, d).getTime()) / DAY)
}
export function nextMilestone(now = new Date()): { m: Milestone; days: number } | null {
  let best: { m: Milestone; days: number } | null = null
  for (const m of milestones) {
    const days = daysUntil(m, now)
    if (days < 0) continue
    if (!best || days < best.days) best = { m, days }
  }
  return best
}
