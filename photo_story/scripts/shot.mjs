// 开发辅助：用本机 Chrome 打开页面并截图，同时打印控制台报错。
// 用法：node scripts/shot.mjs <url> <out.png> [等待毫秒=1500] [宽=1440] [高=900] [点击选择器...]
//   例：node scripts/shot.mjs "http://127.0.0.1:5173/" shots/home.png 800
// 环境变量 CHROME_PATH 指向 chrome.exe（默认尝试常见安装位置）。
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'
import path from 'node:path'

const [url, out = 'shots/shot.png', wait = '1500', w = '1440', h = '900', ...clicks] = process.argv.slice(2)
const exe = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe'
await mkdir(path.dirname(out), { recursive: true })

const browser = await chromium.launch({
  executablePath: exe,
})
const page = await browser.newPage({ viewport: { width: +w, height: +h } })
const logs = []
page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) logs.push(`[${m.type()}] ${m.text()}`) })
page.on('pageerror', (e) => logs.push(`[pageerror] ${e.message}`))
await page.goto(url, { waitUntil: 'load' })
for (const sel of clicks) {
  await page.waitForTimeout(+wait)
  await page.click(sel)
}
await page.waitForTimeout(+wait)
await page.screenshot({ path: out })
console.log(logs.length ? logs.join('\n') : '(无控制台报错)')
await browser.close()
