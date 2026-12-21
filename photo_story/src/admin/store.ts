// 后台的共享状态:各份内容文档、照片清单、保存/还原、提示
import { computed, reactive, ref } from 'vue'
import profileJson from '../../content/profile.json'
import timelineJson from '../../content/timeline.json'
import albumsJson from '../../content/albums.json'
import placesJson from '../../content/places.json'
import wishlistJson from '../../content/wishlist.json'
import milestonesJson from '../../content/milestones.json'
import bundledPhotos from '../../content/photos.generated.json'
import { api, type Me } from './api'
import type { Album, Milestone, Place, Profile, TimelineEntry, Wish } from '../data'

export type Key = 'profile' | 'timeline' | 'albums' | 'places' | 'wishlist' | 'milestones'
/** 当前登录的账号(来自 /api/admin/me) */
export const me = ref<Me | null>(null)

export interface PhotoInfo { w: number; h: number; takenAt?: string; up?: boolean; uploadedAt?: string }

const defaults = (): Record<Key, unknown> => ({
  profile: profileJson, timeline: timelineJson, albums: albumsJson,
  places: placesJson, wishlist: wishlistJson, milestones: milestonesJson,
})
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v))

export const docs = reactive({
  profile: clone(profileJson) as Profile,
  timeline: clone(timelineJson) as TimelineEntry[],
  albums: clone(albumsJson) as Album[],
  places: clone(placesJson) as Place[],
  wishlist: clone(wishlistJson) as Wish[],
  milestones: clone(milestonesJson) as Milestone[],
})
/** 每份文档最近一次“已保存”的快照,用来判断有没有未保存的修改 */
const snapshot = reactive<Record<Key, string>>({ profile: '', timeline: '', albums: '', places: '', wishlist: '', milestones: '' })
/** 服务器上还没保存过这份内容(正在使用打包进去的默认内容) */
export const usingDefault = reactive<Record<Key, boolean>>({ profile: true, timeline: true, albums: true, places: true, wishlist: true, milestones: true })
export const photos = reactive<Record<string, PhotoInfo>>({})
export const loaded = ref(false)

export const isDirty = (key: Key) => JSON.stringify(docs[key]) !== snapshot[key]
export const anyDirty = computed(() => (Object.keys(docs) as Key[]).some(isDirty))

function assign(key: Key, value: unknown) {
  ;(docs as Record<Key, unknown>)[key] = clone(value)
  snapshot[key] = JSON.stringify(docs[key])
}

export async function loadAll() {
  const remote = await api<Partial<Record<Key, unknown>> & { photos: Record<string, PhotoInfo> }>('GET', '/api/admin/content')
  const base = defaults()
  for (const key of Object.keys(base) as Key[]) {
    usingDefault[key] = remote[key] === undefined
    assign(key, remote[key] ?? base[key])
  }
  for (const k of Object.keys(photos)) delete photos[k]
  Object.assign(photos, bundledPhotos, remote.photos)
  loaded.value = true
}

export async function save(...keys: Key[]) {
  for (const key of keys) {
    if (!isDirty(key) && !usingDefault[key]) continue
    const res = await api<{ value: unknown }>('PUT', `/api/admin/content/${key}`, docs[key])
    assign(key, res.value) // 用服务器清洗后的结果覆盖,所见即所存
    usingDefault[key] = false
  }
}
export function revert(...keys: Key[]) {
  for (const key of keys) assign(key, JSON.parse(snapshot[key]))
}
/** 把某份文档清空成“真正的空” */
export function clearDoc(key: Exclude<Key, 'profile'>) {
  ;(docs[key] as unknown[]).splice(0)
}

// ---- 照片相关的小工具 ----
export function thumbUrl(id: string): string {
  return photos[id]?.up ? `/uploads/${me.value?.id}/${id}-thumb.webp` : `/photos/thumb/${id}.webp`
}
export function mediumUrl(id: string): string {
  return photos[id]?.up ? `/uploads/${me.value?.id}/${id}-medium.webp` : `/photos/medium/${id}.webp`
}
export const isBundled = (id: string) => !photos[id]?.up
/** 按拍摄日期倒序的照片 id 列表 */
export const photoIds = computed(() =>
  Object.keys(photos).sort((a, b) => (photos[b].takenAt ?? '').localeCompare(photos[a].takenAt ?? '') || b.localeCompare(a)),
)
/** 上传日期(本地时区的 YYYY-MM-DD),没有则返回空串 */
export function uploadDay(id: string): string {
  const t = photos[id]?.uploadedAt
  if (!t) return ''
  const d = new Date(t)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
/** 某张照片被时光轴/相册引用了几次 */
export function usageOf(id: string): number {
  return docs.timeline.reduce((n, t) => n + t.photos.filter((p) => p === id).length, 0)
    + docs.albums.reduce((n, a) => n + a.photos.filter((p) => p.src === id).length, 0)
}

// ---- 通用小工具 ----
export const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`
/** 把第 from 项移到第 to 项的位置(都是 0 开始的下标,越界会被夹到首/尾) */
export function moveTo<T>(arr: T[], from: number, to: number) {
  const target = Math.max(0, Math.min(arr.length - 1, to))
  if (from === target || from < 0 || from >= arr.length) return
  const [item] = arr.splice(from, 1)
  arr.splice(target, 0, item)
}
export function move<T>(arr: T[], i: number, delta: number) {
  const j = i + delta
  if (j < 0 || j >= arr.length) return
  ;[arr[i], arr[j]] = [arr[j], arr[i]]
}

// ---- 提示条 ----
export const toasts = reactive<{ id: number; text: string; kind: 'ok' | 'err' }[]>([])
let seq = 0
export function toast(text: string, kind: 'ok' | 'err' = 'ok') {
  const id = ++seq
  toasts.push({ id, text, kind })
  setTimeout(() => { const i = toasts.findIndex((t) => t.id === id); if (i >= 0) toasts.splice(i, 1) }, kind === 'err' ? 6000 : 2400)
}
