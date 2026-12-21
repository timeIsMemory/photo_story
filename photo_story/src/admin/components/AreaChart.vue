<script setup lang="ts">
// 手写 SVG 面积图:平滑曲线 + 渐变填充 + 发光描边 + 悬停十字线和提示。支持多条曲线;mini 模式只画曲线(给 KPI 卡片当迷你趋势)。
import { computed, ref } from 'vue'

export interface Line { name: string; color: string; values: number[] }

const props = withDefaults(defineProps<{
  lines: Line[]; labels?: string[]; height?: number; mini?: boolean; animate?: boolean
  max?: number; format?: (n: number) => string
}>(), { labels: () => [], height: 180, mini: false, animate: true, format: (n: number) => String(Math.round(n * 10) / 10) })

const W = 600
const uid = `g${Math.random().toString(36).slice(2, 8)}`
const PAD = 8
const n = computed(() => Math.max(0, ...props.lines.map((l) => l.values.length)))
const top = computed(() => {
  if (props.max) return props.max
  const m = Math.max(0, ...props.lines.flatMap((l) => l.values))
  if (m <= 0) return 1
  const p = Math.pow(10, Math.floor(Math.log10(m)))
  return Math.ceil(m / p * 1.15 * 2) / 2 * p // 向上取到 1 / 1.5 / 2 / 2.5 …的整齐刻度
})
const X = (i: number) => (n.value <= 1 ? W / 2 : (i / (n.value - 1)) * W)
const Y = (v: number) => props.height - PAD - (Math.max(0, v) / top.value) * (props.height - PAD * 2)

/** Catmull-Rom → 三次贝塞尔,y 夹在画布内,避免曲线冲出底部 */
function smooth(pts: [number, number][]) {
  if (pts.length < 2) return ''
  const clampY = (y: number) => Math.min(props.height - PAD, Math.max(PAD, y))
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2
    const c1: [number, number] = [p1[0] + (p2[0] - p0[0]) / 6, clampY(p1[1] + (p2[1] - p0[1]) / 6)]
    const c2: [number, number] = [p2[0] - (p3[0] - p1[0]) / 6, clampY(p2[1] - (p3[1] - p1[1]) / 6)]
    d += `C${c1[0].toFixed(1)},${c1[1].toFixed(1)} ${c2[0].toFixed(1)},${c2[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)}`
  }
  return d
}
const paths = computed(() => props.lines.map((l, k) => {
  const pts = l.values.map((v, i) => [X(i), Y(v)] as [number, number])
  const line = smooth(pts)
  const area = line && `${line}L${pts[pts.length - 1][0].toFixed(1)},${props.height}L${pts[0][0].toFixed(1)},${props.height}Z`
  return { line, area, color: l.color, name: l.name, k }
}))
const grid = computed(() => [0.25, 0.5, 0.75].map((f) => ({ y: PAD + f * (props.height - PAD * 2), label: props.format(top.value * (1 - f)) })))

// ---- 悬停 ----
const hover = ref<number | null>(null)
const box = ref<HTMLElement | null>(null)
function move(e: PointerEvent) {
  const r = box.value?.getBoundingClientRect()
  if (!r || n.value < 1) return
  const f = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
  hover.value = n.value <= 1 ? 0 : Math.round(f * (n.value - 1))
}
const hx = computed(() => (hover.value === null ? 0 : (X(hover.value) / W) * 100))
const tipSide = computed(() => (hx.value > 60 ? 'left' : 'right'))
</script>

<template>
  <div ref="box" class="area" :class="{ mini }" :style="{ height: height + 'px' }" @pointermove="!mini && move($event)" @pointerleave="hover = null">
    <svg :viewBox="`0 0 ${W} ${height}`" preserveAspectRatio="none" :class="{ reveal: animate }" aria-hidden="true">
      <defs>
        <linearGradient v-for="p in paths" :id="`${uid}-${p.k}`" :key="p.k" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" :stop-color="p.color" stop-opacity=".42" />
          <stop offset="1" :stop-color="p.color" stop-opacity="0" />
        </linearGradient>
      </defs>
      <template v-if="!mini">
        <line v-for="g in grid" :key="g.y" x1="0" :x2="W" :y1="g.y" :y2="g.y" class="grid" />
      </template>
      <template v-for="p in paths" :key="p.k">
        <path v-if="p.area" :d="p.area" :fill="`url(#${uid}-${p.k})`" />
        <path v-if="p.line" :d="p.line" fill="none" :stroke="p.color" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" class="stroke" :style="{ filter: `drop-shadow(0 0 4px ${p.color})` }" />
      </template>
    </svg>
    <template v-if="!mini">
      <span v-for="g in grid" :key="g.y" class="ylab" :style="{ top: (g.y / height) * 100 + '%' }">{{ g.label }}</span>
      <p v-if="n < 2" class="wait">数据收集中…</p>
      <template v-if="hover !== null">
        <i class="vline" :style="{ left: hx + '%' }"></i>
        <i v-for="l in lines" :key="l.name" class="dot" :style="{ left: hx + '%', top: (Y(l.values[hover] ?? 0) / height) * 100 + '%', '--c': l.color }"></i>
        <div class="tip" :class="tipSide" :style="{ left: hx + '%' }">
          <b>{{ labels[hover] ?? '' }}</b>
          <span v-for="l in lines" :key="l.name"><i :style="{ background: l.color }"></i>{{ l.name }} <em>{{ format(l.values[hover] ?? 0) }}</em></span>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.area { position: relative; width: 100%; touch-action: pan-y; }
svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
.reveal { animation: reveal 1.1s cubic-bezier(.3, .7, .2, 1) both; }
@keyframes reveal { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(-10% -2% -10% -2%); } }
.grid { stroke: rgba(127, 183, 196, .1); stroke-dasharray: 3 5; vector-effect: non-scaling-stroke; }
.ylab { position: absolute; left: 4px; transform: translateY(-110%); font: 10px / 1 var(--mono); color: var(--dim); pointer-events: none; }
.wait { position: absolute; inset: 0; display: grid; place-items: center; color: var(--dim); font: 12px var(--mono); letter-spacing: .12em; }
.vline { position: absolute; top: 0; bottom: 0; width: 1px; background: linear-gradient(transparent, rgba(236, 232, 221, .5), transparent); pointer-events: none; }
.dot { position: absolute; width: 9px; height: 9px; margin: -4.5px 0 0 -4.5px; border-radius: 50%; background: var(--c); box-shadow: 0 0 0 3px rgba(7, 11, 16, .9), 0 0 12px var(--c); pointer-events: none; }
.tip { position: absolute; top: 4px; z-index: 2; display: grid; gap: 3px; padding: 8px 11px; background: rgba(7, 11, 16, .92); border: 1px solid var(--line); border-radius: 8px; font: 12px / 1.3 var(--mono); white-space: nowrap; pointer-events: none; backdrop-filter: blur(6px); }
.tip.right { transform: translateX(14px); }
.tip.left { transform: translateX(calc(-100% - 14px)); }
.tip b { color: var(--muted); font-weight: 500; letter-spacing: .08em; }
.tip span { display: flex; align-items: center; gap: 6px; color: var(--muted); }
.tip span i { width: 8px; height: 8px; border-radius: 2px; }
.tip em { font-style: normal; color: var(--paper); margin-left: auto; padding-left: 10px; }
@media (prefers-reduced-motion: reduce) { .reveal { animation: none; } }
</style>
