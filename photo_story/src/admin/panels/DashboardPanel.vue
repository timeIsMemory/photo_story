<script setup lang="ts">
// 看板:访客统计(所有人)+ 服务器实时状态(仅管理员)。纯手写 SVG/CSS,没有引入任何图表库。
import { computed, onActivated, onBeforeUnmount, onDeactivated, reactive, ref, watch } from 'vue'
import { api, type SystemStats, type VisitsResponse } from '../api'
import { me } from '../store'
import AnimNumber from '../components/AnimNumber.vue'
import AreaChart, { type Line } from '../components/AreaChart.vue'
import RingGauge from '../components/RingGauge.vue'

const SEA = '#7fb7c4'
const EMBER = '#e0a96d'
const ROSE = '#d98a7c'
const LAV = '#a99bd9'

const isAdmin = computed(() => me.value?.role === 'admin')
const range = ref<7 | 30 | 90>(30)
const scope = ref<'all' | number>('all')
const visits = ref<VisitsResponse | null>(null)
const userOptions = ref<{ id: number; username: string }[]>([])
const sys = ref<SystemStats | null>(null)
const problem = ref('')
const updatedAt = ref('')

// ---- 实时曲线的滚动缓冲(最近 40 次采样) ----
const KEEP = 40
const live = reactive({ t: [] as string[], cpu: [] as number[], mem: [] as number[], rx: [] as number[], tx: [] as number[], ping: [] as number[] })
const push = (arr: number[] | string[], v: number | string) => { (arr as (number | string)[]).push(v); if (arr.length > KEEP) arr.shift() }

// ---- 取数 ----
async function loadVisits() {
  try {
    const q = `days=90${isAdmin.value ? `&user=${scope.value}` : ''}`
    const r = await api<VisitsResponse>('GET', `/api/admin/visits?${q}`)
    visits.value = r
    if (r.byUser) userOptions.value = r.byUser.map((u) => ({ id: u.id, username: u.username }))
  } catch (e) {
    problem.value = (e as Error).message
  }
}
async function loadSystem() {
  if (!isAdmin.value) return
  const t0 = performance.now()
  try {
    const r = await api<SystemStats>('GET', '/api/admin/system')
    const ping = performance.now() - t0
    sys.value = r
    push(live.t, new Date().toLocaleTimeString('zh-CN', { hour12: false }))
    push(live.cpu, r.cpu.percent)
    push(live.mem, (r.memory.used / r.memory.total) * 100)
    push(live.rx, r.net.rxBps)
    push(live.tx, r.net.txBps)
    push(live.ping, ping)
    updatedAt.value = live.t[live.t.length - 1]
    problem.value = ''
  } catch (e) {
    problem.value = (e as Error).message
  }
}

let timerSys = 0
let timerVis = 0
function start() {
  stop()
  void loadVisits()
  void loadSystem()
  timerSys = window.setInterval(() => { if (!document.hidden) void loadSystem() }, 3000)
  timerVis = window.setInterval(() => { if (!document.hidden) void loadVisits() }, 30000)
}
function stop() { clearInterval(timerSys); clearInterval(timerVis) }
// 后台各页签用 KeepAlive 缓存:切走时停止轮询,切回来再开始
onActivated(start)
onDeactivated(stop)
onBeforeUnmount(stop)
watch(scope, () => void loadVisits())

