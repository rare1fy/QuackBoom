#!/usr/bin/env bash
# ==============================================================================
# 《嘎嘎乱炸 · QuackBoom!》Ubuntu 轻量云服务器一键全自动部署 / 热更新脚本
# 适用环境：腾讯云轻量应用服务器 Ubuntu 22.04 / 24.04 / 26.04 LTS (2C2G+)
#
# 一键部署或更新（免备案 IP:8787 即刻开玩）：
#   curl -fsSL https://raw.githubusercontent.com/rare1fy/QuackBoom/main/tools/deploy-ubuntu.sh | bash
#
# 后续域名备案通过后开启 HTTPS + 微信小游戏 WSS（自动配置 Caddy 免费证书）：
#   bash /opt/quackboom/tools/deploy-ubuntu.sh --https sanplay.asia
# ==============================================================================
set -euo pipefail

APP_DIR="/opt/quackboom"
REPO_URL="${REPO_URL:-https://github.com/rare1fy/QuackBoom.git}"
PORT="${PORT:-8787}"
ENABLE_HTTPS_DOMAIN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --https)
      ENABLE_HTTPS_DOMAIN="${2:-}"
      shift 2
      ;;
    *)
      shift
      ;;
  esac
done

echo "========================================================"
echo "  《嘎嘎乱炸 · QuackBoom!》权威联机服自动部署程序启动"
echo "========================================================"

# 1. 基础工具与 Node.js 20+ 环境检测安装
if ! command -v git >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
  echo "[1/5] 正在安装 git 与 curl..."
  sudo apt-get update -y
  sudo apt-get install -y git curl ca-certificates
fi

NEED_NODE=0
if ! command -v node >/dev/null 2>&1; then
  NEED_NODE=1
else
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [[ "${NODE_MAJOR}" -lt 20 ]]; then
    NEED_NODE=1
  fi
fi

if [[ "${NEED_NODE}" -eq 1 ]]; then
  echo "[1/5] 正在安装 Node.js 运行环境..."
  sudo apt-get update -y
  sudo apt-get install -y nodejs npm || true
  NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [[ "${NODE_MAJOR}" -lt 20 ]]; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
  fi
fi
echo "[1/5] Node 版本就绪: $(node -v) / npm $(npm -v)"

# 2. 拉取或更新仓库代码（自带国内节点加速回退，防成都机房直连 GitHub 偶发超时）
echo "[2/5] 正在同步最新游戏与服务器源码至 ${APP_DIR}..."
sudo mkdir -p "${APP_DIR}"
sudo chown -R "$(id -u):$(id -g)" "${APP_DIR}"

clone_or_pull() {
  local url="$1"
  if [[ -d "${APP_DIR}/.git" ]]; then
    git -C "${APP_DIR}" remote set-url origin "${url}"
    git -C "${APP_DIR}" fetch --depth 1 origin main && git -C "${APP_DIR}" reset --hard origin/main
  else
    rm -rf "${APP_DIR:?}/"* "${APP_DIR}"/.[!.]* 2>/dev/null || true
    git clone --depth 1 "${url}" "${APP_DIR}"
  fi
}

if ! timeout 35s bash -c "$(declare -f clone_or_pull); APP_DIR='${APP_DIR}'; clone_or_pull '${REPO_URL}'"; then
  echo "      直连 GitHub 较慢，自动切换国内加速通道拉取..."
  MIRROR_URL="https://ghfast.top/${REPO_URL}"
  clone_or_pull "${MIRROR_URL}"
  git -C "${APP_DIR}" remote set-url origin "${REPO_URL}" || true
fi

# 3. 安装依赖并构建前端单文件包 + 权威联机服
echo "[3/5] 正在编译 Web 试玩单文件与 Node 权威物理联机服..."
cd "${APP_DIR}"
npm install --no-audit --no-fund --registry=https://registry.npmmirror.com || npm install --no-audit --no-fund
npm run build
npm run server:build

# 4. 配置 systemd 常驻守护服务（开机自启 + 崩溃秒级自愈）
echo "[4/5] 正在注册并启动 systemd 守护服务 quackboom.service..."
NODE_BIN="$(command -v node)"
sudo tee /etc/systemd/system/quackboom.service >/dev/null <<EOF
[Unit]
Description=QuackBoom Authoritative Multiplayer Server
After=network.target

[Service]
Type=simple
User=$(id -un)
WorkingDirectory=${APP_DIR}
Environment=NODE_ENV=production
Environment=HOST=0.0.0.0
Environment=PORT=${PORT}
ExecStart=${NODE_BIN} ${APP_DIR}/dist-server/index.mjs
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl daemon-reload
sudo systemctl enable quackboom.service
sudo systemctl restart quackboom.service

sleep 1.5
echo "[5/5] 正在进行本机健康自检..."
HEALTH_JSON="$(curl -fsS "http://127.0.0.1:${PORT}/healthz")"
echo "      健康检查通过: ${HEALTH_JSON}"

# 可选：一键配置 Caddy 自动签发 HTTPS / WSS 证书（供域名 ICP 备案通过后及微信小游戏使用）
if [[ -n "${ENABLE_HTTPS_DOMAIN}" ]]; then
  echo "[HTTPS] 正在为域名 ${ENABLE_HTTPS_DOMAIN} 配置 Caddy 自动 SSL 与 WSS 反代..."
  if ! command -v caddy >/dev/null 2>&1; then
    sudo apt-get update -y
    sudo apt-get install -y caddy
  fi
  sudo tee /etc/caddy/Caddyfile >/dev/null <<EOF
${ENABLE_HTTPS_DOMAIN}, www.${ENABLE_HTTPS_DOMAIN} {
    encode gzip
    reverse_proxy 127.0.0.1:${PORT}
}
EOF
  sudo systemctl enable caddy
  sudo systemctl restart caddy
  echo "[HTTPS] Caddy 已启动！WSS 地址: wss://${ENABLE_HTTPS_DOMAIN}/ws"
fi

PUB_IP="$(curl -fsS --max-time 4 https://ifconfig.me 2>/dev/null || curl -fsS --max-time 4 https://ipinfo.io/ip 2>/dev/null || echo '148.70.225.143')"

echo ""
echo "========================================================"
echo "  部署成功！《嘎嘎乱炸》联机服已在后台 7x24 小时运行！"
echo "--------------------------------------------------------"
echo "  1. 请确认腾讯云控制台 ->【防火墙】已添加规则放行："
echo "     协议: TCP  |  端口: ${PORT}  |  策略: 允许"
echo "  2. 浏览器免备案直连对战网址（发给朋友点开即玩）："
echo "     http://${PUB_IP}:${PORT}"
echo "  3. 常用运维命令："
echo "     查看实时日志: sudo journalctl -u quackboom -f"
echo "     一键拉取更新: bash /opt/quackboom/tools/deploy-ubuntu.sh"
echo "========================================================"
