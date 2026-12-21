# FRAMES · 生活点滴（photo_story）

一个关于我自己的纪念网页：暗色、克制的界面，包含时光轴、相册、足迹地图、人生清单和访客留言，
自带多用户后台和一个只依赖 Node 内置模块的后端。

## 快速开始

```bash
cd photo_story
pnpm install          # 用 npm 也行
pnpm run dev          # http://127.0.0.1:5173/
```

- 留言和管理后台需要后端：本地另开终端运行 `cd api && ADMIN_PASSWORD=你的密码 node server.js`（开发服务器已把 `/api`、`/uploads` 代理到 3000 端口），入口页 `http://127.0.0.1:5173/`，后台 `http://127.0.0.1:5173/admin`。首次启动会创建站长账号 `me`（用户名可用环境变量 `ADMIN_USERNAME` 改），你的站点在 `/u/me/`。

## 多用户：每个人都有自己的前台

- **站点地址**：`/` 只是一个介绍页（带“登录后台”入口），**不会列出任何人的站点**；每个人的站点在 `/u/<用户名>/`（例如 `/u/alice/timeline`）。
  用户名只能是小写字母、数字、`_`、`-`，2~24 位。站点本身是公开网页：知道地址的人都能打开，所以只把地址发给想让他看的人。
- **账号只能由管理员创建**：在后台「用户」页新建（可点“随机生成”密码），创建后页面会显示一份可复制的登录信息，只显示一次，发给对方即可；
  对方登录后在「账号」页自己改密码。管理员还能在这一页：调整每人的照片额度、停用/启用、重置密码、改名、删除账号（连同其所有内容和照片），并看到服务器磁盘剩余。
- **照片额度**：每人固定张数上限，默认 500（环境变量 `DEFAULT_MAX_PHOTOS` 可改默认值，也可在「用户」页逐个调整）。
  浏览器上传前已压成三个 webp 尺寸，一张约 0.5~1 MB 量级；服务器剩余空间低于 1 GB 时会自动拒绝上传，避免磁盘写满。
- **数据隔离**：每个人的内容、留言、照片都按用户隔离（数据库里每张表都有 `user_id`，照片文件在 `uploads/<用户id>/`），
  A 在后台看不到也改不了 B 的任何东西；公开接口只暴露已经被时光轴/相册引用的照片。
- **命令行**（忘记管理员密码时救急，在服务器 `/opt/myapi` 下运行）：

  ```bash
  node users-cli.js list                      # 所有账号、照片数、占用空间
  NEW_PASSWORD=xxxxxxxx node users-cli.js passwd <用户名>   # 重置密码
  node users-cli.js create <用户名> [admin]   # 新建账号
  node users-cli.js quota <用户名> <张数>     # 改额度
  node users-cli.js disable|enable|delete <用户名>
  ```

- **从旧的单用户版升级**：服务器第一次用新后端启动时，会自动把旧数据库迁成多用户结构：原有的全部内容、留言归到站长账号
  （用户名取环境变量 `ADMIN_USERNAME`，默认 `me`；密码取 `ADMIN_PASSWORD`），旧的照片文件移到 `uploads/1/`，**原来的 `/` 首页变成 `/u/<用户名>/`**。
  升级前先 `bash deploy/backup-data.sh` 备份一次。

## 管理后台：网页里改内容、传照片、审留言

访问 `/admin`，用用户名 + 密码登录后可以管理：照片库（拖拽/手机直接选图上传）、相册、时光轴、足迹（地图上点选坐标）、清单、
个人资料与纪念日、留言审核、账号（改密码、看额度）；管理员还有「用户」页。保存后前台**刷新即生效，不需要重新发布**。

- **数据存在服务器上的 SQLite 数据库**：`/opt/myapi/data/photo_story.db`（用户、时光轴、相册、足迹、清单、资料、纪念日、照片清单、留言，
  都是正经的关系表，带外键：删除一张照片，数据库会自动清掉时光轴/相册对它的引用；删除用户会级联删掉他的全部内容）；
  照片文件在 `/opt/myapi/data/uploads/<用户id>/`。
  用的是 Node 内置的 `node:sqlite`（Node 22.5+），不需要安装任何额外依赖或数据库服务。
  想直接查看/编辑数据库，可以用 DB Browser for SQLite、`sqlite3` 命令行，或 VS Code 的 SQLite 插件打开 `photo_story.db`。
  前台启动时读取 `/api/u/<用户名>/content`；读不到（比如纯静态部署、本地没开后端）就退回打包进去的 `content/*.json` 默认内容。
