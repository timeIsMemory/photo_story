<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { closeLightbox, lightbox } from '../lightbox'

const item = computed(() => lightbox.items[lightbox.index])
const many = computed(() => lightbox.items.length > 1)
const loaded = ref(false)

function go(d: number) {
  const n = lightbox.items.length
  if (n < 2) return
  loaded.value = false
  lightbox.index = (lightbox.index + d + n) % n
}
function onKey(e: KeyboardEvent) {
  if (!lightbox.open) return
  if (e.key === 'Escape') closeLightbox()
  else if (e.key === 'ArrowRight') go(1)
  else if (e.key === 'ArrowLeft') go(-1)
}
let startX = 0
function onTouchStart(e: TouchEvent) { startX = e.touches[0].clientX }
function onTouchEnd(e: TouchEvent) {
  const dx = e.changedTouches[0].clientX - startX
  if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1)
}

watch(() => lightbox.open, (open) => {
  document.documentElement.style.overflow = open ? 'hidden' : ''
  if (open) { loaded.value = false; addEventListener('keydown', onKey) } else removeEventListener('keydown', onKey)
})
onBeforeUnmount(() => removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition name="lb">
      <div v-if="lightbox.open && item" class="lightbox" role="dialog" aria-modal="true" aria-label="照片预览" @click.self="closeLightbox" @touchstart.passive="onTouchStart" @touchend.passive="onTouchEnd">
        <button class="lb-close" aria-label="关闭" @click="closeLightbox">✕</button>
        <button v-if="many" class="lb-nav prev" aria-label="上一张" @click="go(-1)">‹</button>
        <figure @click.self="closeLightbox">
          <img v-if="item.thumb" class="lb-thumb" :src="item.thumb" alt="" aria-hidden="true" />
          <img :key="item.src" class="lb-img" :class="{ ready: loaded }" :src="item.src" :alt="item.caption || '照片'" @load="loaded = true" />
          <figcaption>
            <span v-if="item.caption">{{ item.caption }}</span>
            <small v-if="item.meta">{{ item.meta }}</small>
            <small v-if="many">{{ lightbox.index + 1 }} / {{ lightbox.items.length }}</small>
            <a v-if="item.full" :href="item.full" target="_blank" rel="noopener">查看原图</a>
          </figcaption>
        </figure>
        <button v-if="many" class="lb-nav next" aria-label="下一张" @click="go(1)">›</button>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.lightbox { position: fixed; inset: 0; z-index: 200; display: grid; place-items: center; background: rgba(4, 7, 10, .93); backdrop-filter: blur(10px); }
figure { margin: 0; position: relative; max-width: min(92vw, 1500px); max-height: 88vh; display: grid; justify-items: center; gap: 14px; }
.lb-img, .lb-thumb { max-width: 100%; max-height: 78vh; object-fit: contain; border-radius: 4px; }
.lb-thumb { position: absolute; top: 0; filter: blur(14px); opacity: .5; }
.lb-img { position: relative; opacity: 0; transition: opacity .4s; }
.lb-img.ready { opacity: 1; }
figcaption { display: flex; gap: 16px; align-items: baseline; flex-wrap: wrap; justify-content: center; font-family: var(--cn); color: var(--paper); }
figcaption small, figcaption a { font: 11px / 1 var(--mono); letter-spacing: .16em; color: var(--muted); }
figcaption a:hover { color: var(--ember); }
.lb-close, .lb-nav { position: absolute; z-index: 2; width: 48px; height: 48px; border-radius: 50%; border: 1px solid var(--line); background: rgba(7, 11, 16, .6); font-size: 22px; line-height: 1; transition: background .2s; }
.lb-close:hover, .lb-nav:hover { background: rgba(127, 183, 196, .2); }
.lb-close { top: 22px; right: 22px; font-size: 16px; }
.lb-nav { top: 50%; transform: translateY(-50%); }
.lb-nav.prev { left: 22px; } .lb-nav.next { right: 22px; }
.lb-enter-active, .lb-leave-active { transition: opacity .3s; }
.lb-enter-from, .lb-leave-to { opacity: 0; }
@media (max-width: 760px) { .lb-nav { top: auto; bottom: 22px; transform: none; } .lb-nav.prev { left: 22px; } .lb-nav.next { right: 22px; } }
</style>
