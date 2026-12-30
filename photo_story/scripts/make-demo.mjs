// 生成演示站用的示例照片（程序化绘制的抽象风景，完全原创、无版权问题），写入 .demo-public/，
// 并输出 demo/content/photos.generated.json。只在 `pnpm run build:demo` 时使用。
//   .demo-public/photos/<id>.jpg          原图
//   .demo-public/photos/thumb/<id>.webp   480px
//   .demo-public/photos/medium/<id>.webp  1600px
import { mkdir, copyFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = path.join(root, '.demo-public')
const manifestFile = path.join(root, 'demo', 'content', 'photos.generated.json')

// 固定种子的随机数：每次生成的画面完全一致
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

// 每种主题：天空渐变、太阳/月亮、山脊（远→近）颜色、是否有星星
const THEMES = {
  dawn:   { sky: ['#1d2b4f', '#7a6a8f', '#f2b48a'], sun: ['#ffe2b8', 0.62, 70], ridges: ['#8a7aa0', '#5e5a82', '#3a3d63', '#232846'] },
  dusk:   { sky: ['#2a1f4a', '#9a4f6b', '#f08a5d'], sun: ['#ffd29a', 0.66, 60], ridges: ['#8d4a67', '#613d63', '#3d2f55', '#241c3b'] },
  mist:   { sky: ['#9fb8b5', '#c9d6cf', '#eef0e6'], sun: ['#ffffff', 0.35, 50], ridges: ['#b4c7c0', '#8ea8a3', '#668580', '#43605f'], mist: true },
  night:  { sky: ['#04070f', '#0c1a33', '#1c3558'], sun: ['#e8eefc', 0.22, 26], ridges: ['#13233e', '#0c172b', '#070d1a', '#03060d'], stars: true },
  snow:   { sky: ['#6fa3d6', '#a9cdee', '#e6f2fb'], sun: ['#ffffff', 0.2, 40], ridges: ['#dbe8f4', '#b3cbe3', '#8aa9c9', '#5d7ea4'], tall: true },
  tea:    { sky: ['#a8d4e6', '#d9eccf', '#f3f4c8'], sun: ['#fffbe0', 0.28, 46], ridges: ['#a9cf7a', '#7fb561', '#58993f', '#35722d'], terraces: true },
  desert: { sky: ['#e9a66b', '#f4c487', '#fbe3b4'], sun: ['#fff4d6', 0.4, 56], ridges: ['#e2a15f', '#c9814a', '#a9623a', '#7d4630'], smooth: true },
  sea:    { sky: ['#35406f', '#d97a6a', '#ffcf8f'], sun: ['#fff0c4', 0.56, 64], sea: ['#e9a07e', '#4a5a8c', '#1d2a55'] },
  city:   { sky: ['#0b1230', '#26346b', '#6b72a8'], sun: ['#dfe6ff', 0.2, 30], city: true, stars: true },
}

const f = (n) => n.toFixed(1)

function ridge(rnd, w, h, base, amp, color, { smooth, terraces }) {
  const n = 48
  const waves = Array.from({ length: 4 }, (_, i) => ({
    a: (amp / (1 + i * 1.3)) * (0.6 + rnd() * 0.8),
    f: ((1 + i * 1.7) * (0.8 + rnd() * 0.6) * Math.PI * 2) / w,
    p: rnd() * 6.28,
  }))
  const pts = []
  for (let i = 0; i <= n; i++) {
    const x = (w * i) / n
    let y = base
    for (const k of waves) y += Math.sin(x * k.f * (smooth ? 0.5 : 1) + k.p) * k.a
    if (terraces) y = Math.round(y / 14) * 14
    pts.push(`${f(x)},${f(y)}`)
  }
  return `<path d="M0,${h} L${pts.join(' L')} L${w},${h} Z" fill="${color}"/>`
}

function drawing(theme, w, h, seed) {
  const T = THEMES[theme]
  const rnd = rng(seed)
  const parts = []
  parts.push(`<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${T.sky.map((c, i) => `<stop offset="${i / (T.sky.length - 1)}" stop-color="${c}"/>`).join('')}</linearGradient>
    <radialGradient id="glow"><stop offset="0" stop-color="${T.sun[0]}" stop-opacity=".95"/><stop offset=".25" stop-color="${T.sun[0]}" stop-opacity=".35"/><stop offset="1" stop-color="${T.sun[0]}" stop-opacity="0"/></radialGradient>
    <linearGradient id="fog" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".35"/></linearGradient>
    <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="${seed}"/><feColorMatrix type="saturate" values="0"/></filter>
  </defs>`)
  parts.push(`<rect width="${w}" height="${h}" fill="url(#sky)"/>`)
  if (T.stars) {
    for (let i = 0; i < 220; i++) {
      parts.push(`<circle cx="${f(rnd() * w)}" cy="${f(rnd() * h * 0.6)}" r="${f(0.4 + rnd() * 1.3)}" fill="#fff" opacity="${f(0.2 + rnd() * 0.7)}"/>`)
    }
  }
  const sx = w * (0.25 + rnd() * 0.5)
  const sy = h * T.sun[1]
  const sr = T.sun[2] * (w / 1600)
  parts.push(`<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr * 5)}" fill="url(#glow)"/>`)
  parts.push(`<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(sr)}" fill="${T.sun[0]}"/>`)

  if (T.sea) {
    const hy = h * 0.62
    parts.push(`<rect y="${f(hy)}" width="${w}" height="${f(h - hy)}" fill="${T.sea[1]}"/>`)
    for (let i = 0; i < 70; i++) {
      const t = i / 70
      const y = hy + t * t * (h - hy)
      const half = (6 + t * 150) * (0.4 + rnd() * 0.9) * (w / 1600)
      const cx = sx + (rnd() - 0.5) * (30 + t * 220)
      parts.push(`<rect x="${f(cx - half)}" y="${f(y)}" width="${f(half * 2)}" height="${f(1 + t * 3)}" fill="${T.sea[0]}" opacity="${f(0.7 - t * 0.5)}"/>`)
    }
    parts.push(`<rect y="${f(h * 0.8)}" width="${w}" height="${f(h * 0.2)}" fill="${T.sea[2]}" opacity=".5"/>`)
  } else if (T.city) {
    const horizon = h * 0.78
    for (let layer = 0; layer < 2; layer++) {
      let x = -20
      while (x < w) {
        const bw = (30 + rnd() * 70) * (w / 1600) * (1.2 - layer * 0.3)
        const bh = (60 + rnd() * 320) * (h / 1067) * (1 - layer * 0.35)
        const top = horizon - bh + layer * 40
        parts.push(`<rect x="${f(x)}" y="${f(top)}" width="${f(bw)}" height="${f(bh + 400)}" fill="${layer ? '#0b1026' : '#05081a'}"/>`)
        const cols = Math.max(1, Math.floor(bw / 14))
        const rows = Math.floor(bh / 18)
        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            if (rnd() < 0.28) {
              parts.push(`<rect x="${f(x + 5 + c * 14)}" y="${f(top + 8 + r * 18)}" width="6" height="8" fill="${rnd() < 0.7 ? '#ffd98a' : '#9fd0ff'}" opacity="${f(0.5 + rnd() * 0.5)}"/>`)
            }
          }
        }
        x += bw + 4 + rnd() * 6
      }
    }
    parts.push(`<rect y="${f(h * 0.82)}" width="${w}" height="${f(h * 0.18)}" fill="#03060f"/>`)
    for (let i = 0; i < 60; i++) {
      parts.push(`<rect x="${f(rnd() * w)}" y="${f(h * 0.84 + rnd() * h * 0.14)}" width="${f(8 + rnd() * 40)}" height="2" fill="#ffd98a" opacity="${f(0.15 + rnd() * 0.35)}"/>`)
    }
  } else {
    T.ridges.forEach((color, i) => {
      const t = i / (T.ridges.length - 1)
      const base = h * (0.52 + t * 0.3) - (T.tall ? h * 0.1 * (1 - t) : 0)
      const amp = h * (T.tall ? 0.16 : 0.09) * (1 - t * 0.35)
      parts.push(ridge(rnd, w, h, base, amp, color, T))
      if (T.mist && i < T.ridges.length - 1) parts.push(`<rect y="${f(base - h * 0.06)}" width="${w}" height="${f(h * 0.22)}" fill="url(#fog)"/>`)
    })
  }
  parts.push(`<rect width="${w}" height="${h}" filter="url(#grain)" opacity=".07"/>`)
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${parts.join('')}</svg>`
}

// id, 主题, 宽, 高, 种子
const PHOTOS = [
  ['first-light', 'dawn', 1600, 1067, 11], ['tea-terrace', 'tea', 1600, 1067, 12], ['green-slope', 'tea', 1600, 900, 13],
  ['sea-sunset', 'sea', 1600, 1067, 14], ['harbor-noon', 'sea', 1600, 900, 15], ['city-night', 'city', 1067, 1600, 16],
  ['skyline-blue', 'city', 1600, 1067, 17], ['snow-ridge', 'snow', 1600, 1067, 18], ['white-pass', 'snow', 1400, 1400, 19],
  ['dune-light', 'desert', 1600, 1067, 20], ['dusk-peaks', 'dusk', 1067, 1600, 21], ['lake-mist', 'mist', 1600, 1067, 22],
  ['fog-valley', 'mist', 1400, 1400, 23], ['star-field', 'night', 1600, 1067, 24], ['dawn-hills', 'dawn', 1067, 1600, 25],
]

await rm(out, { recursive: true, force: true })
for (const d of ['photos/thumb', 'photos/medium']) await mkdir(path.join(out, d), { recursive: true })
await copyFile(path.join(root, 'public', 'mark.svg'), path.join(out, 'mark.svg'))

const manifest = {}
for (const [id, theme, w, h, seed] of PHOTOS) {
  const img = sharp(Buffer.from(drawing(theme, w, h, seed)))
  await img.clone().jpeg({ quality: 84 }).toFile(path.join(out, 'photos', id + '.jpg'))
  await img.clone().resize({ width: 1600, withoutEnlargement: true }).webp({ quality: 80 }).toFile(path.join(out, 'photos', 'medium', id + '.webp'))
  await img.clone().resize({ width: 480 }).webp({ quality: 74 }).toFile(path.join(out, 'photos', 'thumb', id + '.webp'))
  manifest[id] = { ext: '.jpg', w, h }
}
await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n')
console.log(`[demo] 生成 ${PHOTOS.length} 张示例照片 → .demo-public/`)