- **照片在浏览器里处理**：自动按 EXIF 方向转正，压成 720 / 1600 / 2560 三个 webp 尺寸再上传，**同时丢掉 EXIF（含 GPS）**；
  拍摄日期取自 EXIF（没有就用文件修改日期）。服务器不需要装 sharp。手机上的 HEIC 先转 JPG，或把相机设为“最兼容”。
- 新账号的内容是空的：没在后台保存过的页面，前台就显示空状态。直接在后台新增即可。
- **设置/重置密码**：站长在后台“账号”页自己改；忘记了用 `bash deploy/set-admin-password.sh`（通过服务器上的 `users-cli.js` 重置，立即生效）。
  首次升级到多用户版时用 `bash deploy/set-admin-password.sh --bootstrap` 指定站长用户名和密码（写入服务器 `/opt/myapi/.env`，权限 600）。
- **安全**：密码用 scrypt 加盐哈希存储；登录走 HttpOnly + SameSite=Strict 的 Cookie 会话（7 天），改密码/被重置/被停用都会让旧会话立即失效；
  登录失败同一 IP 15 分钟内最多 6 次、同一用户名最多 20 次；所有修改请求要带自定义头（防跨站伪造）；服务端会重新校验并清洗所有提交的内容；
  上传只收 webp 且限制大小。**务必先上 HTTPS 再用后台**，否则密码在公网是明文传输。
- **看板**（后台“看板”页）：
  - 所有人都能看自己站点的访问情况：今日/近 7·30·90 天的访客和浏览、趋势曲线、90 天热力图；管理员还能切换到任意站点或全部合计，并看各站点排行。
  - 管理员额外有服务器实时状态（每 3 秒刷新）：CPU、内存、磁盘仪表环，网络上下行吞吐，接口响应速度（平均 / P95 / 最慢）、每分钟请求数、浏览器到服务器的往返延迟，以及运行时长、照片和数据库占用。
  - 访问的算法：前台每次整页加载会请求一次内容接口，记 1 次浏览；同一访客（IP 加盐哈希，只保留当天、隔天自动清除）一天只算一个访客。搜索引擎/监控爬虫和站点主人自己登录后看自己的站点不计入。日期按北京时间。
  - 接口速度、CPU、网速都在内存里统计，后端重启后清零；访问统计存在数据库里。
- **备份**：`bash deploy/backup-data.sh`，把数据库（一致性快照）和全部用户上传的照片打包下载到当前目录。

## 不用后台：直接改 JSON

也可以不跑后端，所有默认内容都在 `content/*.json`（现在都是空的），改完重新构建发布。后台保存过的内容优先于这里的默认内容。

| 文件 | 内容 |
|---|---|
| `profile.json` | 名字（页头品牌名）、中文名、标语、**出生/起始日期**（首页实时计时）、页脚署名 |
| `timeline.json` | 时光轴：日期、标题、正文、地点、标签、照片 id |
| `albums.json` | 相册：每本相册的照片和说明 |
| `places.json` | 足迹：地名、经纬度、日期、备注，`timelineId` 可跳到对应时光轴条目 |
| `wishlist.json` | 人生清单：`done` / `doneDate` |
| `milestones.json` | 纪念日：`yearly` 每年重复，`once` 只算一次 |

### 放照片

1. 把原图放进 `public/photos/`，文件名就是照片 id（不带扩展名写进 JSON），如 `kyoto-01.jpg` → `"kyoto-01"`。
2. 运行 `pnpm run thumbs`（`dev` 和 `build` 会自动运行）：生成 `thumb/`（480px，网格用）、`medium/`（1600px，灯箱用）
   和 `content/photos.generated.json`（原图宽高，用于瀑布流占位）。

> 发布前检查：照片 EXIF 里可能带 GPS 位置。`thumb/` 和 `medium/` 由 sharp 重新编码，**不带 EXIF**；
> 但 `public/photos/` 里的原图会原样发布（灯箱里的“查看原图”），如果不想公开原图位置，请先去掉 EXIF，或删掉灯箱的 `full` 链接。

### 地图坐标

