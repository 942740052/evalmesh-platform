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

## Phase 4: 全类型通用评测中枢（v3.1.0 — 当前版本，已完成）
- [x] **无限项目类型体系**：扩展 8 大通用场景预设并开放自由自定义类型输入，动态筛选栏自动适配。
- [x] **零改造通用 REST 适配器**：`http-json` 设为默认协议，新增 `GET`/`POST`/`PUT`、`raw-input` 原始 JSON 透传、`template` 模板插值、非 JSON 响应兜底、自定义 `healthCheckUrl` 与新建即加密 Bearer Token。
- [x] **通用非 AI 算子矩阵（内置 12 算子）**：新增 `numeric_tolerance`（数值误差容限）、`regex_match`（正则格式契约）、`field_assertions`（嵌套路径多字段断言），支持多算子无冲突混用。
- [x] **简约高级表单与双模式用例编辑器**：2×3 可视化协议卡片、折叠高级配置、通用 JSON 用例编辑器 + 3 大一键断言模板、「发起评测弹窗 → + 注册新项目」无缝闭环。
- [x] **全量自动化验证**：27/27 单元 + 集成 + SDK 测试通过，全栈类型检查零错误，真实浏览器 E2E 验收零报错。

## Phase 5: 分布式集群与评测生态（v4.0 规划）
- [ ] **分布式评测 Worker 集群**：引入 Redis/BullMQ 任务队列，支持万级样本分片并行评测。
- [ ] **评测集智能合成**：基于数据中台业务知识图谱自动生成对抗测试集与边界用例。
- [ ] **数据资产质量分反哺**：将项目评测健康度写入数据中台资产目录，实现模型与数据双向评分。
