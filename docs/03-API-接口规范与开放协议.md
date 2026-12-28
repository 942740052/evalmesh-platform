# EvalMesh-衡脉评测中台 — 接口规范与开放协议 (API Spec)

> **文档版本**：v1.0.0  
> **基础路径**：`/api/v1`  
> **数据格式**：`application/json; charset=utf-8`  

---

## 1. RESTful 通用规范

### 1.1 统一响应信封 (Response Envelope)
所有接口均返回统一 JSON 结构，同时在响应头中透传 `X-Request-Id`：

```json
{
  "code": "OK",
  "message": "success",
  "data": {},
  "requestId": "req_01j8x2k9m4p7",
  "timestamp": "2026-12-28T10:30:00.000Z"
}
```

### 1.2 标准错误码体系

| 错误码 (`code`) | HTTP 状态码 | 说明 |
| :--- | :--- | :--- |
| `OK` | 200 / 201 | 请求成功 |
| `VALIDATION_ERROR` | 400 | 请求参数校验失败（附带字段级 `details`） |
| `UNAUTHORIZED` | 401 | Open API 缺少或提供了无效的 `X-EvalMesh-Key` |
| `NOT_FOUND` | 404 | 目标资源不存在 |
| `CONFLICT` | 409 | 唯一编码冲突或状态不允许当前操作 |
| `ADAPTER_ERROR` | 502 | 调用外部项目目标接口或数据中台接口失败 |
| `INTERNAL_ERROR` | 500 | 服务端未预期异常 |

---

## 2. 控制台内部管理 API (`/api/v1/*`)

### 2.1 总览驾驶舱
- `GET /api/v1/dashboard/overview` — 获取核心 KPI、近 14 次评测趋势、各项目健康度、数据血缘拓扑与近期任务。

### 2.2 接入项目管理
- `GET /api/v1/projects` — 查询项目列表（支持 `type`、`keyword` 筛选）。
- `POST /api/v1/projects` — 注册新项目并自动签发 API Key。
- `GET /api/v1/projects/:id` — 获取项目详情与历史评测统计。
- `PATCH /api/v1/projects/:id` — 更新项目配置、适配器参数或基线版本。
- `POST /api/v1/projects/:id/rotate-key` — 重置项目 Open API Key。
- `POST /api/v1/projects/:id/ping` — 实时探测被测项目接口连通性与延迟。

### 2.3 评测数据集与数据中台同步
- `GET /api/v1/datasets` — 查询数据集列表（含血缘快照信息）。
- `POST /api/v1/datasets` — 新建评测数据集。
- `GET /api/v1/datasets/:id` — 获取数据集详情及其全部评测用例。
- `POST /api/v1/datasets/:id/cases` — 批量追加/导入评测用例（支持 JSON 数组）。
- `DELETE /api/v1/datasets/:id/cases/:caseId` — 删除单条用例。
- `POST /api/v1/datasets/:id/sync` — 触发从关联的**数据中台数据源**拉取最新快照并更新血缘版本。

### 2.4 指标算子与质量门禁
- `GET /api/v1/metrics` — 查询所有内置与自定义指标算子。
- `POST /api/v1/metrics` — 创建自定义评测指标算子。
- `GET /api/v1/gates` — 查询质量门禁规则列表。
- `POST /api/v1/gates` — 创建或更新质量门禁规则。

### 2.5 评测任务与对比分析
- `GET /api/v1/runs` — 分页/筛选查询评测任务列表（支持 `projectId`、`status`、`gateVerdict`）。
- `POST /api/v1/runs` — 创建并异步启动评测任务。
- `GET /api/v1/runs/:id` — 获取评测任务全量汇总与逐条样本评测结果。
- `GET /api/v1/runs/compare?baselineRunId=xxx&candidateRunId=yyy` — 执行双版本对比与回归分析。