// ---- 访客数据 ----
const series = computed(() => (visits.value?.series ?? []).slice(-range.value))
const sumViews = computed(() => series.value.reduce((n, d) => n + d.views, 0))
const sumVisitors = computed(() => series.value.reduce((n, d) => n + d.visitors, 0))
const today = computed(() => visits.value?.today ?? { day: '', views: 0, visitors: 0 })
const yesterday = computed(() => { const s = visits.value?.series ?? []; return s[s.length - 2] ?? { views: 0, visitors: 0 } })
const dayLabels = computed(() => series.value.map((d) => d.day.slice(5)))
const visitLines = computed<Line[]>(() => [
  { name: '浏览', color: SEA, values: series.value.map((d) => d.views) },
  { name: '访客', color: EMBER, values: series.value.map((d) => d.visitors) },
])
const miniVisitors = computed<Line[]>(() => [{ name: '访客', color: EMBER, values: series.value.map((d) => d.visitors) }])
const miniViews = computed<Line[]>(() => [{ name: '浏览', color: SEA, values: series.value.map((d) => d.views) }])
const miniSumV = computed<Line[]>(() => [{ name: '访客', color: LAV, values: series.value.map((d) => d.visitors) }])
const miniTotal = computed<Line[]>(() => {
  let acc = 0
  return [{ name: '累计', color: SEA, values: (visits.value?.series ?? []).map((d) => (acc += d.views)) }]
})
function delta(now: number, prev: number) {
  if (now === prev) return { text: '— 与昨日持平', cls: 'flat' }
  if (prev === 0) return { text: '▲ 新增', cls: 'up' }
  const p = Math.round(((now - prev) / prev) * 100)
  return { text: `${p > 0 ? '▲' : '▼'} ${Math.abs(p)}% 较昨日`, cls: p > 0 ? 'up' : 'down' }
}
const dVisitors = computed(() => delta(today.value.visitors, yesterday.value.visitors))
const dViews = computed(() => delta(today.value.views, yesterday.value.views))

// 热力图:最近 90 天,按周一为一周的开头排成列
const heat = computed(() => {
  const s = visits.value?.series ?? []
  if (!s.length) return { cells: [] as { day: string; views: number; lvl: number; blank: boolean; today: boolean }[], cols: 0 }
  const lead = (new Date(s[0].day + 'T00:00:00Z').getUTCDay() + 6) % 7
  const max = Math.max(1, ...s.map((d) => d.views))
  const cells = [
    ...Array.from({ length: lead }, () => ({ day: '', views: 0, lvl: 0, blank: true, today: false })),
    ...s.map((d, i) => ({ day: d.day, views: d.views, lvl: d.views ? Math.max(1, Math.ceil((d.views / max) * 4)) : 0, blank: false, today: i === s.length - 1 })),
  ]
  return { cells, cols: Math.ceil(cells.length / 7) }
})
const rankMax = computed(() => Math.max(1, ...(visits.value?.byUser ?? []).map((u) => u.views)))

// ---- 服务器数据 ----
const fmtBytes = (b: number) => {
  if (b < 1024) return `${b.toFixed(0)} B`
  const u = ['KB', 'MB', 'GB', 'TB']
  let i = -1
  do { b /= 1024; i++ } while (b >= 1024 && i < 3)
  return `${b >= 100 ? b.toFixed(0) : b.toFixed(1)} ${u[i]}`
}
const fmtRate = (b: number) => `${fmtBytes(b)}/s`
const fmtMs = (n: number) => (n < 10 ? n.toFixed(1) : Math.round(n).toString()) + ' ms'
const fmtUp = (s: number) => {
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return d ? `${d} 天 ${h} 小时` : h ? `${h} 小时 ${m} 分` : `${m} 分钟`
}
const memPct = computed(() => (sys.value ? (sys.value.memory.used / sys.value.memory.total) * 100 : 0))
const diskPct = computed(() => (sys.value?.disk ? ((sys.value.disk.total - sys.value.disk.free) / sys.value.disk.total) * 100 : 0))
const p95Pct = computed(() => Math.min(100, ((sys.value?.api.p95Ms ?? 0) / 500) * 100))
const cpuMemLines = computed<Line[]>(() => [
  { name: 'CPU', color: SEA, values: live.cpu },
  { name: '内存', color: EMBER, values: live.mem },
])
const netLines = computed<Line[]>(() => [
  { name: '下行', color: SEA, values: live.rx },
  { name: '上行', color: LAV, values: live.tx },
])
const pingLines = computed<Line[]>(() => [{ name: '往返', color: ROSE, values: live.ping }])
const perMinMax = computed(() => Math.max(1, ...(sys.value?.api.perMinute ?? [0])))
</script>

