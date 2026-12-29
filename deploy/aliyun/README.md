# EvalMesh-衡脉评测中台 — 阿里云 2C2G 轻量上线指南 (`eval.zystop.cn`)

本部署方案专为 **2 核 2G 阿里云轻量应用服务器（`106.15.227.145`）** 定制，可与现有的 `https://zystop.cn`（作品集）和 `https://demo.zystop.cn`（企业知识库 Agent）安全共存：

- **单容器低内存架构**：后端 Node 22 直接托管编译好的 React SPA，设置 `NODE_OPTIONS=--max-old-space-size=256` 且 Docker 内存硬上限 `320m`，实测常驻内存仅约 **60–90 MB**。
- **回环隔离安全**：容器仅监听 `127.0.0.1:4100`，公网流量统一由宿主机 Nginx + HTTPS 证书转发。

---

## 三步上线操作

### 1. 配置 DNS 解析
在阿里云域名解析控制台为 `zystop.cn` 添加一条 A 记录：
- 主机记录：`eval`
- 记录值：`106.15.227.145`

### 2. 登录服务器执行一键部署
```bash
curl -fsSL https://raw.githubusercontent.com/942740052/evalmesh-platform/main/deploy/aliyun/deploy-aliyun.sh | bash
```

> **生产安全加固（强烈推荐）**：编辑 `/opt/evalmesh/.env` 设置强认证与加密密钥后重启容器 `docker compose -f deploy/aliyun/docker-compose.aliyun.yml up -d`：
> - `EVALMESH_REQUIRE_AUTH=true`（启用全站登录墙）
> - `EVALMESH_SEED_DEMO=false`（纯净生产模式，仅创建 `admin` 账号）
> - `EVALMESH_ADMIN_PASSWORD=<你的强密码>`、`EVALMESH_JWT_SECRET=<随机密钥>`、`EVALMESH_SECRET_KEY=<独立加密密钥>`
> - `EVALMESH_CONCURRENCY=4`（评测有界并发数）、`EVALMESH_ENABLE_SCHEDULER=false`（按需开启后台自动巡检）

### 3. 配置宿主机 Nginx 与免费 HTTPS 证书
```bash
sudo cp /opt/evalmesh/deploy/aliyun/eval.zystop.cn.conf /etc/nginx/sites-available/eval.zystop.cn
sudo ln -sf /etc/nginx/sites-available/eval.zystop.cn /etc/nginx/sites-enabled/eval.zystop.cn
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d eval.zystop.cn
```

完成后即可通过 **`https://eval.zystop.cn`** 公网访问你的 **EvalMesh-衡脉评测中台**，并在主页 `https://zystop.cn/` 上挂为在线作品链接！
