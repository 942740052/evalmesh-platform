#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/evalmesh}"
REPO_URL="${REPO_URL:-https://github.com/942740052/evalmesh-platform.git}"

gen_hex_secret() {
  if command -v openssl >/dev/null 2>&1; then
    openssl rand -hex 32
  elif command -v node >/dev/null 2>&1; then
    node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  else
    head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n'
  fi
}

gen_admin_password() {
  if command -v openssl >/dev/null 2>&1; then
    echo "Em@$(openssl rand -base64 15 | tr -dc 'A-Za-z0-9' | head -c 14)"
  else
    echo "Em@$(gen_hex_secret | head -c 14)"
  fi
}

echo "=== [1/4] 准备代码目录: ${APP_DIR} ==="
if [ ! -d "${APP_DIR}/.git" ]; then
  sudo mkdir -p "${APP_DIR}"
  sudo chown -R "$USER:$USER" "${APP_DIR}"
  git clone "${REPO_URL}" "${APP_DIR}"
else
  cd "${APP_DIR}"
  git pull --ff-only origin main
fi

cd "${APP_DIR}"

echo "=== [2/4] 检查并初始化生产级环境变量 .env ==="
GENERATED_ADMIN_PWD=""
if [ ! -f .env ]; then
  JWT_SECRET="$(gen_hex_secret)"
  ENC_SECRET="$(gen_hex_secret)"
  EXPORT_KEY="em_export_$(gen_hex_secret | head -c 24)"
  METRICS_TOKEN="em_prom_$(gen_hex_secret | head -c 24)"
  GENERATED_ADMIN_PWD="$(gen_admin_password)"

  cat > .env <<EOF
# EvalMesh-衡脉评测中台 生产环境自动生成配置
NODE_ENV=production
PORT=4100
HOST=0.0.0.0
SERVE_STATIC_WEB=true
EVALMESH_DB_DRIVER=sqlite
EVALMESH_DB_PATH=/app/data/evalmesh.db

# 强认证、纯净生产库与内网 SSRF 防护
EVALMESH_REQUIRE_AUTH=true
EVALMESH_SEED_DEMO=false
EVALMESH_BLOCK_PRIVATE_URLS=true
EVALMESH_JWT_SECRET=${JWT_SECRET}
EVALMESH_SECRET_KEY=${ENC_SECRET}
EVALMESH_ADMIN_PASSWORD=${GENERATED_ADMIN_PWD}
EVALMESH_EXPORT_KEY=${EXPORT_KEY}
EVALMESH_METRICS_TOKEN=${METRICS_TOKEN}

# 建议修改为你的正式前端访问域名（逗号分隔）
CORS_ORIGIN=https://eval.zystop.cn

# 并发度与定时巡检开关
EVALMESH_CONCURRENCY=4
EVALMESH_ENABLE_SCHEDULER=false
EOF
  chmod 600 .env
  echo "✅ 已自动生成高强度随机密钥与生产 .env（权限 600）。"
  echo "🔐 首次初始化管理员账号: admin"
  echo "🔐 首次初始化管理员密码: ${GENERATED_ADMIN_PWD}  (请立即妥善保存，后续可在控制台修改)"
else
  echo "ℹ️  检测到已有 .env，保持现有密钥配置不变。"
fi

echo "=== [3/4] 构建并启动单容器低内存加固版 EvalMesh (127.0.0.1:4100) ==="
docker compose -f deploy/aliyun/docker-compose.aliyun.yml up -d --build

echo "=== [4/4] 生产就绪探针 (/api/v1/ready) 验证 ==="
READY=0
for i in $(seq 1 15); do
  if curl -fsS http://127.0.0.1:4100/api/v1/ready; then
    echo ""
    READY=1
    break
  fi
  sleep 1
done

if [ "${READY}" -ne 1 ]; then
  echo "❌ 服务未在 15 秒内通过就绪检查，请执行 docker logs evalmesh-allinone 排查。"
  exit 1
fi

echo "✅ EvalMesh-衡脉评测中台生产部署完成！"
echo "   - OpenAPI 3.0 规范: http://127.0.0.1:4100/api/v1/openapi.json"
echo "   - 下一步配置 Nginx 站点 eval.zystop.cn 并执行 certbot --nginx -d eval.zystop.cn 即可启用 HTTPS。"
