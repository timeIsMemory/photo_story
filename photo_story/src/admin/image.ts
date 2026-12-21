// 浏览器端处理照片:转正方向 → 缩放成三个尺寸 → 导出 webp(同时丢掉 EXIF/GPS) → 读取拍摄日期
export interface Processed {
  thumb: Blob; medium: Blob; full: Blob
  w: number; h: number
  takenAt: string // YYYY-MM-DD
}

const SIZES = [
  { key: 'thumb', edge: 720, quality: 0.76 },
  { key: 'medium', edge: 1600, quality: 0.82 },
  { key: 'full', edge: 2560, quality: 0.88 },
] as const

async function encode(bitmap: ImageBitmap, edge: number, quality: number): Promise<{ blob: Blob; w: number; h: number }> {
  const scale = Math.min(1, edge / Math.max(bitmap.width, bitmap.height))
  const w = Math.max(1, Math.round(bitmap.width * scale))
  const h = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality))
  if (!blob || blob.type !== 'image/webp') throw new Error('当前浏览器不能导出 webp,请换用新版 Chrome / Edge / Firefox')
  return { blob, w, h }
}

export async function processImage(file: File): Promise<Processed> {
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|gif|bmp|avif)$/i.test(file.name)) throw new Error('不是图片文件')
  let bitmap: ImageBitmap
  try {
    // from-image:按 EXIF 方向转正(手机竖拍照片)
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    throw new Error('无法解码这张图片(HEIC 格式请先转成 JPG,或用手机"最兼容"格式拍摄)')
  }
  try {
    const out: Record<string, Blob> = {}
    let w = 0
    let h = 0
    for (const s of SIZES) {
      const r = await encode(bitmap, s.edge, s.quality)
      out[s.key] = r.blob
      if (s.key === 'full') { w = r.w; h = r.h }
    }
    const takenAt = (await readExifDate(file)) ?? ymd(new Date(file.lastModified))
    return { thumb: out.thumb, medium: out.medium, full: out.full, w, h, takenAt }
  } finally {
    bitmap.close()
  }
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

/** 照片的唯一 id:拍摄日期 + 随机后缀,例如 20260706-k3x9ab */
export function newPhotoId(takenAt: string): string {
  const rnd = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(36).padStart(2, '0')).join('').slice(0, 6)
  return `${takenAt.replace(/-/g, '')}-${rnd}`
}

/** 读取 JPEG 里的拍摄时间(EXIF DateTimeOriginal)。别的格式或没有就返回 null */
async function readExifDate(file: File): Promise<string | null> {
  try {
    const buf = await file.slice(0, 256 * 1024).arrayBuffer()
    const v = new DataView(buf)
    if (v.getUint16(0) !== 0xffd8) return null
    let off = 2
    while (off + 4 < v.byteLength) {
      const marker = v.getUint16(off)
      const len = v.getUint16(off + 2)
      if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) return parseTiff(v, off + 10)
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda) break
      off += 2 + len
    }
  } catch { /* 读不到就算了 */ }
  return null
}

function parseTiff(v: DataView, base: number): string | null {
  const little = v.getUint16(base) === 0x4949
  const u16 = (o: number) => v.getUint16(base + o, little)
  const u32 = (o: number) => v.getUint32(base + o, little)
  const readStr = (o: number, n: number) => {
    let s = ''
    for (let i = 0; i < n && v.getUint8(base + o + i) !== 0; i++) s += String.fromCharCode(v.getUint8(base + o + i))
    return s
  }
  const readIfd = (ifd: number, want: number[]): Record<number, string> & { exif?: number } => {
    const found: Record<number, string> & { exif?: number } = {}
    const n = u16(ifd)
    for (let i = 0; i < n; i++) {
      const e = ifd + 2 + i * 12
      const tag = u16(e)
      if (tag === 0x8769) found.exif = u32(e + 8)
      if (want.includes(tag)) found[tag] = readStr(u32(e + 8), u32(e + 4))
    }
    return found
  }
  const ifd0 = readIfd(u32(4), [0x0132])
  let s: string | undefined
  if (ifd0.exif) {
    const ex = readIfd(ifd0.exif, [0x9003, 0x9004])
    s = ex[0x9003] || ex[0x9004]
  }
  s ||= ifd0[0x0132]
  const m = s && /^(\d{4}):(\d{2}):(\d{2})/.exec(s)
  if (!m || m[1] === '0000') return null
  return `${m[1]}-${m[2]}-${m[3]}`
}
