# FRAMES · photo_story

多用户的个人纪念册：时光轴、相册、足迹地图、人生清单、访客留言，自带管理后台和访问看板。

- `photo_story/` — 前端（Vue 3 + Vite + TypeScript）：前台站点 + `/admin` 管理后台
- `api/` — 后端（只依赖 Node 内置模块，数据存 SQLite，需要 Node 22.5+）
- `deploy/` — 部署脚本、Nginx / systemd 配置模板（个人配置放 `deploy/config.local.sh`，不入库）

**[在线演示](https://timeismemory.github.io/photo_story/)**（示例数据，纯静态；后台和留言板需要后端，演示站里没有）

| 首页 | 时光轴 |
|---|---|
| ![首页](docs/screenshots/home.png) | ![时光轴](docs/screenshots/timeline.png) |
| **相册** | **清单** |
| ![相册](docs/screenshots/albums.png) | ![清单](docs/screenshots/wishlist.png) |

详细说明、本地开发、部署方式见 [photo_story/README.md](photo_story/README.md)。

```bash
# 本地跑起来
cd api && ADMIN_PASSWORD=改成你的密码 node server.js      # http://127.0.0.1:3000
cd photo_story && pnpm install && pnpm run dev           # http://127.0.0.1:5173
```

演示站本地预览：`cd photo_story && pnpm run build:demo && pnpm exec vite preview --mode demo`，打开 `/photo_story/`。
示例照片是 `scripts/make-demo.mjs` 程序化绘制的抽象风景，示例内容在 `photo_story/demo/content/`，都是虚构的。

## 许可

[MIT](LICENSE)
