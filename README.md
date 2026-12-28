# EvalMesh-衡脉评测中台

> **统一多项目质量度量与数据中台双向联动的企业级评测中台**  
> Unified Evaluation Middle Platform bridging Business/AI Projects & Data Middle Platform.

[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-22+-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)](https://react.dev/)

---

## 核心理念

**EvalMesh-衡脉评测中台** 解决多项目（LLM 应用、RAG 知识库、算法/推荐服务、业务 API）评测标准割裂、且与**数据中台**脱节的问题，打通四步质量数据闭环：

1. **数据中台供给（Upstream Sync）**：按血缘快照从数据中台同步黄金评测集与线上抽样集。
2. **统一评测执行（Composable Evaluation）**：通过多态适配器拨测目标项目，运用可编排指标算子打分，输出 `PASS` / `WARN` / `BLOCK` 质量门禁裁决。
3. **版本回归对比（A/B & Regression）**：基线版与候选版多维指标与逐条 Case 差异分析，防止线上退化。
4. **指标回流中台（Downstream Data Sink）**：评测结果按标准数仓宽表 Schema 通过 Outbox 可靠投递回流数据中台，同时支持外部项目将线上异常反馈沉淀回评测集。

---

## 工程架构（Monorepo）

| 模块 | 包名 | 说明 |
| :--- | :--- | :--- |
| **共享契约层** | [`packages/shared`](packages/shared) (`@evalmesh/shared`) | 跨端共享 TypeScript 类型、错误码、枚举与 Zod 校验 Schema |
| **外部接入 SDK** | [`packages/sdk`](packages/sdk) (`@evalmesh/sdk`) | 供其他业务项目与 CI/CD 流水线直接引入的轻量客户端 SDK |
| **中台后端服务** | [`apps/server`](apps/server) (`@evalmesh/server`) | Express + TypeScript + `node:sqlite` + 异步评测引擎 + 数据中台连接器 & 仿真接收端 |
| **中台前端控制台** | [`apps/web`](apps/web) (`@evalmesh/web`) | React + Vite + Tailwind CSS + Recharts 7 大核心模块控制台 |
| **规范文档体系** | [`docs/`](docs) | PRD 需求、系统架构、API 开放协议、开发规范与演进路线图 |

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

# 2. 构建共享包与 SDK
npm run build:packages

# 3. 启动本地开发环境（后端 :4100 + 前端 :5173）
npm run dev

# 4. 运行类型检查与自动化测试
npm run typecheck
npm test

# 5. 运行三进程跨服务真实联调闭环演示（需先启动 npm run dev）
npm run demo:mesh
```

启动后访问前端控制台：`http://localhost:5173`（后端健康检查：`http://localhost:4100/api/v1/health`）。  
系统默认预置 3 个典型接入项目、3 套带血缘信息的评测数据集、6 大评测算子、历史对比评测记录及内置数据中台仿真端，开箱即可体验完整评测与双向数据联动流程。