<template>
  <section class="dash">
    <header class="head">
      <div>
        <h2><span class="live"><i></i>LIVE</span>看板 <small>MISSION CONTROL</small></h2>
        <p class="hint">
          <template v-if="isAdmin">服务器状态每 3 秒刷新一次<template v-if="updatedAt">,上次更新 {{ updatedAt }}</template>。</template>
          <template v-else>这里是你自己站点的访问情况。</template>
          访问统计按北京时间计算;你自己登录时看自己的站点不计入。
        </p>
        <p v-if="problem" class="err">{{ problem }}</p>
      </div>
      <div class="ctl">
        <select v-if="isAdmin" v-model="scope" aria-label="统计范围">
          <option value="all">全部站点合计</option>
          <option v-for="u in userOptions" :key="u.id" :value="u.id">{{ u.username }}</option>
        </select>
        <div class="seg" role="tablist" aria-label="时间范围">
          <button v-for="r in ([7, 30, 90] as const)" :key="r" :class="{ on: range === r }" @click="range = r">{{ r }} 天</button>
        </div>
      </div>
    </header>

    <!-- ===== 访客 ===== -->
    <h3 class="sec"><i></i>访客 <small>TRAFFIC</small></h3>
    <div class="kpis">
      <article class="card kpi">
        <span class="k">今日访客</span>
        <strong><AnimNumber :value="today.visitors" /></strong>
        <em :class="dVisitors.cls">{{ dVisitors.text }}</em>
        <AreaChart class="mini" :lines="miniVisitors" :height="44" mini :animate="false" />
      </article>
      <article class="card kpi">
        <span class="k">今日浏览</span>
        <strong><AnimNumber :value="today.views" /></strong>
        <em :class="dViews.cls">{{ dViews.text }}</em>
        <AreaChart class="mini" :lines="miniViews" :height="44" mini :animate="false" />
      </article>
      <article class="card kpi">
        <span class="k">近 {{ range }} 天访客</span>
        <strong><AnimNumber :value="sumVisitors" /></strong>
        <em class="flat">每天去重后累加</em>
        <AreaChart class="mini" :lines="miniSumV" :height="44" mini :animate="false" />
      </article>
      <article class="card kpi">
        <span class="k">累计浏览</span>
        <strong><AnimNumber :value="visits?.total ?? 0" /></strong>
        <em class="flat">近 {{ range }} 天共 {{ sumViews.toLocaleString('zh-CN') }} 次</em>
        <AreaChart class="mini" :lines="miniTotal" :height="44" mini :animate="false" />
      </article>
    </div>

    <div class="row2">
      <article class="card">
        <div class="ct"><b>浏览与访客趋势</b><span class="legend"><i :style="{ background: SEA }"></i>浏览<i :style="{ background: EMBER }"></i>访客</span></div>
        <AreaChart :key="`${range}-${scope}-${series.length}`" :lines="visitLines" :labels="dayLabels" :height="236" :format="(n: number) => Math.round(n).toLocaleString('zh-CN')" />
      </article>
      <article class="card">
        <div class="ct"><b>近 90 天热力图</b><span class="hint">越亮浏览越多</span></div>
        <div class="heat" :style="{ gridTemplateColumns: `repeat(${heat.cols}, minmax(0, 1fr))` }">
          <i v-for="(c, i) in heat.cells" :key="i" class="cell" :class="[`l${c.lvl}`, { blank: c.blank, today: c.today }]" :style="{ '--i': i }"
             :title="c.blank ? '' : `${c.day}:${c.views} 次浏览`"></i>
        </div>
        <div class="scale"><span>少</span><i class="cell l0"></i><i class="cell l1"></i><i class="cell l2"></i><i class="cell l3"></i><i class="cell l4"></i><span>多</span></div>
      </article>
    </div>

    <article v-if="isAdmin && visits?.byUser?.length" class="card">
      <div class="ct"><b>各站点排行</b><span class="hint">近 90 天浏览量</span></div>
      <ol class="rank">
        <li v-for="(u, i) in visits.byUser" :key="u.id">
          <span class="no">{{ String(i + 1).padStart(2, '0') }}</span>
          <a :href="`/u/${u.username}/`" target="_blank" rel="noopener">{{ u.username }}</a>
          <span class="bar"><i :style="{ width: (u.views / rankMax) * 100 + '%', animationDelay: i * 80 + 'ms' }"></i></span>
          <b>{{ u.views.toLocaleString('zh-CN') }}</b><small>{{ u.visitors.toLocaleString('zh-CN') }} 访客</small>
        </li>
      </ol>
    </article>

    <!-- ===== 服务器(仅管理员) ===== -->
    <template v-if="isAdmin">
      <h3 class="sec"><i></i>服务器 <small>SYSTEM</small></h3>
      <p v-if="!sys" class="hint">正在读取服务器状态…</p>
      <template v-else>
        <div class="gauges card">
          <RingGauge :percent="sys.cpu.percent" label="CPU" :value="sys.cpu.percent.toFixed(0) + '%'" :sub="`${sys.cpu.cores} 核 · 负载 ${sys.cpu.load[0].toFixed(2)}`" />
          <RingGauge :percent="memPct" label="内存" :value="memPct.toFixed(0) + '%'" :sub="`剩 ${fmtBytes(sys.memory.available)}`" />
          <RingGauge v-if="sys.disk" :percent="diskPct" label="磁盘" :value="diskPct.toFixed(0) + '%'" :sub="`剩 ${fmtBytes(sys.disk.free)}`" :warn-at="80" :bad-at="92" />
          <RingGauge :percent="p95Pct" label="响应 P95" :value="sys.api.count ? fmtMs(sys.api.p95Ms) : '—'" :sub="sys.api.count ? `平均 ${fmtMs(sys.api.avgMs)}` : '暂无请求'" :warn-at="20" :bad-at="60" />
        </div>

        <div class="row2 even">
          <article class="card">
            <div class="ct"><b>CPU · 内存</b><span class="legend"><i :style="{ background: SEA }"></i>CPU<i :style="{ background: EMBER }"></i>内存</span></div>
            <AreaChart :lines="cpuMemLines" :labels="live.t" :height="150" :max="100" :animate="false" :format="(n: number) => n.toFixed(0) + '%'" />
          </article>
          <article class="card">
            <div class="ct"><b>网络吞吐</b><span class="legend"><i :style="{ background: SEA }"></i>下行 {{ sys.net.available ? fmtRate(sys.net.rxBps) : '' }}<i :style="{ background: LAV }"></i>上行 {{ sys.net.available ? fmtRate(sys.net.txBps) : '' }}</span></div>
            <AreaChart v-if="sys.net.available" :lines="netLines" :labels="live.t" :height="150" :animate="false" :format="fmtRate" />
            <p v-else class="hint pad">当前系统读不到网络计数(只有 Linux 服务器支持)。</p>
          </article>
          <article class="card">
            <div class="ct"><b>请求 / 分钟</b><span class="hint">最近 30 分钟 · 共 {{ sys.api.perMinute.reduce((a, b) => a + b, 0) }} 次</span></div>
            <div class="bars" :title="'最近 30 分钟,每分钟的 API 请求数'">
              <i v-for="(n, i) in sys.api.perMinute" :key="i" :class="{ now: i === sys.api.perMinute.length - 1 }" :style="{ height: Math.max(3, (n / perMinMax) * 100) + '%' }" :title="`${29 - i} 分钟前:${n} 次`"></i>
            </div>
            <p class="hint">近 {{ sys.api.windowMinutes }} 分钟:{{ sys.api.count }} 次请求<template v-if="sys.api.errors">,<span class="err">{{ sys.api.errors }} 次出错</span></template>,最慢 {{ fmtMs(sys.api.maxMs) }}</p>
          </article>
          <article class="card">
            <div class="ct"><b>往返延迟</b><span class="legend"><i :style="{ background: ROSE }"></i>浏览器 ⇄ 服务器 {{ live.ping.length ? fmtMs(live.ping[live.ping.length - 1]) : '' }}</span></div>
            <AreaChart :lines="pingLines" :labels="live.t" :height="150" :animate="false" :format="fmtMs" />
          </article>
        </div>

        <article class="card">
          <div class="facts">
            <div><span>服务器</span><b>{{ sys.hostname }}</b></div>
            <div><span>系统</span><b>{{ sys.platform }}</b></div>
            <div><span>开机时长</span><b>{{ fmtUp(sys.uptimeSystem) }}</b></div>
            <div><span>后端已运行</span><b>{{ fmtUp(sys.uptimeApi) }}</b></div>
            <div><span>Node</span><b>{{ sys.nodeVersion }}</b></div>
            <div><span>内存</span><b>{{ fmtBytes(sys.memory.used) }} / {{ fmtBytes(sys.memory.total) }}</b></div>
            <div><span>后端进程内存</span><b>{{ fmtBytes(sys.memory.processRss) }}</b></div>
            <div><span>负载 1 / 5 / 15 分</span><b>{{ sys.cpu.load.map((n) => n.toFixed(2)).join(' · ') }}</b></div>
            <div><span>照片占用</span><b>{{ fmtBytes(sys.storage.uploads) }}</b></div>
            <div><span>数据库</span><b>{{ fmtBytes(sys.storage.database) }}</b></div>
            <div v-if="sys.disk"><span>磁盘</span><b>{{ fmtBytes(sys.disk.total - sys.disk.free) }} / {{ fmtBytes(sys.disk.total) }}</b></div>
          </div>
        </article>
      </template>
    </template>
  </section>
