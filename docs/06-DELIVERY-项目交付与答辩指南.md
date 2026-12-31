# EvalMesh-衡脉评测中台 — 项目交付与演示答辩指南

> 本文档用于项目汇报、技术架构评审、个人作品集展示以及新成员快速上手。

---

## 1. 一句话电梯演讲 (Elevator Pitch)

**EvalMesh-衡脉评测中台** 是一个面向多业务/AI 项目的企业级统一质量度量与发布门禁中台。它打破了“各项目评测脚本碎片化”和“评测与数据中台割裂”两大难题，以标准化协议打通 **「数据中台样本供给 → 多态目标统一评测与 LLM 裁判 → 多版本回归对比与门禁裁决 → Outbox 宽表指标回流数据中台 + 线上异常沉淀」** 全链路闭环。

---

## 2. 架构与工程核心亮点（汇报/面试加分点）

1. **严格的 Monorepo 契约驱动架构**：
   - `@evalmesh/shared` 统一定义全仓 TypeScript 类型、错误码与 `Zod` 运行时校验，杜绝前后端与 SDK 字段漂移。
   - `@evalmesh/sdk` 独立零额外依赖客户端，外部业务项目 5 行代码即可接入 CI 发布门禁（`assertQualityGate`）与线上反馈上报。
2. **与数据中台的真实双向联动设计**：
   - **上游血缘追踪**：同步上游 DWD 表样本时记录 `sourcePlatform` / `sourceTable` / `lineageSnapshotId`，将血缘透传至每次评测任务与下游事件。
   - **下游可靠回流（Outbox 模式）**：评测完成后先落库事件表 `data_sink_events`，再异步推送至数据中台宽表或 Webhook，支持投递审计与一键重试，同时提供 `/api/v1/open/metrics/export` 供数仓离线调度拉取。
3. **可插拔评测引擎与多维裁判**：
   - 7 大标准化算子（精确匹配、要点覆盖、中英文词元语义 F1、JSON Schema、延迟 SLA、安全红线一票否决、`LLM-as-a-Judge` Rubric 裁判），配合加权综合分与三级门禁（`PASS` / `WARN` / `BLOCK`）。
4. **企业级治理完备度**：
   - 内置 **定时巡检 + 飞书/钉钉/企微告警通道**、**RBAC 四角色权限隔离（scrypt 密码加盐 + HMAC 签名令牌）**、**全链路操作审计日志**、**JSONL/CSV 批量导入**、**Markdown 报告导出** 与 **Docker + PostgreSQL 迁移脚本 + GitHub Actions CI**。

---

## 3. 3 分钟现场演示脚本

1. **打开 `http://localhost:5173` 总览驾驶舱**：展示 KPI 卡片、趋势图与“数据中台 ↔ 衡脉评测中台 ↔ 业务项目”双向闭环拓扑。
2. **展示数据供给与导入**：进入「评测集与同步」→ 点击「从数据中台同步」看快照号递增与血缘追踪。
3. **跑一次真实评测 + 导出报告**：进入「评测执行中心」→ 发起 `v2.4.0-rc1`（PASS）与 `v2.0.0-bad`（BLOCK）评测 → 展示 `LLM 裁判多维质检` 评语并点击「导出 Markdown 质量报告」。
4. **展示版本对比与回归防线**：进入「多版本对比」→ 展示雷达图、P95 延迟下降与逐条用例升降差异。
5. **展示数据回流与线上闭环**：进入「数据中台互联」→ 展示星河 DWS 宽表入仓记录、模拟 Open API 线上上报并一键沉淀为回归用例。
6. **展示企业治理能力**：进入「巡检与告警」看门禁阻断自动派发的告警记录；进入「权限与审计」一键切换角色体验 RBAC 与全链路审计日志，并在「生产运行环境与裁判配置」中演示导出/导入配置备份与 OpenAPI 3.0 / Prometheus 端点。
7. **终端实测三进程真实跨服务联调**：执行 `npm run demo:mesh`，展示业务服务 (`:4201`) + 数据中台桥接服务 (`:4202`) + 衡脉中台 (`:4100`) 真实 HTTP 互通闭环！

---

## 4. 生产环境上线验收清单 (Go-Live Checklist)

在阿里云或任意企业生产环境交付前，逐项核对以下 8 项检查：

1. **一键安全初始化**：执行 `bash deploy/aliyun/deploy-aliyun.sh`（首次自动生成 32 字节随机 `EVALMESH_JWT_SECRET`、`EVALMESH_SECRET_KEY`、`EVALMESH_EXPORT_KEY`、`EVALMESH_METRICS_TOKEN` 及高强度 `EVALMESH_ADMIN_PASSWORD`，权限 `600`）。
2. **强认证与纯净模式**：确认 `.env` 中 `NODE_ENV=production`、`EVALMESH_REQUIRE_AUTH=true`、`EVALMESH_SEED_DEMO=false`、`EVALMESH_BLOCK_PRIVATE_URLS=true` 且已设置真实 `CORS_ORIGIN` 白名单。
3. **非 root 容器运行**：通过 `docker exec evalmesh-allinone id` 确认进程运行于 `uid=1000(node)` 非特权用户，且 `no-new-privileges` 已生效。
4. **HTTPS 与反向代理**：使用 `deploy/aliyun/nginx.evalmesh.conf` 配置域名（如 `eval.zystop.cn`）并通过 `certbot --nginx` 签发 TLS 证书。
5. **就绪探针验证**：访问 `https://<domain>/api/v1/ready`，确认返回 `status: "UP"`, `db: "OK"`, `version: "3.4.0"`。
6. **监控与文档对接**：将 `/api/v1/metrics/prometheus`（携带 `EVALMESH_METRICS_TOKEN`）接入 Prometheus / Grafana，并将 `/api/v1/openapi.json` 导入团队 Apifox / Postman。
7. **灾备演练**：在「权限与审计 → 生产运行环境」执行一次「导出平台配置备份 (JSON)」并在测试实例点击「导入配置备份」验证可重复幂等恢复。
8. **自动化质量门禁**：确认 CI 流水线（`.github/workflows/ci.yml`）中 `npm run build`、`npm run typecheck` 与 `npm test`（33/33）全部绿灯通过。
