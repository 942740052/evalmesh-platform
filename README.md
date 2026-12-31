# EvalMesh-衡脉评测中台 (v3.5)

> **统一多项目质量度量与三大中台（数据中台 EDP × 评测中台 EvalMesh × 安全风控中台 RiskShield）双向联动的企业级通用评测中枢**  
> Universal Evaluation Middle Platform bridging ANY Business/AI/Data/Algorithm Project with Data & Risk Control Middle Platforms.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Release](https://img.shields.io/badge/Version-3.5.0-0F766E)](docs/05-ROADMAP-迭代规划.md)

---

## 核心理念

**EvalMesh-衡脉评测中台** 解决多项目（LLM 应用、RAG 知识库、算法/推荐服务、业务 API）评测标准割裂、且与**数据中台**脱节的问题，打通四步质量数据闭环：

1. **数据中台供给（Upstream Sync）**：按血缘快照从数据中台同步黄金评测集与线上抽样集。
2. **统一评测执行（Composable Evaluation）**：通过多态适配器（默认通用 **`http-json`** 支持 `POST`/`GET`/`PUT` 与 `raw-input` 零改造透传、`template` 模板、`openai-compatible`、`kba-sse`、`edp-metrics-api`、`webhook-async`）有界并发拨测**任意类型项目**（预设 8 大场景 + 无限自定义类型），运用 **12 大内置通用算子**（含 `field_assertions` 通用多字段断言、`numeric_tolerance` 数值误差精度、`regex_match` 正则格式契约、**LLM-as-a-Judge**、`refusal_citation_guard`、`llm_stream_sla`）打分，输出 `PASS` / `WARN` / `BLOCK` 质量门禁裁决。
3. **版本回归对比（A/B & Regression）**：基线版与候选版多维指标与逐条 Case 差异分析，防止线上退化。
4. **指标回流中台（Downstream Data Sink）**：评测结果按标准数仓宽表 Schema 通过 Outbox 可靠投递回流数据中台（支持 EDP S3 CSV & SHA-256 Manifest 导出），同时支持外部项目将线上异常反馈沉淀回评测集。

---

## v3.5 三大中台 100% 双向闭环（EDP × EvalMesh × RiskShield）

- **EvalMesh → RiskShield 原生安全反馈收紧**：新增 `riskshield-feedback` 下游回流通道，评测完成后自动提取安全分与失败样本，严格对齐 RiskShield `POST /api/v1/open/trimesh/eval-feedback` 契约投递（携带 `X-API-Key` + Outbox 重试），触发风控中台自动建单并收紧目标应用为 `FAIL_CLOSE`。
- **RiskShield → EvalMesh 原生红队样本接收**：新增 `POST /api/v1/open/trimesh/riskshield-samples` 开放端点，支持原始报文 `X-RiskShield-Signature`（HMAC-SHA256 常量时间验签）与 `X-EvalMesh-Key` 双鉴权，将风控拦截的 Prompt 注入 / SQL 注入等红队样本自动写入线上异常池并支持一键沉淀为回归评测用例。
- **生产交付与可观测基座（v3.4）**：全平台事务性幂等备份/恢复、`/api/v1/ready`、`/api/v1/metrics/prometheus`、`/api/v1/openapi.json`、结构化 HTTP 访问日志、全局 `ErrorBoundary`、Hash 刷新留页、非 root 加固容器镜像与阿里云独立子域名 HTTPS（`https://eval.zystop.cn`）正式上线。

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
- [07-ECOSYSTEM-三仓联动对接方案](docs/07-ECOSYSTEM-三仓联动对接方案.md)（三大中台 `EDP × EvalMesh × RiskShield` + 业务项目 `knowledge-base-agent` 全景联动）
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

# 4. 运行类型检查与自动化测试（34/34 通过）
npm run typecheck
npm test

# 5. 运行三进程跨服务真实联调闭环演示（需先启动 npm run dev）
npm run demo:mesh

# 6. 从知识库 Agent 仓库同步真实评测集
npm run sync:kba
```

启动后访问前端控制台：`http://localhost:5173`（就绪探针：`http://localhost:4100/api/v1/ready` · OpenAPI 3.0：`http://localhost:4100/api/v1/openapi.json`）。  
生产部署请直接运行 [`deploy/aliyun/deploy-aliyun.sh`](deploy/aliyun/deploy-aliyun.sh)（首次部署自动生成高强度随机密钥与强密码并开启强认证），或参照 [`.env.example`](.env.example) 手动配置生产参数。
