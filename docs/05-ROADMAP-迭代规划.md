# EvalMesh-衡脉评测中台 — 演进路线图 (Roadmap)

## Phase 1: MVP 核心闭环（v1.0.0 — 已完成）
- [x] **需求与架构基线**：PRD、数据中台联动架构、API 规范与工程规范完整落地。
- [x] **Monorepo 标准化脚手架**：`@evalmesh/shared` + `@evalmesh/sdk` + `@evalmesh/server` + `@evalmesh/web`。
- [x] **多项目接入与适配**：支持 `builtin-simulator`、`http-json`、`openai-compatible`、`webhook-async`，提供 API Key 管理与连通性探测。
- [x] **数据集与数据中台拉取**：版本化评测集管理 + 上游数据中台血缘同步（含仿真数据源）。
- [x] **可编排评测引擎**：标准化指标算子 + 加权综合评分 + 三级质量门禁 (`PASS`/`WARN`/`BLOCK`) + 异步执行。
- [x] **多版本回归对比**：基线版 vs 候选版多维雷达/柱状对比、延迟对比及逐条用例退化分析。
- [x] **数据中台回流闭环**：Outbox 可靠投递审计、一键重试、内置数据中台模拟接收端及宽表指标导出接口。
- [x] **线上反馈回流**：接收外部项目上报的线上 Bad Case 并一键沉淀为回归评测用例。

## Phase 2: 智能化、生态直连与企业治理（v2.0 ~ v2.1 — 已完成）
- [x] **LLM-as-a-Judge 裁判大模型算子**：支持接入 OpenAI/DeepSeek/通义千问兼容裁判模型按 Rubric 多维打分（无密钥时内置多维 Rubric 仿真裁判）。
- [x] **三仓真实生态直连**：内置 `kba-sse` 与 `edp-metrics-api` 适配器，新增 `refusal_citation_guard` 与 `llm_stream_sla` 算子，支持阿里云线上 `https://demo.zystop.cn` SSE 实测与 EDP S3 CSV / SHA-256 Manifest 导出。
- [x] **定时巡检与告警通知**：支持周期性自动拨测计划与立即触发巡检，门禁为 `WARN`/`BLOCK` 时自动触发飞书/钉钉/企微 Webhook 告警与日志审计。
- [x] **批量导入与报告导出**：支持 JSONL/CSV 评测集批量导入，以及一键导出标准化 Markdown 评测报告。
- [x] **RBAC 权限隔离与生产加密**：`scrypt` 密码加盐 + HMAC 签名令牌登录墙、`AES-256-GCM` 凭证加密落盘、四角色权限拦截（403）、修改密码、纯净生产模式（`EVALMESH_SEED_DEMO=false`）与全链路审计日志。
- [x] **生产迁移与单容器部署**：PostgreSQL 生产建表 DDL、阿里云 2C2G 单容器 `deploy/aliyun/` 方案、`examples/` 跨服务样例及 `npm run demo:mesh`。

## Phase 3: 生产完备性与 UI/UX 精修（v3.0.0 — 已完成）
- [x] **全生命周期 CRUD 与引用保护**：项目/数据集/用例/自定义指标/质量门禁/任务/定时巡检/告警通道/数据源/回流通道全量增删改查，内置 `409 Conflict` 引用与默认资源保护、管理员防自停用/自降权保护。
- [x] **生产安全护栏与运维能力**：登录与 Open API 滑动窗口限流（`429`）、`SIGINT`/`SIGTERM` 优雅停机、告警通道在线「测试推送」、成员角色/状态在线管理、一键导出脱敏 JSON 配置备份。
- [x] **企业级 UI/UX 全面升级**：粘性毛玻璃顶栏、响应式移动端抽屉侧边栏、`Ctrl+K` Command Palette、非阻塞异步评测并发提交 + 实时进度条 + 取消/一键重跑、数据集检索/难度筛选/编辑/JSONL 导出、统一 `ConfirmDialog` / `EmptyState` / `LoadingSkeleton`、Vite 智能分包零警告。

