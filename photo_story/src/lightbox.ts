import { reactive } from 'vue'

export interface LightboxItem { src: string; thumb?: string; full?: string; caption?: string; meta?: string }

/** 全局灯箱状态；组件在 App.vue 里挂一次，页面里只需要调用 openLightbox */
export const lightbox = reactive<{ open: boolean; items: LightboxItem[]; index: number }>({ open: false, items: [], index: 0 })

export function openLightbox(items: LightboxItem[], index = 0) {
  lightbox.items = items
  lightbox.index = Math.min(Math.max(0, index), items.length - 1)
  lightbox.open = true
}
export function closeLightbox() { lightbox.open = false }
