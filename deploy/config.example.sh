# 部署配置模板。复制为 deploy/config.local.sh 后按自己的服务器修改。
# config.local.sh 已被 .gitignore 忽略,不会进入仓库(里面可以放你的真实主机、域名)。
#
#   cp deploy/config.example.sh deploy/config.local.sh

# 必填:SSH 主机。可以是 ~/.ssh/config 里的别名,也可以是 user@1.2.3.4
DEPLOY_HOST=your-server

# 以下都有默认值,按需修改
# REMOTE_WEB_DIR=/var/www/photo_story     # Nginx 的 root,前端构建产物放这里
# REMOTE_API_DIR=/opt/myapi               # 后端代码与 data/ 所在目录
# REMOTE_NODE_BIN=                        # ssh 非交互登录不加载 nvm;node 不在默认 PATH 时填它的 bin 目录,
#                                         # 例如 /root/.nvm/versions/node/v22.20.0/bin
# SITE_URL=https://example.com            # 仅用于发布完成后的提示
