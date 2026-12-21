// 为 public/photos 下的原图生成缩略图 / 中等尺寸图，并写出 content/photos.generated.json
//   public/photos/<id>.jpg           原图（你自己放进来，文件名即 id，JSON 里不带扩展名）
//   public/photos/thumb/<id>.webp    480px 宽，网格 / 列表用
//   public/photos/medium/<id>.webp   1600px 宽，灯箱用
// 只在原图比产物新时才重新生成，所以重复运行很快。
import { readdir, mkdir, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const srcDir = path.join(root, 'public', 'photos')
const thumbDir = path.join(srcDir, 'thumb')
const mediumDir = path.join(srcDir, 'medium')
const manifestFile = path.join(root, 'content', 'photos.generated.json')
const exts = new Set(['.jpg', '.jpeg', '.png', '.webp'])

await mkdir(srcDir, { recursive: true })
await mkdir(thumbDir, { recursive: true })
await mkdir(mediumDir, { recursive: true })

const manifest = {}
let made = 0
for (const file of (await readdir(srcDir)).sort()) {
  const ext = path.extname(file).toLowerCase()
  if (!exts.has(ext)) continue
  const id = path.basename(file, path.extname(file))
  const input = path.join(srcDir, file)
  const inStat = await stat(input)
  const meta = await sharp(input).rotate().metadata()
  // rotate() 之后宽高可能互换（EXIF 方向），这里按显示方向记录
  const swap = (meta.orientation ?? 1) >= 5
  manifest[id] = { ext, w: swap ? meta.height : meta.width, h: swap ? meta.width : meta.height }

  for (const [dir, width, quality] of [[thumbDir, 480, 74], [mediumDir, 1600, 80]]) {
    const out = path.join(dir, id + '.webp')
    if (existsSync(out) && (await stat(out)).mtimeMs >= inStat.mtimeMs) continue
    await sharp(input).rotate().resize({ width, withoutEnlargement: true }).webp({ quality }).toFile(out)
    made++
  }
}
await writeFile(manifestFile, JSON.stringify(manifest, null, 2) + '\n')
console.log(`[thumbs] ${Object.keys(manifest).length} 张原图，新生成 ${made} 个文件`)
