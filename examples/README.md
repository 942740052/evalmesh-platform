# EvalMesh-衡脉评测中台 — 真实跨项目与数据中台联调样例

本目录提供两个零外部依赖的可运行参考工程，演示如何把**你自己的其他业务项目**与**数据中台项目**真实接入 EvalMesh。

## 1. 接入外部业务项目 (`sample-business-project`)

```bash
# 启动模拟外部业务 HTTP 服务（端口 4201）
node examples/sample-business-project/server.mjs
```

1. 打开 EvalMesh 控制台 → **接入项目管理** → **注册新接入项目**：
   - 目标适配器协议选择 `标准 HTTP JSON 接口 (http-json)`
   - Endpoint URL 填写 `http://localhost:4201/api/chat`
2. 点击 **连通性探测**，确认连通后即可发起真实 HTTP 拨测评测。
3. 体验 CI/CD 质量门禁脚本（自动阻断不达标版本）：

```bash
# 通过版本（返回码 0）
node examples/sample-business-project/ci-gate-check.mjs v2.4.0-rc1

# 退化版本（触发 BLOCK 阻断，返回码 1）
node examples/sample-business-project/ci-gate-check.mjs v2.0.0-bad
```

## 2. 双向联通真实数据中台 (`sample-dataplatform-bridge`)

```bash
# 启动模拟外部数据中台桥接服务（端口 4202）
node examples/sample-dataplatform-bridge/bridge.mjs
```

- **上游拉取**：调用 `POST /api/v1/datamesh/sources` 新增 `connectorType: "http-pull"` 数据源，指向 `http://localhost:4202/dwd/cases`，绑定数据集后点击「从数据中台同步」即可跨服务实时拉取 DWD 样本。
- **下游回流**：调用 `POST /api/v1/datamesh/sinks` 新增 `sinkType: "http-webhook"` 回流通道，指向 `http://localhost:4202/dws/ingest`，每次评测完成后即可在 `http://localhost:4202/dws/records` 查看到实时入仓的宽表事件。