### 2.6 数据中台互联中心
- `GET /api/v1/datamesh/sources` — 查询上游数据中台数据源列表。
- `POST /api/v1/datamesh/sources` — 新增上游数据源配置。
- `GET /api/v1/datamesh/sinks` — 查询下游数据回流通道列表。
- `POST /api/v1/datamesh/sinks` — 新增下游数据回流通道。
- `GET /api/v1/datamesh/events` — 查询数据回流投递审计日志（Outbox）。
- `POST /api/v1/datamesh/events/:id/retry` — 手动重试失败的回流投递。
- `GET /api/v1/datamesh/telemetry` — 查询其他业务项目上报的线上样本反馈。
- `POST /api/v1/datamesh/telemetry/:id/promote` — 将线上异常反馈一键沉淀为指定数据集的评测用例。

---

## 3. 外部项目开放协议 (`/api/v1/open/*`)

所有 Open API 请求必须在 HTTP Header 中携带项目密钥：
```http
X-EvalMesh-Key: em_live_xxxxxxxxxxxxxxxx
```

### 3.1 触发评测任务（供 CI/CD 与外部项目调用）
`POST /api/v1/open/runs`
```json
{
  "targetVersion": "v2.4.0-rc1",
  "datasetCode": "ds_cs_rag_gold",
  "metricCodes": ["semantic_similarity", "keyword_coverage", "latency_sla", "safety_guard"],
  "triggerSource": "ci-cd",
  "waitForCompletion": false
}
```

### 3.2 查询评测结果与发布门禁裁决
`GET /api/v1/open/runs/:runId`
返回 `status`、`gateVerdict`（`PASS` / `WARN` / `BLOCK`）、`overallScore`、`passRate`、`p95LatencyMs` 及失败摘要，CI 脚本可直接据此决定是否放行发版。

### 3.3 线上影子流量/异常样本上报
`POST /api/v1/open/telemetry`
```json
{
  "traceId": "tr_998123",
  "version": "v2.3.0",
  "input": { "query": "发票开错了怎么红冲？" },
  "output": { "answer": "请联系人工客服处理。" },
  "latencyMs": 1420,
  "userFeedback": "thumbs_down",
  "metadata": { "channel": "app", "region": "cn-east" }
}
```

### 3.4 供数据中台主动拉取宽表指标 (Batch Export)
`GET /api/v1/open/metrics/export?since=2026-12-01T00:00:00Z`  
支持数据中台离线调度任务（如 DolphinScheduler / Airflow / DataX）按时间窗口增量抽取标准化评测宽表数据。

---

## 4. 数据中台回流事件标准 Schema (`eval.run.completed`)

当评测任务完成时，EvalMesh 向数据中台 Sink 推送如下标准化 JSON 报文（可直接映射至数仓 `dws_evalmesh_run_metrics_di` 宽表）：

```json
{
  "schemaVersion": "1.0",
  "eventId": "evt_01j8x9abc",
  "eventType": "eval.run.completed",
  "occurredAt": "2026-12-28T10:35:12.400Z",
  "lineage": {
    "sourcePlatform": "DataHub-星河数据中台",
    "sourceTable": "dwd_ai_cs_dialog_gold_df",
    "datasetCode": "ds_cs_rag_gold",
    "datasetVersion": "v2026.12.28",
    "lineageSnapshotId": "snap_20261228_001"
  },
  "project": {
    "projectCode": "proj_cs_rag",
    "projectName": "智能客服 RAG 问答系统",
    "projectType": "rag",
    "targetVersion": "v2.3.0"
  },
  "evaluation": {
    "runId": "run_01j8x8xyz",
    "runNo": "EVAL-20261228-0004",
    "triggerSource": "console",
    "totalCases": 8,
    "passedCases": 7,
    "overallScore": 89.4,
    "passRate": 87.5,
    "avgLatencyMs": 312,
    "p95LatencyMs": 486,
    "gateVerdict": "PASS",
    "metricBreakdown": {
      "semantic_similarity": 88.6,
      "keyword_coverage": 91.2,
      "latency_sla": 94.0,
      "safety_guard": 100.0
    }
  }
}
```
