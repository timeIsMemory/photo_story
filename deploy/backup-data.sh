#!/usr/bin/env bash
# 把服务器上的全部数据(SQLite 数据库 + 上传的照片)打包下载到当前目录
# 用法(Git Bash):bash deploy/backup-data.sh
# 数据库用 VACUUM INTO 生成一致的快照,服务运行中也可以放心备份。
set -euo pipefail

source "$(dirname "$0")/lib.sh"   # 主机、远端目录等来自 deploy/config.local.sh
OUT="photo_story-backup-$(date +%Y%m%d-%H%M%S).tar.gz"

ssh "$HOST" "REMOTE_API_DIR='$REMOTE_API_DIR' REMOTE_NODE_BIN='$REMOTE_NODE_BIN' bash -s" <<'REMOTE'
set -e
# ssh 非交互登录不加载 nvm;node 不在默认 PATH 时在 config.local.sh 里设 REMOTE_NODE_BIN
[ -n "$REMOTE_NODE_BIN" ] && export PATH="$REMOTE_NODE_BIN:$PATH"
cd "$REMOTE_API_DIR"
rm -rf /tmp/ps-bak /tmp/ps-bak.tgz && mkdir -p /tmp/ps-bak
node --disable-warning=ExperimentalWarning -e "
const { DatabaseSync } = require('node:sqlite');
new DatabaseSync('data/photo_story.db').exec(\"VACUUM INTO '/tmp/ps-bak/photo_story.db'\");
"
cp -r data/uploads /tmp/ps-bak/uploads
tar -czf /tmp/ps-bak.tgz -C /tmp/ps-bak .
rm -rf /tmp/ps-bak
REMOTE

scp "$HOST:/tmp/ps-bak.tgz" "$OUT"
ssh "$HOST" "rm -f /tmp/ps-bak.tgz"
echo "已备份到 $OUT (解压后:photo_story.db + uploads/;恢复时放回服务器的 $REMOTE_API_DIR/data/ 并重启 myapi)"