</template>

<style scoped>
.dash { display: grid; gap: 18px; }
.head { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.head h2 { font-size: 22px; font-weight: 600; display: flex; align-items: center; gap: 12px; flex-wrap: wrap; }
.head h2 small { font: 11px var(--mono); letter-spacing: .26em; color: var(--dim); }
.head .hint { margin-top: 6px; max-width: 640px; }
.live { display: inline-flex; align-items: center; gap: 6px; font: 600 11px var(--mono); letter-spacing: .2em; color: var(--sea); padding: 3px 9px 3px 7px; border: 1px solid var(--line); border-radius: 99px; }
.live i { width: 7px; height: 7px; border-radius: 50%; background: #7fe3a5; box-shadow: 0 0 8px #7fe3a5; animation: blink 1.6s ease-in-out infinite; }
@keyframes blink { 50% { opacity: .25; } }
.ctl { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
.ctl select { padding: 7px 10px; background: var(--raised); border: 1px solid var(--line); border-radius: 8px; }
.seg { display: inline-flex; padding: 3px; background: var(--raised); border: 1px solid var(--line-soft); border-radius: 10px; }
.seg button { padding: 5px 14px; border-radius: 7px; color: var(--muted); font: 12px var(--mono); letter-spacing: .06em; transition: background .2s, color .2s; }
.seg button.on { background: rgba(127, 183, 196, .18); color: var(--paper); box-shadow: 0 0 12px rgba(127, 183, 196, .18); }

.sec { display: flex; align-items: center; gap: 10px; margin-top: 10px; font-size: 15px; font-weight: 600; }
.sec i { width: 4px; height: 16px; border-radius: 2px; background: linear-gradient(var(--sea), var(--ember)); box-shadow: 0 0 10px rgba(127, 183, 196, .5); }
.sec small { font: 11px var(--mono); letter-spacing: .24em; color: var(--dim); font-weight: 400; }

/* 卡片:微光渐变 + 顶部扫光 + 四角的 HUD 刻线 */
.card { position: relative; padding: 16px 18px 18px; border: 1px solid var(--line-soft); border-radius: 14px; overflow: hidden;
  background: linear-gradient(155deg, rgba(127, 183, 196, .08), rgba(127, 183, 196, .015) 55%), var(--surface); }
.card::before { content: ''; position: absolute; left: 0; top: 0; width: 100%; height: 1px;
  background: linear-gradient(90deg, transparent, rgba(127, 183, 196, .7), transparent); transform: translateX(-100%); animation: sweep 6s ease-in-out infinite; }
@keyframes sweep { 0%, 55% { transform: translateX(-100%); } 100% { transform: translateX(100%); } }
.card::after { content: ''; position: absolute; right: 8px; bottom: 8px; width: 10px; height: 10px; border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); pointer-events: none; }
.ct { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px; flex-wrap: wrap; }
.ct b { font-size: 13px; letter-spacing: .06em; font-weight: 600; }
.legend { display: inline-flex; align-items: center; gap: 6px; font: 11px var(--mono); color: var(--muted); }
.legend i { width: 8px; height: 8px; border-radius: 2px; margin-left: 8px; box-shadow: 0 0 6px currentColor; }
.legend i:first-child { margin-left: 0; }

.kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
.kpi { display: grid; gap: 4px; padding-bottom: 8px; }
.k { font: 11px var(--mono); letter-spacing: .16em; color: var(--muted); }
.kpi strong { font: 600 clamp(28px, 3.2vw, 40px) / 1.1 var(--mono); letter-spacing: -.02em; text-shadow: 0 0 22px rgba(127, 183, 196, .55); }
.kpi em { font: normal 11px var(--mono); }
.kpi em.up { color: #7fe3a5; }
.kpi em.down { color: var(--rose); }
.kpi em.flat { color: var(--dim); }
.kpi .mini { margin: 8px -4px -2px; width: calc(100% + 8px); }

.row2 { display: grid; grid-template-columns: 1.7fr 1fr; gap: 14px; align-items: start; }
.row2.even { grid-template-columns: 1fr 1fr; }

.heat { display: grid; grid-auto-flow: column; grid-template-rows: repeat(7, auto); gap: 4px; }
.cell { display: block; min-width: 0; aspect-ratio: 1; border-radius: 3px; background: rgba(127, 183, 196, .07); animation: pop .5s both; animation-delay: calc(var(--i, 0) * 7ms); }
.cell.blank { visibility: hidden; }
.cell.l1 { background: rgba(127, 183, 196, .28); }
.cell.l2 { background: rgba(127, 183, 196, .5); }
.cell.l3 { background: rgba(127, 183, 196, .76); }
.cell.l4 { background: var(--sea); box-shadow: 0 0 8px var(--sea); }
.cell.today { outline: 1px solid var(--ember); outline-offset: 1px; }
@keyframes pop { from { opacity: 0; transform: scale(.4); } }
.scale { margin-top: 12px; display: flex; align-items: center; gap: 4px; justify-content: flex-end; font: 10px var(--mono); color: var(--dim); }
.scale .cell { width: 12px; animation: none; }
.scale span { margin: 0 4px; }

.rank { list-style: none; display: grid; gap: 10px; }
.rank li { display: grid; grid-template-columns: 28px minmax(70px, 140px) 1fr 70px 70px; align-items: center; gap: 12px; }
.rank .no { font: 11px var(--mono); color: var(--dim); }
.rank a { color: var(--paper); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rank a:hover { color: var(--ember); }
.rank .bar { height: 8px; border-radius: 99px; background: rgba(127, 183, 196, .08); overflow: hidden; }
.rank .bar i { display: block; height: 100%; border-radius: 99px; background: linear-gradient(90deg, var(--sea), var(--ember)); box-shadow: 0 0 10px rgba(127, 183, 196, .5); animation: grow .9s cubic-bezier(.2, .8, .2, 1) both; transform-origin: left; }
@keyframes grow { from { transform: scaleX(0); } }
.rank b { font: 600 13px var(--mono); text-align: right; }
.rank small { font: 11px var(--mono); color: var(--dim); }

.gauges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; padding: 20px 14px 14px; }
.bars { height: 110px; display: flex; align-items: flex-end; gap: 3px; margin-bottom: 10px; }
.bars i { flex: 1; min-width: 2px; border-radius: 3px 3px 0 0; background: linear-gradient(var(--sea), rgba(127, 183, 196, .15)); transition: height .6s cubic-bezier(.2, .8, .2, 1); }
.bars i.now { background: linear-gradient(var(--ember), rgba(224, 169, 109, .2)); box-shadow: 0 0 10px rgba(224, 169, 109, .6); }
.pad { padding: 40px 0; text-align: center; }

.facts { display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 14px 22px; }
.facts div { display: grid; gap: 2px; min-width: 0; }
.facts span { font: 11px var(--mono); letter-spacing: .12em; color: var(--dim); }
.facts b { font: 500 13px var(--mono); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

@media (max-width: 960px) {
  .kpis { grid-template-columns: 1fr 1fr; }
  .row2, .row2.even { grid-template-columns: 1fr; }
  .gauges { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 560px) {
  .rank li { grid-template-columns: 24px 1fr 60px; }
  .rank .bar, .rank small { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  .card::before, .live i, .cell, .rank .bar i { animation: none; }
}
</style>
