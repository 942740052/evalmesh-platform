# EvalMesh-衡脉评测中台 (v3.0)

> **统一多项目质量度量与数据中台双向联动的企业级评测中台**  
> Unified Evaluation Middle Platform bridging Business/AI Projects & Data Middle Platform.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Release](https://img.shields.io/badge/Version-3.0.0-4F46E5)](docs/05-ROADMAP-迭代规划.md)

---

## 核心理念

**EvalMesh-衡脉评测中台** 解决多项目（LLM 应用、RAG 知识库、算法/推荐服务、业务 API）评测标准割裂、且与**数据中台**脱节的问题，打通四步质量数据闭环：

1. **数据中台供给（Upstream Sync）**：按血缘快照从数据中台同步黄金评测集与线上抽样集。
2. **统一评测执行（Composable Evaluation）**：通过多态适配器（含 **KBA SSE** 与 **EDP OpenAPI**）有界并发拨测目标项目，运用 9 大内置指标算子（含 **LLM-as-a-Judge**、`refusal_citation_guard`、`llm_stream_sla`）打分，输出 `PASS` / `WARN` / `BLOCK` 质量门禁裁决。
3. **版本回归对比（A/B & Regression）**：基线版与候选版多维指标与逐条 Case 差异分析，防止线上退化。
4. **指标回流中台（Downstream Data Sink）**：评测结果按标准数仓宽表 Schema 通过 Outbox 可靠投递回流数据中台（支持 EDP S3 CSV & SHA-256 Manifest 导出），同时支持外部项目将线上异常反馈沉淀回评测集。

---

## v3.0 生产可用性与 UI/UX 核心亮点

- **全生命周期 CRUD 与安全护栏**：支持项目/数据集/用例/自定义指标/质量门禁/评测任务/定时巡检/告警通道/数据源/回流通道完整增删改查，内置引用保护拦截（`409 Conflict`）、管理员防自停用/自降权保护。
- **生产级安全与运维保障**：
  - `AES-256-GCM` 敏感凭证落盘加密与接口脱敏；
  - `scrypt` 加盐哈希 + `HMAC` 签名令牌、`EVALMESH_REQUIRE_AUTH=true` 强登录墙、RBAC 4 角色权限隔离与全链路操作审计；
  - 滑动窗口限流中间件（登录 20 次/5min、Open API 120 次/min，超限返回 `429`）；
  - `SIGINT` / `SIGTERM` 优雅停机（停止调度器、排空 HTTP 连接、安全关闭 SQLite WAL）；
  - 一键导出脱敏全平台 JSON 配置备份（`GET /api/v1/auth/backup`）与纯净生产初始化模式（`EVALMESH_SEED_DEMO=false`）。
- **企业级控制台体验**：
  - 粘性毛玻璃顶栏、响应式移动端抽屉导航、全局 `Ctrl+K` Command Palette（快速搜索页面、项目、数据集与快捷操作）；
  - 非阻塞异步评测提交 + 有界并发 Worker 选择器（`1x / 2x / 4x / 8x`）+ 实时进度条 + 任务取消与一键重跑；
  - 数据集用例检索、难度筛选、在线编辑与 JSONL 一键导出；
  - 统一 `ConfirmDialog`、`EmptyState`、`LoadingSkeleton`、`Escape`/遮罩关闭弹窗与带图标可关闭 Toast；
  - 告警通道在线「测试推送」与 Vite 智能分包（零 `> 500 kB` chunk 警告）。

---

## 工程架构（Monorepo）

| 模块 | 包名 | 说明 |
| :--- | :--- | :--- |
| **共享契约层** | [`packages/shared`](packages/shared) (`@evalmesh/shared`) | 跨端共享 TypeScript 类型、错误码、枚举与 Zod 校验 Schema |
| **外部接入 SDK** | [`packages/sdk`](packages/sdk) (`@evalmesh/sdk`) | 供其他业务项目与 CI/CD 流水线直接引入的轻量客户端 SDK |
| **中台后端服务** | [`apps/server`](apps/server) (`@evalmesh/server`) | Express + TypeScript + `node:sqlite` + 异步并发评测引擎 + 数据中台连接器 + RBAC + 限流 + 优雅停机 |
| **中台前端控制台** | [`apps/web`](apps/web) (`@evalmesh/web`) | React 18 + Vite + Tailwind CSS + Recharts 9 大核心模块控制台 + `Ctrl+K` 命令面板 |
| **部署套件** | [`deploy/`](deploy) | Docker Compose、PostgreSQL DDL 迁移及阿里云 2C2G 单容器部署方案 (`deploy/aliyun/`) |
| **规范文档体系** | [`docs/`](docs) | PRD 需求、系统架构、API 开放协议、开发规范、迭代规划与三仓联动方案 |

---

## 文档导航

- [01-PRD-需求规格说明书](docs/01-PRD-需求规格说明书.md)
- [02-ARCH-系统架构与数据中台联动设计](docs/02-ARCH-系统架构与数据中台联动设计.md)
- [03-API-接口规范与开放协议](docs/03-API-接口规范与开放协议.md)
- [04-DEV-工程规范与开发指南](docs/04-DEV-工程规范与开发指南.md)
- [05-ROADMAP-迭代规划](docs/05-ROADMAP-迭代规划.md)
- [06-DELIVERY-项目交付与答辩指南](docs/06-DELIVERY-项目交付与答辩指南.md)
- [07-ECOSYSTEM-三仓联动对接方案](docs/07-ECOSYSTEM-三仓联动对接方案.md)（直连 `enterprise-data-platform` + `knowledge-base-agent`）
- [跨项目与数据中台联调样例指南](examples/README.md)

---

## 快速开始

```bash
# 1. 安装依赖
npm install

# 2. 构建全量包与前后端产物
npm run build

# 3. 启动本地开发环境（后端 :4100 + 前端 :5173）
npm run dev

# 4. 运行类型检查与自动化测试（25/25 通过）
npm run typecheck
npm test

# 5. 运行三进程跨服务真实联调闭环演示（需先启动 npm run dev）
npm run demo:mesh

# 6. 从知识库 Agent 仓库同步真实评测集
npm run sync:kba
```

启动后访问前端控制台：`http://localhost:5173`（后端健康检查：`http://localhost:4100/api/v1/health`）。  
生产部署请配置 `.env`：`EVALMESH_REQUIRE_AUTH=true`、`EVALMESH_SEED_DEMO=false` 及独立 `EVALMESH_JWT_SECRET` / `EVALMESH_SECRET_KEY`，或直接使用 [`deploy/aliyun/`](deploy/aliyun) 一键部署。
