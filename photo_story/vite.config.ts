import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import { fileURLToPath, URL } from 'node:url'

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

export default defineConfig({
  plugins: [vue(), adminRewrite()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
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
      input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), admin: fileURLToPath(new URL('./admin.html', import.meta.url)) },
      output: {
        manualChunks: {
          leaflet: ['leaflet'],
        },
      },
    },
  },
})