## Phase 4: 全类型通用评测中枢、全链路安全与生产交付闭环（v3.1 ~ v3.4 — 当前版本，已完成）
- [x] **无限项目类型体系**：扩展 8 大通用场景预设并开放自由自定义类型输入，动态筛选栏自动适配。
- [x] **零改造通用 REST 适配器**：`http-json` 设为默认协议，新增 `GET`/`POST`/`PUT`、`raw-input` 原始 JSON 透传、`template` 模板插值、非 JSON 响应兜底、自定义 `healthCheckUrl` 与新建即加密 Bearer Token。
- [x] **通用非 AI 算子矩阵（内置 12 算子）**：新增 `numeric_tolerance`（数值误差容限）、`regex_match`（正则格式契约）、`field_assertions`（嵌套路径多字段断言），支持多算子无冲突混用。
- [x] **幂等血缘同步与清晰条数体验（v3.2）**：上游同步升级为内容 Diff + SHA-256 确定性快照哈希，重复同步无变更不刷版本号；数据集新增样本难度分布、历史评测次数与「以此数据集发起评测」直达；评测列表 1280px 零截断且点击整行直达逐条用例报告。
- [x] **「青瓷雅灰」融洽视觉体系（v3.2）**：全面去除刺眼紫蓝与过多黑块，统一浅灰瓷画布、温润青黛（`#0F766E`）主色、浅色分屏登录页与浅色毛玻璃 Toast。
- [x] **全链路安全加固与严格 RBAC（v3.3）**：全量后端写接口与审计/备份/导出严格对齐 4 角色矩阵，前端 UI 同步按角色置灰提示并展示受限横幅；落地云元数据 SSRF 拦截（含阿里云 `100.100.100.200`）、ReDoS 保护、CSV 公式注入中和、动态 JWT 密钥读取、CORS 白名单、非管理员 API Key 与备份 Webhook 脱敏、修复删除后 `run_no` 唯一键冲突与 `PAUSED` 项目拦截。
- [x] **生产交付闭环、可观测性与灾备恢复（v3.4）**：新增事务性幂等恢复接口 `POST /api/v1/auth/restore` 与前端「导入配置备份」、`/api/v1/ready` 实时数据库探针、`/api/v1/metrics/prometheus`（支持 `EVALMESH_METRICS_TOKEN`）、`/api/v1/openapi.json` OpenAPI 3.0.3 实时规范、结构化 HTTP 访问日志、全局 React `ErrorBoundary` 与 URL Hash 持久化导航；生产 Dockerfile 切换 `npm prune --omit=dev` + 非 root `USER node`，阿里云一键部署脚本首次自动生成高强度随机密钥与管理员密码。
- [x] **三大中台 100% 双向闭环（v3.5）**：打通 `EvalMesh × RiskShield × EDP` 三大中台——新增 `riskshield-feedback` 原生回流通道（安全评测不达标自动触发 RiskShield 建单与 `FAIL_CLOSE` 收紧）与 `POST /api/v1/open/trimesh/riskshield-samples` 红队样本接收端点（支持原始报文 HMAC-SHA256 验签与一键沉淀回归用例），并完成阿里云独立 HTTPS 子域名 `https://eval.zystop.cn` 上线。
- [x] **全量自动化验证**：34/34 单元 + 安全专项 + 集成（含 RiskShield 双向联调、备份恢复往返与单容器 SPA 托管）+ SDK 测试通过，全栈类型检查零错误。

## Phase 5: 分布式集群与评测生态（v4.0 规划）
- [ ] **分布式评测 Worker 集群**：引入 Redis/BullMQ 任务队列，支持万级样本分片并行评测。
- [ ] **评测集智能合成**：基于数据中台业务知识图谱自动生成对抗测试集与边界用例。
- [ ] **数据资产质量分反哺**：将项目评测健康度写入数据中台资产目录，实现模型与数据双向评分。
