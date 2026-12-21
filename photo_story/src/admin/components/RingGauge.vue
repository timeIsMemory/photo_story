<script setup lang="ts">
// 仪表环:270° 的刻度环 + 发光弧线,颜色按高低自动在 青 / 琥珀 / 玫红 之间切换
import { computed } from 'vue'

const props = withDefaults(defineProps<{
  percent: number; label: string; value: string; sub?: string
  warnAt?: number; badAt?: number
}>(), { sub: '', warnAt: 70, badAt: 90 })

const R = 48
const C = 2 * Math.PI * R
const ARC = C * 0.75
const pct = computed(() => Math.max(0, Math.min(100, Number.isFinite(props.percent) ? props.percent : 0)))
const color = computed(() => (pct.value >= props.badAt ? 'var(--rose)' : pct.value >= props.warnAt ? 'var(--ember)' : 'var(--sea)'))
const dash = computed(() => `${(ARC * pct.value) / 100} ${C}`)

const ticks = Array.from({ length: 41 }, (_, i) => {
  const a = ((135 + i * 6.75) * Math.PI) / 180
  const major = i % 5 === 0
  const r2 = major ? 51 : 53
  return { i, major, x1: 60 + Math.cos(a) * 57, y1: 60 + Math.sin(a) * 57, x2: 60 + Math.cos(a) * r2, y2: 60 + Math.sin(a) * r2 }
})
const lit = (i: number) => (i / 40) * 100 <= pct.value
</script>

<template>
  <figure class="ring" :style="{ '--c': color }">
    <svg viewBox="0 0 120 120" role="img" :aria-label="`${label} ${value}`">
      <g stroke-linecap="round">
        <line v-for="t in ticks" :key="t.i" :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" class="tick" :class="{ on: lit(t.i), major: t.major }" />
      </g>
      <circle cx="60" cy="60" :r="R - 8" class="inner" />
      <g transform="rotate(135 60 60)" fill="none" stroke-linecap="round">
        <circle cx="60" cy="60" :r="R - 8" class="track" :stroke-dasharray="`${(C - 8 * 2 * Math.PI) * 0.75} ${C}`" />
        <circle cx="60" cy="60" :r="R - 8" class="bar" :style="{ strokeDasharray: `${((C - 8 * 2 * Math.PI) * 0.75 * pct) / 100} ${C}` }" />
      </g>
    </svg>
    <figcaption>
      <b>{{ value }}</b>
      <span>{{ label }}</span>
      <em v-if="sub">{{ sub }}</em>
    </figcaption>
  </figure>
</template>

<style scoped>
.ring { position: relative; margin: 0; aspect-ratio: 1; width: 100%; max-width: 200px; justify-self: center; }
svg { width: 100%; height: 100%; overflow: visible; }
.tick { stroke: rgba(127, 183, 196, .16); stroke-width: 1; transition: stroke .5s, filter .5s; }
.tick.major { stroke-width: 1.6; }
.tick.on { stroke: var(--c); filter: drop-shadow(0 0 2px var(--c)); }
.inner { fill: rgba(127, 183, 196, .03); stroke: none; }
.track { stroke: rgba(127, 183, 196, .1); stroke-width: 7; }
.bar { stroke: var(--c); stroke-width: 7; transition: stroke-dasharray .9s cubic-bezier(.2, .8, .2, 1), stroke .5s; filter: drop-shadow(0 0 5px var(--c)); }
.ring figcaption { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; gap: 2px; padding: 4px 0 0; flex-wrap: nowrap; font: inherit; color: inherit; }
.ring figcaption b { display: block; font: 600 clamp(20px, 2.1vw, 26px) / 1 var(--mono); letter-spacing: -.02em; color: var(--paper); text-shadow: 0 0 14px var(--c); }
.ring figcaption span { display: block; font: 11px / 1.2 var(--mono); letter-spacing: .18em; color: var(--muted); text-transform: uppercase; margin-top: 6px; }
.ring figcaption em { display: block; font: normal 11px / 1.2 var(--mono); color: var(--dim); }
@media (prefers-reduced-motion: reduce) { .bar, .tick { transition: none; } }
</style>
