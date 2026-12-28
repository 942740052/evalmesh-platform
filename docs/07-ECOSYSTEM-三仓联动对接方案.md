# EvalMesh-衡脉评测中台 — 三仓联动对接方案

> **适用仓库生态**：
> 1. **数据中台**：[942740052/enterprise-data-platform](https://github.com/942740052/enterprise-data-platform)（EDP，Spring Boot + Keycloak + PostgreSQL/S3）
> 2. **知识库 Agent**：[942740052/knowledge-base-agent](https://github.com/942740052/knowledge-base-agent)（KBA，FastAPI + LangGraph + Vue 3）
> 3. **评测中台**：[942740052/evalmesh-platform](https://github.com/942740052/evalmesh-platform)（EvalMesh-衡脉评测中台）

---

## 1. 三仓全景联动拓扑

```mermaid
flowchart LR
    EDP["enterprise-data-platform\n通用企业数据中台 (EDP :5174)"]
    KBA["knowledge-base-agent\n企业知识库 Agent (KBA :8000)"]
    EM["evalmesh-platform\nEvalMesh-衡脉评测中台 (:4100 / :5173)"]

    EDP -->|"1. edp-api-pull\n拉取已发布指标目录与质量批次"| EM
    EM -->|"2. edp-metrics-api\n拨测 /api/v1/metrics/query 核对零售/工单口径与时效"| EDP
    EM -->|"3. kba-sse\n调用 /api/chat 解析 SSE event:final\n执行拒答闸(0%幻觉)与引用溯源评测"| KBA
    KBA -.->|"4. @evalmesh/sdk\nCI门禁 assertQualityGate + 线上差评样本回流"| EM
    EM -->|"5. format=edp-csv / edp-manifest\n输出带 SHA-256 的分区清单供 EDP S3 接入"| EDP
```

---

## 2. 端口规划（三套项目本地同时运行零冲突）

| 项目 | 地址 / 端口 | 说明 |
| :--- | :---: | :--- |
| **evalmesh-platform（前端 / 后端）** | `http://localhost:5173` / `:4100` | EvalMesh 本地控制台与服务 |
| **knowledge-base-agent（阿里云线上）** | `https://demo.zystop.cn` | 已直连阿里云生产环境（`GET /api/health`、`POST /api/chat`） |
| **enterprise-data-platform（网关）** | `http://localhost:5174` | 在 EDP 的 `.env` 中设置 `APP_PORT=5174` 避免与 EvalMesh `5173` 冲突 |

---

## 3. 对接 `knowledge-base-agent`（知识库 Agent）

EvalMesh 已预置接入项目 **`proj_kba_agent`**、拒答闸评测集 **`ds_kba_hallucination_v1`** 以及专用算子 **`refusal_citation_guard`**：

1. 启动你的 `knowledge-base-agent` 后端：
   ```powershell
   uvicorn src.api.app:app --port 8000
   ```
2. 在 EvalMesh 根目录 `.env` 配置鉴权凭据（任选一种，不落库）：
   ```env
   # 方式 A：由 kba-sse 适配器自动调用 POST /api/auth/login 获取 JWT
   KBA_EVAL_PASSWORD=你的admin密码

   # 方式 B：直接提供有效 JWT Token
   # KBA_BEARER_TOKEN=eyJhbGciOi...
   ```
3. 打开 EvalMesh 控制台 `http://localhost:5173`：
   - 进入 **接入项目管理** → 找到 `企业知识库 Agent (knowledge-base-agent)` → 点击 **连通性探测**（自动探测 `GET http://localhost:8000/api/health`）。
   - 进入 **评测执行中心** → 选择 `proj_kba_agent`（自动关联 `ds_kba_hallucination_v1` 与 `refusal_citation_guard`）→ 执行评测，即可对每一题解析 `event: final` 中的 `route`、`answer`、`citations` 并核验 **负向拒答 0% 幻觉 + 正向可溯源引用**。

---

## 4. 对接 `enterprise-data-platform`（通用企业数据中台）

EvalMesh 已预置接入项目 **`proj_edp_metrics`**、双域验收数据集 **`ds_edp_dual_domain_v1`** 与上游数据源 **`src_edp_metric_datasets`**：

1. 在 `enterprise-data-platform` 根目录 `.env` 设置 `APP_PORT=5174` 并启动 Docker Compose。
2. 登录 EDP（`demo-owner` / `LocalOwner!2026`）获取 Bearer JWT，写入 EvalMesh 的 `.env`：
   ```env
   EDP_BEARER_TOKEN=eyJhbGciOi...
   ```
3. **验证数据中台指标口径（EvalMesh → EDP）**：
   - 在 EvalMesh「接入项目管理」点击 `proj_edp_metrics` 的 **连通性探测**（自动探测 `GET http://localhost:5174/actuator/health`）。
   - 在「评测执行中心」选择 `proj_edp_metrics` + `ds_edp_dual_domain_v1` 执行评测，自动核对零售双门店 `paid_amount@1 = 250.00`、`refund_amount@1 = 30.00`、`coverageStatus = READY` 及技术运营工单指标。
4. **评测宽表反哺数据中台（EvalMesh → EDP S3 Manifest）**：
   - EvalMesh 开放接口直接提供与 EDP `techops` 同构的分区清单与 CSV 导出：
     - 清单 JSON（含 `schema_version`、`coverage`、`sha256`、`rows`）：`GET http://localhost:4100/api/v1/open/metrics/export?format=edp-manifest`
     - 分区 CSV 下载：`GET http://localhost:4100/api/v1/open/metrics/export?format=edp-csv`
   - 将 CSV 与清单上传至 EDP 的 SeaweedFS (`http://127.0.0.1:8333`) 后，即可在 EDP 中注册 `evalmesh` 新业务域，纳入统一数据目录、质量中心与发布管理！
