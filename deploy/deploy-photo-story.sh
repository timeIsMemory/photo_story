#!/usr/bin/env bash
# 一键发布 photo_story：本地构建 → 上传到服务器 → 原子切换目录
# 用法(在项目根目录,Git Bash 中运行):
#   bash deploy/deploy-photo-story.sh            只发布前端
#   bash deploy/deploy-photo-story.sh --api      同时更新后端(api/*.js)并重启服务
set -euo pipefail

source "$(dirname "$0")/lib.sh"   # 主机、远端目录等来自 deploy/config.local.sh
REMOTE_DIR=$REMOTE_WEB_DIR            # Nginx 的 root 需要指向这里,见 photo_story/README.md
LOCAL_DIR=photo_story

echo "==> 构建前端"
# 项目用 pnpm 就走 pnpm,否则用 npm
if [ -f "$LOCAL_DIR/pnpm-lock.yaml" ]; then PM=pnpm; else PM=npm; fi
( cd "$LOCAL_DIR" && $PM run build )

echo "==> 上传到 $HOST:$REMOTE_DIR"
ssh "$HOST" "rm -rf ${REMOTE_DIR}.new && mkdir -p ${REMOTE_DIR}.new"
scp -r "$LOCAL_DIR"/dist/. "$HOST:${REMOTE_DIR}.new/"
# 先换名再删旧版,访问者不会看到“半截站点”
ssh "$HOST" "rm -rf ${REMOTE_DIR}.old; [ -d $REMOTE_DIR ] && mv $REMOTE_DIR ${REMOTE_DIR}.old; mv ${REMOTE_DIR}.new $REMOTE_DIR; rm -rf ${REMOTE_DIR}.old"

if [[ "${1:-}" == "--api" ]]; then
  echo "==> 更新后端(多用户 + 管理后台接口)"
  scp api/server.js api/lib.js api/db.js api/auth.js api/stats.js api/admin.js api/users-cli.js api/guestbook-admin.js "$HOST:$REMOTE_API_DIR/"
  ssh "$HOST" "systemctl restart myapi && sleep 1 && systemctl is-active myapi"
fi

echo "发布完成${SITE_URL:+:$SITE_URL}  管理后台:/admin"
