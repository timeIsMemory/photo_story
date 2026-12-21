#!/usr/bin/env bash
# 管理账号的密码(多用户版)。密码都走 ssh 标准输入,不会出现在命令行/进程列表里。
#
#   bash deploy/set-admin-password.sh               重置某个账号的密码(忘记密码时用;不需要重启服务)
#   bash deploy/set-admin-password.sh --bootstrap   首次升级到多用户版时用:把“站长账号”的用户名/密码写进 $REMOTE_API_DIR/.env 并重启
#
# --bootstrap 只在“数据库里还没有任何账号”(新装,或从旧单用户版自动迁移)的那一次启动生效:
#   旧站点的全部内容会归到这个用户名下,前台地址变成 /u/<用户名>/。之后再改 .env 不会有任何效果,
#   改密码请用默认模式(或后台“账号”页)。
set -euo pipefail

source "$(dirname "$0")/lib.sh"   # 主机、远端目录等来自 deploy/config.local.sh

ask_password() {
  read -r -s -p "密码(10~64 位): " pw; echo
  read -r -s -p "再输入一遍: " pw2; echo
  [[ "$pw" == "$pw2" ]] || { echo "两次不一致"; exit 1; }
  # 限制字符,避免引号/反斜杠等在 shell / systemd 的 EnvironmentFile 里被误解析
  [[ "$pw" =~ ^[A-Za-z0-9!@%^*_+=.,:\;?~-]{10,64}$ ]] || { echo "密码需 10~64 位,只能用字母、数字和 ! @ % ^ * _ + = . , : ; ? ~ -"; exit 1; }
}

if [[ "${1:-}" == "--bootstrap" ]]; then
  read -r -p "站长账号的用户名(小写字母/数字/_/-,2~24 位,默认 me): " name
  name="${name:-me}"
  [[ "$name" =~ ^[a-z0-9][a-z0-9_-]{1,23}$ ]] || { echo "用户名不合法"; exit 1; }
  ask_password
  printf 'ADMIN_USERNAME=%s\nADMIN_PASSWORD=%s\n' "$name" "$pw" | ssh "$HOST" "umask 077 && cat > $REMOTE_API_DIR/.env && chmod 600 $REMOTE_API_DIR/.env"
  ssh "$HOST" "systemctl restart myapi && sleep 1 && systemctl is-active myapi"
  echo "已写入。首次启动会把旧数据迁到账号「$name」下;打开 /admin 用该账号登录,前台地址 /u/$name/"
else
  read -r -p "要重置密码的用户名: " name
  [[ "$name" =~ ^[a-z0-9][a-z0-9_-]{1,23}$ ]] || { echo "用户名不合法"; exit 1; }
  ask_password
  printf '%s' "$pw" | ssh "$HOST" "${REMOTE_PATH_EXPORT} cd $REMOTE_API_DIR && NEW_PASSWORD=\"\$(cat)\" node $NODE_FLAGS users-cli.js passwd $name"
fi
