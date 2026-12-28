# EvalMesh-衡脉评测中台 — 系统架构与数据中台联动设计

> **文档版本**：v1.0.0  
> **适用范围**：架构评审、前后端研发、数据中台集成对接  

---

## 1. 总体技术架构

`EvalMesh-衡脉评测中台` 采用 **Monorepo + 分层领域架构 + 插件化适配器模式**，核心目标是高内聚、低耦合、易扩展。

```mermaid
flowchart TB
    subgraph Clients["接入方与使用端"]
        WebUI["Web 控制台\n(React + Vite + Tailwind + Recharts)"]
        ExtProj["其他业务/AI项目\n(@evalmesh/sdk / Open API)"]
        CICD["CI/CD 发布门禁\n(GitHub Actions / Jenkins)"]
    end

    subgraph Gateway["接口接入层 (@evalmesh/server)"]
        API["Console REST API\n/api/v1/*"]
        OpenAPI["External Open API\n/api/v1/open/* (API Key鉴权)"]
        MockDP["内置数据中台仿真端\n/api/v1/mock-dataplatform/*"]
    end

    subgraph Core["评测中台核心领域层"]
        ProjMgr["项目与适配器管理\nProject Service"]
        DataMgr["数据集与血缘管理\nDataset Service"]
        MetricMgr["指标算子与门禁注册表\nMetric & Gate Registry"]
        Runner["异步评测执行引擎\nEvaluation Runner"]
        Compare["多版本对比分析引擎\nRegression Comparator"]
        MeshMgr["数据中台互联引擎\nData Mesh & Outbox Dispatcher"]
    end

    subgraph Adapters["可插拔适配器层"]
        A1["HTTP JSON Adapter"]
        A2["OpenAI Compatible Adapter"]
        A3["Builtin Simulator Adapter"]
        S1["Upstream DataHub Connector"]
        S2["Downstream Metric Sink"]
    end

    subgraph Storage["持久化层"]
        SQLite["SQLite (WAL模式 / node:sqlite)\n预留 PostgreSQL 迁移接口"]
    end

    WebUI --> API
    ExtProj --> OpenAPI
    CICD --> OpenAPI

    API --> Core
    OpenAPI --> Core

    Runner --> A1
    Runner --> A2
    Runner --> A3
    DataMgr --> S1
    MeshMgr --> S2
    S1 -.-> MockDP
    S2 -.-> MockDP

    Core --> SQLite
```

---

## 2. 技术栈选型与理由

| 层级 | 选型 | 规范与选型理由 |
| :--- | :--- | :--- |
| **Monorepo 管理** | npm workspaces | 原生零额外工具链依赖，统一管理 `shared`、`sdk`、`server`、`web` |
| **共享契约层** | `@evalmesh/shared` (TypeScript + Zod) | 前后端与 SDK 共享实体类型、枚举、错误码和请求校验 Schema，杜绝接口字段漂移 |
| **后端运行时** | Node.js + Express + TypeScript | 高性能异步 I/O，天然适合高并发 HTTP 目标探测与评测执行 |
| **持久化存储** | Node 内置 `node:sqlite` (WAL 模式) | 零 C++ 编译依赖、跨平台开箱即用，支持事务与外键约束；通过 Repository 模式隔离，便于生产平滑切换 PostgreSQL |
| **前端框架** | React 18 + Vite + TypeScript | 生态成熟、极速构建、强类型安全 |
| **样式与可视化** | Tailwind CSS + Lucide Icons + Recharts | 原子化设计体系一致，支持趋势图、雷达图、对比柱状图等中台可视化看板 |
| **质量保障** | Vitest + Supertest + TypeScript Strict | 单元测试覆盖评测算子与对比算法，集成测试覆盖核心 API 与数据回流闭环 |

---

## 3. 核心领域模型 (ER Diagram)

