#!/usr/bin/env bash
# ==============================================================================
# 《嘎嘎乱炸 · QuackBoom!》Ubuntu 轻量云服务器一键全自动部署 / 热更新脚本
# 适用环境：腾讯云轻量应用服务器 Ubuntu 22.04 / 24.04 / 26.04 LTS (2C2G+)
#
# 正式站 https://save.sanplay.asia/quackboom/ 复用服务器上的共享 Caddy 路由。
# 更新命令：bash /opt/quackboom/tools/deploy-ubuntu.sh
# 独立服务器首次初始化才需要 --https <独立域名>。
# ==============================================================================
set -euo pipefail

APP_DIR="/opt/quackboom"
REPO_URL="${REPO_URL:-https://github.com/rare1fy/QuackBoom.git}"
PORT="${PORT:-8787}"
PUBLIC_URL="https://save.sanplay.asia/quackboom/"
ENABLE_HTTPS_DOMAIN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --https)
      domain="${2:?请指定域名}"
      if [[ "${domain}" != "save.sanplay.asia" ]]; then
        if sudo test -f /etc/caddy/Caddyfile && sudo grep -qF 'save.sanplay.asia' /etc/caddy/Caddyfile; then
          echo "保留正式站点的共享 Caddy 配置，请使用默认更新命令。" >&2
          exit 1
        fi
        ENABLE_HTTPS_DOMAIN="${domain}"
        PUBLIC_URL="https://${domain}/"
      fi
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

# 2. 只快进到发布版本。部署机无法连接 GitHub 时可用 REPO_URL 指向已校验的 main 增量包。
echo "[2/5] 正在同步最新游戏与服务器源码至 ${APP_DIR}..."
if [[ ! -d "${APP_DIR}" ]]; then
  sudo install -d -o "$(id -u)" -g "$(id -g)" "${APP_DIR}"
fi

if [[ -d "${APP_DIR}/.git" ]]; then
  test "$(git -C "${APP_DIR}" branch --show-current)" = main
  timeout 60s git -C "${APP_DIR}" fetch --no-tags "${REPO_URL}" refs/heads/main:refs/remotes/origin/main
  git -C "${APP_DIR}" merge --ff-only origin/main
  test "$(git -C "${APP_DIR}" rev-parse HEAD)" = "$(git -C "${APP_DIR}" rev-parse origin/main)"
else
  git clone --depth 1 --branch main "${REPO_URL}" "${APP_DIR}"
fi

# 3. 安装依赖并构建前端单文件包 + 权威联机服
echo "[3/5] 正在编译 Web 试玩单文件与 Node 权威物理联机服..."
cd "${APP_DIR}"
npm install --no-save --no-audit --no-fund --registry=https://registry.npmmirror.com || npm install --no-save --no-audit --no-fund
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

# 正式域名和本机端口分开检查，避免共享网关误转发到其他应用或旧版本。
echo "正在核对公开站点 ${PUBLIC_URL} ..."
curl -fsS --max-time 15 "${PUBLIC_URL}healthz" | node -e '
  const status = JSON.parse(require("fs").readFileSync(0, "utf8"));
  if (status.game !== "QuackBoom" || status.ok !== true) process.exit(1);
'
if ! curl -fsS --compressed --max-time 90 "${PUBLIC_URL}" | cmp -s dist/index.html -; then
  echo "正式首页与本次构建不一致或无法访问，请检查 ${PUBLIC_URL}" >&2
  exit 1
fi

echo ""
echo "========================================================"
echo "  部署成功！《嘎嘎乱炸》联机服已在后台 7x24 小时运行！"
echo "--------------------------------------------------------"
echo "  正式试玩地址：${PUBLIC_URL}"
echo "  常用运维命令："
echo "     查看实时日志: sudo journalctl -u quackboom -f"
echo "     一键拉取更新: bash /opt/quackboom/tools/deploy-ubuntu.sh"
echo "========================================================"
