# 供各部署脚本 source。读取 deploy/config.local.sh,并给出默认值。不要直接运行。
_DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
[ -f "$_DEPLOY_DIR/config.local.sh" ] && source "$_DEPLOY_DIR/config.local.sh"

: "${DEPLOY_HOST:?未配置 DEPLOY_HOST:先执行 cp deploy/config.example.sh deploy/config.local.sh 并填写}"
HOST="$DEPLOY_HOST"
REMOTE_WEB_DIR="${REMOTE_WEB_DIR:-/var/www/photo_story}"
REMOTE_API_DIR="${REMOTE_API_DIR:-/opt/myapi}"
REMOTE_NODE_BIN="${REMOTE_NODE_BIN:-}"
SITE_URL="${SITE_URL:-}"
NODE_FLAGS=--disable-warning=ExperimentalWarning
# 在远端 shell 命令前加上的 PATH 设置(没配 REMOTE_NODE_BIN 就是空)
REMOTE_PATH_EXPORT=""
[ -n "$REMOTE_NODE_BIN" ] && REMOTE_PATH_EXPORT="export PATH=$REMOTE_NODE_BIN:\$PATH;"
