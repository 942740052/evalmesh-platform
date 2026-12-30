# EvalMesh-衡脉评测中台 (v3.1)

> **统一多项目质量度量与数据中台双向联动的企业级通用评测中枢**  
> Universal Evaluation Middle Platform bridging ANY Business/AI/Data/Algorithm Project & Data Middle Platform.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Release](https://img.shields.io/badge/Version-3.1.0-4F46E5)](docs/05-ROADMAP-迭代规划.md)

---

## 核心理念

**EvalMesh-衡脉评测中台** 解决多项目（LLM 应用、RAG 知识库、算法/推荐服务、业务 API）评测标准割裂、且与**数据中台**脱节的问题，打通四步质量数据闭环：

1. **数据中台供给（Upstream Sync）**：按血缘快照从数据中台同步黄金评测集与线上抽样集。
2. **统一评测执行（Composable Evaluation）**：通过多态适配器（默认通用 **`http-json`** 支持 `POST`/`GET`/`PUT` 与 `raw-input` 零改造透传、`template` 模板、`openai-compatible`、`kba-sse`、`edp-metrics-api`、`webhook-async`）有界并发拨测**任意类型项目**（预设 8 大场景 + 无限自定义类型），运用 **12 大内置通用算子**（含 `field_assertions` 通用多字段断言、`numeric_tolerance` 数值误差精度、`regex_match` 正则格式契约、**LLM-as-a-Judge**、`refusal_citation_guard`、`llm_stream_sla`）打分，输出 `PASS` / `WARN` / `BLOCK` 质量门禁裁决。
3. **版本回归对比（A/B & Regression）**：基线版与候选版多维指标与逐条 Case 差异分析，防止线上退化。
4. **指标回流中台（Downstream Data Sink）**：评测结果按标准数仓宽表 Schema 通过 Outbox 可靠投递回流数据中台（支持 EDP S3 CSV & SHA-256 Manifest 导出），同时支持外部项目将线上异常反馈沉淀回评测集。

---

## v3.1 全类型通用评测中枢 & UI/UX 核心亮点

- **无限项目类型与零改造 REST 接入**：放开项目类型为 8 大通用预设（RAG / LLM / 算法风控 / 业务 API / 数据服务 / 搜索排序 / 工作流 / 通用）+ **任意自定义类型**；默认接入协议升级为 `http-json`，支持直接透传用例 `input` JSON、自定义请求体模板、自定义健康探测 URL 及 `Bearer Token` 新建即加密。
- **12 大通用与 AI 混合算子**：新增 `numeric_tolerance`（数值误差容限）、`regex_match`（正则格式契约）、`field_assertions`（嵌套路径 `eq/neq/gt/gte/lt/lte/contains/exists` 多字段断言），同一评测用例支持多种算子无冲突混用。
- **简约高级控制台体验**：全新 `SegmentedControl`（文本问答 / 通用 JSON 双模式用例编辑 + 一键断言模板）、2×3 可视化协议卡片、折叠高级配置、柔和焦点光晕与入场微动画、「发起评测弹窗 → + 注册新项目」无缝闭环。
- **全生命周期 CRUD 与生产保障**：完整增删改查 + `409 Conflict` 引用/默认/防自停用保护 + 滑动窗口限流（`429`）+ `SIGINT`/`SIGTERM` 优雅停机 + 脱敏 JSON 配置备份 + Vite 智能分包（零 `> 500 kB` 警告）。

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

# 4. 运行类型检查与自动化测试（27/27 通过）
npm run typecheck
npm test

# 5. 运行三进程跨服务真实联调闭环演示（需先启动 npm run dev）
npm run demo:mesh

# 6. 从知识库 Agent 仓库同步真实评测集
npm run sync:kba
```

启动后访问前端控制台：`http://localhost:5173`（后端健康检查：`http://localhost:4100/api/v1/health`）。  
生产部署请配置 `.env`：`EVALMESH_REQUIRE_AUTH=true`、`EVALMESH_SEED_DEMO=false` 及独立 `EVALMESH_JWT_SECRET` / `EVALMESH_SECRET_KEY`，或直接使用 [`deploy/aliyun/`](deploy/aliyun) 一键部署。
