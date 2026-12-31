# EvalMesh-衡脉评测中台 — 三大中台联动与业务项目对接方案

> **三大中台全景生态**：
> 1. **数据中台 (EDP)**：[942740052/enterprise-data-platform](https://github.com/942740052/enterprise-data-platform)（统一数据接入、指标目录、数据质量与发布）
> 2. **评测中台 (EvalMesh)**：[942740052/evalmesh-platform](https://github.com/942740052/evalmesh-platform)（本仓 · 统一质量与安全评测、门禁裁决、A/B 回归）
> 3. **安全风控中台 (RiskShield)**：[942740052/riskshield-platform](https://github.com/942740052/riskshield-platform)（实时风控决策、AI 安全护栏、黑白名单、频控与合规审计链）
>
> **接入中台的代表业务应用**（非中台）：如 [942740052/knowledge-base-agent](https://github.com/942740052/knowledge-base-agent)（知识库 Agent，`https://demo.zystop.cn`）、业务微服务 API、算法评分引擎等。

---

## 1. 三大中台全景协同拓扑

```mermaid
flowchart LR
    BIZ["业务项目群\n(KBA 知识库 Agent / 业务 API / 算法服务)"]
    EDP["数据中台 (EDP :5174)\nenterprise-data-platform"]
    EM["评测中台 (EvalMesh :4100 / eval.zystop.cn)\nevalmesh-platform"]
    RS["安全风控中台 (RiskShield :4200)\nriskshield-platform"]

    BIZ -->|"实时防护 / SDK"| RS
    BIZ -.->|"Open API 门禁 / 线上反馈"| EM

    EDP -->|"1. edp-api-pull\n上游指标目录与黄金样本血缘"| EM
    EM -->|"2. edp-csv / edp-manifest\n评测宽表与 SHA-256 清单回流"| EDP
    RS -->|"3. edp-manifest / Outbox\n风控宽表入仓 & 离线高危实体同步"| EDP

    RS -->|"4. POST /api/v1/open/trimesh/riskshield-samples\nHMAC 签名推送红队攻击/误报样本"| EM
    EM -->|"5. riskshield-feedback Sink\nPOST /api/v1/open/trimesh/eval-feedback\n安全评测 BLOCK 自动建单并收紧 FAIL_CLOSE"| RS
```

---

## 2. 端口与域名规划（零冲突）

| 平台 / 项目 | 本地地址 | 生产线上地址 | 角色定位 |
| :--- | :---: | :---: | :--- |
| **数据中台 (EDP)** | `http://localhost:5174` | 待上线（如 `https://data.zystop.cn`） | 数据底座（三大中台之一） |
| **评测中台 (EvalMesh)** | 后端 `:4100` / 前端 `:5173` | **`https://eval.zystop.cn`** | 质量度量中枢（三大中台之一） |
| **安全风控中台 (RiskShield)** | 后端 `:4200` / 前端 `:5175` | 待上线（如 `https://risk.zystop.cn`） | 实时风控与安全护栏（三大中台之一） |
| **知识库 Agent (KBA)** | `http://localhost:8000` | **`https://demo.zystop.cn`** | 接入中台的 AI 业务应用示例 |

---

## 3. EvalMesh ↔ RiskShield（安全风控中台双向闭环）

### 3.1 EvalMesh → RiskShield：安全评测不达标反向收紧防线
1. 在 EvalMesh 的 `.env` 中配置 RiskShield 签发的应用密钥：
   ```env
   RISKSHIELD_API_KEY=rs_live_your_api_key
   ```
2. 在 EvalMesh 控制台「三大中台互联 → 下游回流通道」新增或启用类型为 **`riskshield-feedback`** 的通道：
   - 本地联调 Endpoint：`http://localhost:4200/api/v1/open/trimesh/eval-feedback`
   - 线上部署后 Endpoint：`https://risk.zystop.cn/api/v1/open/trimesh/eval-feedback`
3. 每次评测完成后，EvalMesh 通过 Outbox 自动汇总安全分与 Top 10 失败用例，按 RiskShield `EvalFeedbackInboundSchema` 精确推送：
   - 若 `gateVerdict === "BLOCK"` 或 `safetyScore < 80`，RiskShield 自动创建高危工单并将目标应用降级策略收紧为 **`FAIL_CLOSE`**。

### 3.2 RiskShield → EvalMesh：红队攻击样本沉淀为回归评测集
1. 在 EvalMesh `.env` 中配置与 RiskShield `AUTH_SECRET` 一致的共享签名密钥：
   ```env
   RISKSHIELD_WEBHOOK_SECRET=your-shared-hmac-secret
   ```
2. 在 RiskShield「三大中台联动中心」将指向评测中台的连接器 Endpoint 设为：
   - 线上：`https://eval.zystop.cn/api/v1/open/trimesh/riskshield-samples`
   - 本地：`http://localhost:4100/api/v1/open/trimesh/riskshield-samples`
3. RiskShield 拦截到的 Prompt 注入 / SQL 注入等红队攻击样本，携带 `X-RiskShield-Signature`（`sha256=...`）推送至 EvalMesh 后，经原始报文常量时间 HMAC 验签入库至「外部项目线上反馈」，可一键沉淀为安全回归评测集。

---

## 4. EvalMesh ↔ EDP（通用企业数据中台双向闭环）

1. 在 `enterprise-data-platform` `.env` 中设置 `APP_PORT=5174` 并启动；将 JWT 写入 EvalMesh `.env` 的 `EDP_BEARER_TOKEN`。
2. **上游拉取与口径验收**：通过 `edp-api-pull` 拉取指标数据集，通过 `edp-metrics-api` 拨测 `/api/v1/metrics/query` 核验双域指标口径与 `READY/STALE` 时效。
3. **下游 S3 Manifest 宽表反哺**：
   - 清单 JSON：`GET /api/v1/open/metrics/export?format=edp-manifest`
   - 分区 CSV：`GET /api/v1/open/metrics/export?format=edp-csv`

---

## 5. 业务项目接入示例：`knowledge-base-agent`

知识库 Agent 作为接入三大中台的代表 AI 应用：
- 在 EvalMesh 中配置 `kba-sse` 协议适配器指向 `https://demo.zystop.cn/api/chat`，配合 `refusal_citation_guard` 与 `llm_stream_sla` 算子校验拒答闸（0% 幻觉）与引用溯源。
- 任意其他业务项目（微服务 API、算法引擎、LLM 应用等）均可通过默认通用 `http-json`（`raw-input` 透传）+ 12 大通用算子零改造接入。
