import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { copyFileSync } from 'node:fs'
import { fileURLToPath, URL } from 'node:url'

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url))

// 开发服务器:/admin 对应 admin.html(线上由 Nginx 做同样的事)
const adminRewrite = (): Plugin => ({
  name: 'admin-rewrite',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url && /^\/admin\/?(\?.*)?$/.test(req.url)) req.url = '/admin.html'
      next()
    })
  },
})

// GitHub Pages 没有“未知路径回到 index.html”的规则,用 404.html 兜底,单页应用的深链接才能打开
const spaFallback = (): Plugin => ({
  name: 'spa-404-fallback',
  apply: 'build',
  closeBundle() { copyFileSync(here('./dist/index.html'), here('./dist/404.html')) },
})

export default defineConfig(({ mode }) => {
  // 演示模式:`pnpm run build:demo`。没有后端和后台,内容来自 demo/content,照片由 scripts/make-demo.mjs 生成
  const demo = mode === 'demo'
  return {
    base: demo ? (process.env.DEMO_BASE || '/photo_story/') : '/',
    publicDir: demo ? here('./.demo-public') : here('./public'),
    plugins: [vue(), adminRewrite(), ...(demo ? [spaFallback()] : [])],
    resolve: {
      alias: {
        '@': here('./src'),
        '@content': here(demo ? './demo/content' : './content'),
      },
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      // 本地开发时把 /api 和后台上传的图片转给本机 Node 后端（api/server.js，默认 3000 端口）
      proxy: {
        '/api': { target: 'http://127.0.0.1:3000', changeOrigin: true },
        '/uploads': { target: 'http://127.0.0.1:3000', changeOrigin: true },
      },
    },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        input: demo
          ? { main: here('./index.html') }
          : { main: here('./index.html'), admin: here('./admin.html') },
        output: {
          manualChunks: {
            leaflet: ['leaflet'],
          },
        },
      },
    },
  }
})