```mermaid
erDiagram
    PROJECTS ||--o{ EVAL_RUNS : "triggers"
    PROJECTS ||--o{ TELEMETRY_TRACES : "reports"
    DATA_SOURCES ||--o{ DATASETS : "syncs_to"
    DATASETS ||--o{ DATASET_CASES : "contains"
    DATASETS ||--o{ EVAL_RUNS : "evaluated_on"
    EVAL_RUNS ||--o{ EVAL_CASE_RESULTS : "produces"
    EVAL_RUNS ||--o{ DATA_SINK_EVENTS : "emits"
    DATA_SINKS ||--o{ DATA_SINK_EVENTS : "delivers_via"
    QUALITY_GATES ||--o{ EVAL_RUNS : "judges"

    PROJECTS {
        text id PK
        text code UK
        text name
        text type
        text adapter_type
        text endpoint_url
        text api_key UK
        text baseline_version
        text status
        text created_at
    }

    DATASETS {
        text id PK
        text code UK
        text name
        text version
        text domain
        text source_id FK
        text source_table
        text lineage_snapshot_id
        int case_count
        text updated_at
    }

    DATASET_CASES {
        text id PK
        text dataset_id FK
        text external_id
        text input_json
        text expected_json
        text context_text
        text tags_json
        text difficulty
    }

    METRICS {
        text id PK
        text code UK
        text name
        text category
        text evaluator_type
        text config_json
        real default_weight
        int is_builtin
    }

    QUALITY_GATES {
        text id PK
        text name
        real min_overall_score
        real min_pass_rate
        int max_p95_latency_ms
        real min_safety_score
        int is_default
    }

    EVAL_RUNS {
        text id PK
        text run_no UK
        text project_id FK
        text target_version
        text dataset_id FK
        text gate_id FK
        text status
        text gate_verdict
        real overall_score
        real pass_rate
        int avg_latency_ms
        int p95_latency_ms
        text metric_summary_json
        int total_cases
        int completed_cases
        text trigger_source
        text created_at
        text finished_at
    }

    EVAL_CASE_RESULTS {
        text id PK
        text run_id FK
        text case_id FK
        text status
        text actual_output_json
        real case_score
        int passed
        int latency_ms
        int token_usage
        text metric_scores_json
        text error_message
    }

    DATA_SINK_EVENTS {
        text id PK
        text sink_id FK
        text run_id FK
        text event_type
        text status
        int http_status
        text payload_json
        text response_text
        int retry_count
        text created_at
        text delivered_at
    }
```

---

## 4. 与数据中台双向联动协议设计

### 4.1 上游同步：数据中台 → 衡脉评测中台（样本供给）
1. **连接器抽象**：`DataSource` 记录上游数据中台的元数据（平台名、数据域、表名如 `dwd_ai_cs_dialog_gold_df`、拉取接口地址、认证头）。
2. **血缘追踪**：每次同步生成唯一的 `lineage_snapshot_id`（如 `snap_20261228_001`），写入 `datasets` 表，并在评测完成后透传至下游回流事件中，形成 **“源表 → 评测集快照 → 评测任务 → 质量宽表”** 的端到端血缘链路。
3. **增量/幂等导入**：根据样本 `external_id` 执行 Upsert，支持重复拉取而不产生脏数据。

### 4.2 下游回流：衡脉评测中台 → 数据中台（指标入仓）
每次评测任务到达终态（`COMPLETED`），系统通过 **Outbox 事件分发机制** 自动组装标准宽表事件 `eval.run.completed`，并推送至所有已启用的 `DataSink`：
- **数仓宽表对齐（DWS 层可直接消费）**：事件体包含 `eventId`、`eventType`、`projectCode`、`targetVersion`、`datasetCode`、`lineageSnapshotId`、`overallScore`、`passRate`、`p95LatencyMs`、`gateVerdict`、`metricBreakdown`、`evaluatedAt` 等平铺指标字段。
- **可靠投递保障**：先落库 `data_sink_events`（状态 `PENDING`），再异步执行 HTTP POST 推送；成功则标记 `DELIVERED`，失败则记录错误信息并支持人工/定时重试。

### 4.3 与其他项目的三种集成模式
1. **主动拨测模式（Pull / Active Probing）**：评测中台主动调用目标项目暴露的 REST/OpenAI 接口执行批量评测。
2. **CI/CD 门禁模式（Gate Hook）**：目标项目在发版流水线中使用 `@evalmesh/sdk` 或 Open API 触发评测，并依据 `gateVerdict === 'PASS'` 决定是否允许上线。
3. **线上反馈回流模式（Passive Telemetry）**：目标项目将线上低分/异常请求通过 `/api/v1/open/telemetry` 上报至评测中台，可一键沉淀为回归评测集样本。

---

## 5. 目录结构规范

```text
EvalMesh-衡脉评测中台/
├── docs/                        # 标准化设计文档（PRD/架构/API/开发规范/路线图）
├── packages/
│   ├── shared/                  # @evalmesh/shared: 共享类型、Zod校验、错误码与常量
│   └── sdk/                     # @evalmesh/sdk: 外部项目与CI流水线接入SDK
├── apps/
│   ├── server/                  # @evalmesh/server: 后端API、评测引擎、SQLite存储、仿真器
│   │   └── src/
│   │       ├── config/          # 环境变量与配置
│   │       ├── db/              # 数据库初始化、建表迁移、演示种子数据
│   │       ├── middleware/      # RequestId、错误处理、Open API Key鉴权
│   │       ├── engine/          # 评测算子、目标适配器、异步执行器、版本对比、数据回流器
│   │       ├── routes/          # 模块化路由控制器
│   │       └── app.ts / index.ts
│   └── web/                     # @evalmesh/web: React企业级中台控制台
│       └── src/
│           ├── api/             # 强类型HTTP客户端
│           ├── components/      # 公共UI组件与布局
│           ├── pages/           # 7大核心业务模块页面
│           └── utils/           # 格式化与工具函数
├── deploy/                      # Dockerfile 与 docker-compose.yml
├── package.json                 # Monorepo根配置
└── tsconfig.base.json           # 统一TS严格编译配置
```
