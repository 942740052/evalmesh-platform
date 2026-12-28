# EvalMesh-衡脉评测中台 — 工程规范与开发指南

> **文档版本**：v1.0.0  

---

## 1. 命名规范

| 对象 | 规范 | 示例 |
| :--- | :--- | :--- |
| **项目品牌名** | 英文-中文组合 | `EvalMesh-衡脉评测中台` |
| **包名 (Workspace)** | `@evalmesh/<kebab-case>` | `@evalmesh/shared`, `@evalmesh/sdk`, `@evalmesh/server`, `@evalmesh/web` |
| **数据库表名 / 字段名** | `snake_case`（复数表名） | `eval_runs`, `dataset_cases`, `lineage_snapshot_id` |
| **API JSON 字段** | `camelCase` | `overallScore`, `gateVerdict`, `p95LatencyMs` |
| **业务编码 (`code`)** | 前缀 + `snake_case` | `proj_cs_rag`, `ds_cs_rag_gold`, `semantic_similarity` |
| **React 组件文件** | `PascalCase.tsx` | `StatusBadge.tsx`, `RunDetailDrawer.tsx` |
| **服务端模块/工具文件** | `kebab-case.ts` | `evaluation-runner.ts`, `data-mesh-dispatcher.ts` |
| **常量 / 枚举值** | `UPPER_SNAKE_CASE`（状态）或 `kebab-case`（类型） | `COMPLETED`, `PASS`, `BLOCK`, `http-json` |

---

## 2. 代码质量与架构纪律

1. **强类型契约**：全仓库启用 TypeScript `strict: true`，禁止随意使用 `any`；跨端数据结构必须定义在 `packages/shared` 中统一导出。
2. **输入必校验**：所有 HTTP `POST` / `PATCH` 请求体和关键查询参数必须经过 `Zod` Schema 校验，不合法输入统一返回 `400 VALIDATION_ERROR`。
3. **单向依赖原则**：
   - `apps/web` 与 `apps/server` 可依赖 `packages/shared`；
   - `packages/sdk` 仅依赖 `packages/shared`（或零运行时外部依赖），确保可轻松发布给其他项目使用；
   - `packages/shared` 不依赖任何应用层代码。
4. **可测试性**：所有评测算子、门禁判定逻辑、版本回归对比算法必须保持纯函数或可注入依赖设计，配套自动化单元测试。

---

## 3. Git 提交规范 (Conventional Commits)

```text
<type>(<scope>): <subject>

示例：
feat(engine): 新增语义相似度与延迟SLA复合评测算子
feat(datamesh): 实现评测结果 Outbox 异步回流数据中台与重试机制
fix(web): 修复版本对比页空态下的图表渲染异常
docs(arch): 补充数据中台血缘字段与宽表映射说明
test(server): 增加开放接口鉴权与全流程评测集成测试
```

常用 `type`：`feat`、`fix`、`docs`、`style`、`refactor`、`perf`、`test`、`chore`、`build`。

---

## 4. 本地开发与启动指南

### 4.1 环境要求
- Node.js >= 22.13（推荐 Node 24/25，内置 `node:sqlite`）
- npm >= 10

### 4.2 一键安装与启动
```bash
# 1. 安装所有 Workspace 依赖
npm install

# 2. 构建共享包与 SDK
npm run build:packages

# 3. 同时启动后端 API (默认 4100) 与前端控制台 (默认 5173)
npm run dev
```

### 4.3 质量检查与测试命令
```bash
# 全仓 TypeScript 类型检查
npm run typecheck

# 运行全套单元测试与 API 集成测试
npm test

# 全仓生产构建
npm run build
```

### 4.4 容器化部署
```bash
docker compose -f deploy/docker-compose.yml up -d --build
```
