#!/usr/bin/env bash
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/evalmesh}"
REPO_URL="${REPO_URL:-https://github.com/942740052/evalmesh-platform.git}"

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

echo "=== [2/4] 检查环境变量文件 .env ==="
if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env
  echo "已生成默认 .env（权限 600），建议后续按需补充 EVALMESH_JWT_SECRET 与 EVALMESH_JUDGE_API_KEY。"
fi

echo "=== [3/4] 构建并启动单容器低内存版 EvalMesh (127.0.0.1:4100) ==="
docker compose -f deploy/aliyun/docker-compose.aliyun.yml up -d --build

echo "=== [4/4] 健康探活 ==="
sleep 4
curl -fsS http://127.0.0.1:4100/api/v1/health && echo ""
echo "✅ EvalMesh-衡脉评测中台部署完成！下一步配置 Nginx 站点 eval.zystop.cn 并执行 certbot --nginx -d eval.zystop.cn 即可启用 HTTPS。"