地图用高德瓦片，坐标是 **GCJ-02**（高德/腾讯坐标）。用 GPS 原始坐标（WGS-84）会偏几百米，
建议在高德坐标拾取器里直接点选，把经纬度抄进 `places.json`。

## 目录

```
photo_story/
├─ content/           你的内容（JSON）
├─ public/photos/     原图 + 自动生成的缩略图（不用后台时才需要）
├─ scripts/           make-thumbs（缩略图）、shot.mjs（开发时截图）
└─ src/
   ├─ views/          页面（切页淡入淡出由 App.vue 里的 <Transition> 完成）
   ├─ admin/          管理后台（独立入口 admin.html）
   └─ components/     灯箱、页头
```

## 构建与部署

部署相关的个人信息（服务器主机、域名等）**不写在脚本里**，放在被 git 忽略的 `deploy/config.local.sh`：

```bash
cp deploy/config.example.sh deploy/config.local.sh   # 然后填 DEPLOY_HOST 等
```


```bash
pnpm run build           # 产物在 dist/（前台 index.html + 后台 admin.html）
bash ../deploy/deploy-photo-story.sh          # 构建 + 上传前端到服务器
bash ../deploy/deploy-photo-story.sh --api    # 同时更新后端（api/*.js）并重启
bash ../deploy/set-admin-password.sh          # 重置某账号密码(加 --bootstrap:首次升级时设置站长账号)
```

内容改动走后台，不需要重新发布；只有改了代码或默认 JSON 才需要发布。

## 测试与 CI

```bash
cd api && node --test "tests/*.test.js"      # 后端：每个用例启动真实服务进程 + 临时 SQLite，走真实 HTTP，含重启后数据校验
cd photo_story && pnpm run build              # 前端：类型检查 + 构建
```

测试只用临时目录，不会碰 `api/data/`。GitHub Actions（`.github/workflows/ci.yml`）会在每次提交时跑上面两项，
并检查仓库里没有混入数据库、密钥、`.env`、照片或公网 IP。

## 贡献与隐私约定

- 任何个人数据（数据库、上传的照片、`.env`、`deploy/config.local.sh`）都不进仓库，`.gitignore` 是白名单式的：默认全部忽略，只放行代码目录。
- `content/*.json` 只放示例/空内容；自己的内容请走后台，数据存在服务器的 SQLite 里。
- 改后端接口行为，请同步补 `api/tests/` 里的用例。

服务器端一次性设置：

1. 让 Nginx 指向新目录：参考 `deploy/nginx/photo_story.conf`，
   然后 `nginx -t && systemctl reload nginx`。
2. 后端用 `deploy/systemd/myapi.service`（需 Node 22.5+，内置 `node:sqlite`；先把里面的 node 路径改成你服务器上的）：
   把 `deploy/systemd/myapi.service` 覆盖到 `/etc/systemd/system/`，`systemctl daemon-reload`。
   Nginx 配置里 `/api/`、`/api/admin/`、`/uploads/` 都转给 127.0.0.1:3000，`/admin` 指向 `admin.html`，`/u/<用户名>/…` 走单页应用的回退（`try_files` → `index.html`）。
3. 先 `bash deploy/backup-data.sh` 备份，再 `bash deploy/set-admin-password.sh --bootstrap`（设站长账号），最后 `bash deploy/deploy-photo-story.sh --api`。

### 留言审核

新留言默认是“待审核”，不会显示。最方便是在后台“留言”页点通过/删除；也可以在服务器上用命令行：

```bash
cd /opt/myapi
node guestbook-admin.js <用户名> list            # 看某个站点的全部留言
node guestbook-admin.js <用户名> approve all     # 全部通过（或 approve <id前几位>）
node guestbook-admin.js <用户名> delete <id>     # 删除
```

防刷措施：同一访客 30 秒内只能提交一次、每天最多 10 条；昵称 20 字、内容 300 字；隐藏的蜜罐输入框；
请求体超过 4KB 直接拒绝；服务器只存访客 IP 的加盐哈希，不存原始 IP；前端用文本方式渲染，不会执行任何 HTML。

## 开发辅助

```bash
node scripts/shot.mjs "http://127.0.0.1:5173/" shots/home.png   # 截图并打印控制台报错（需要本机 Chrome）
```

`CHROME_PATH` 环境变量可指定 Chrome 位置。
