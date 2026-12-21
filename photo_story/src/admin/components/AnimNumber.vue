<script setup lang="ts">
// 数字滚动:值变化时在 0.7 秒内缓动过去(尊重“减少动态效果”设置)
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ value: number; decimals?: number; suffix?: string }>(), { decimals: 0, suffix: '' })
const shown = ref(0)
let raf = 0
const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

function to(target: number) {
  cancelAnimationFrame(raf)
  if (reduce) { shown.value = target; return }
  const from = shown.value
  const t0 = performance.now()
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / 700)
    shown.value = from + (target - from) * (1 - Math.pow(1 - k, 3))
    if (k < 1) raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
}
watch(() => props.value, (v) => to(Number.isFinite(v) ? v : 0), { immediate: true })
onBeforeUnmount(() => cancelAnimationFrame(raf))

const text = computed(() => shown.value.toLocaleString('zh-CN', { minimumFractionDigits: props.decimals, maximumFractionDigits: props.decimals }))
</script>

<template><span class="anim-num">{{ text }}<small v-if="suffix">{{ suffix }}</small></span></template>

<style scoped>
.anim-num { font-variant-numeric: tabular-nums; }
.anim-num small { font-size: .5em; margin-left: .2em; color: var(--muted); letter-spacing: .04em; font-weight: 500; }
</style>
