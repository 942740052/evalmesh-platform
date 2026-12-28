import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const EVALMESH_URL = process.env.EVALMESH_URL ?? 'http://localhost:4100';

async function sleep(ms) {
  await new Promise((r) => setTimeout(r, ms));
}

async function waitForUrl(url, retries = 25) {
  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // retry
    }
    await sleep(200);
  }
  throw new Error(`等待服务就绪超时: ${url}`);
}

async function apiJson(url, opts = {}) {
  const res = await fetch(url, opts);
  const json = await res.json();
  return { status: res.status, json };
}

async function main() {
  console.log('==============================================================');
  console.log(' EvalMesh-衡脉评测中台 — 三进程真实跨服务 HTTP 联调闭环演示');
  console.log('==============================================================');

  // 0. Check EvalMesh server is up
  await waitForUrl(`${EVALMESH_URL}/api/v1/health`, 10);
  console.log(`[1/6] EvalMesh 中台服务就绪: ${EVALMESH_URL}`);

  // 1. Spawn external business project (:4201) & external data platform bridge (:4202)
  const bizProc = spawn(process.execPath, [path.join(rootDir, 'examples/sample-business-project/server.mjs')], {
    env: { ...process.env, PORT: '4201' },
    stdio: 'pipe',
  });
  const dpProc = spawn(process.execPath, [path.join(rootDir, 'examples/sample-dataplatform-bridge/bridge.mjs')], {
    env: { ...process.env, PORT: '4202' },
    stdio: 'pipe',
  });

  try {
    await waitForUrl('http://localhost:4201/health');
    await waitForUrl('http://localhost:4202/dwd/cases');
    console.log('[2/6] 外部业务服务 (:4201) 与 外部数据中台桥接服务 (:4202) 已启动');

    // 2. Login as admin to get real Bearer token
    const loginRes = await apiJson(`${EVALMESH_URL}/api/v1/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'EvalMesh@2026' }),
    });
    if (loginRes.status !== 200) throw new Error(`登录失败: ${loginRes.json.message}`);
    const authHeaders = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${loginRes.json.data.token}`,
    };

    const suffix = Date.now().toString().slice(-5);

    // 3. Register real http-pull DataSource + real http-webhook DataSink + real http-json Project + Dataset
    const srcRes = await apiJson(`${EVALMESH_URL}/api/v1/datamesh/sources`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: `src_live_dp_${suffix}`,
        name: `外部数据中台实时源表 (${suffix})`,
        platformName: 'External-DataPlatform-4202',
        connectorType: 'http-pull',
        endpointUrl: 'http://localhost:4202/dwd/cases',
        sourceTable: 'dwd_order_aftersales_faq_df',
        domain: '跨服务实测',
      }),
    });
    if (srcRes.status !== 201) throw new Error(`创建数据源失败: ${srcRes.json.message}`);

    const sinkRes = await apiJson(`${EVALMESH_URL}/api/v1/datamesh/sinks`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: `sink_live_dp_${suffix}`,
        name: `外部数据中台 DWS Webhook (${suffix})`,
        platformName: 'External-DataPlatform-4202',
        sinkType: 'http-webhook',
        endpointUrl: 'http://localhost:4202/dws/ingest',
        targetTable: 'dws_external_eval_metrics',
        enabled: true,
      }),
    });
    if (sinkRes.status !== 201) throw new Error(`创建回流通道失败: ${sinkRes.json.message}`);

    const projRes = await apiJson(`${EVALMESH_URL}/api/v1/projects`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: `proj_live_biz_${suffix}`,
        name: `真实外部业务客服服务 (${suffix})`,
        description: '通过 http-json 协议跨进程接入的真实外部 HTTP 服务',
        type: 'rag',
        owner: '联调测试组',
        environment: 'local-mesh',
        adapterType: 'http-json',
        endpointUrl: 'http://localhost:4201/api/chat',
        adapterConfig: { method: 'POST', timeoutMs: 5000, responseTextPath: 'answer' },
        baselineVersion: 'v1.0.0',
      }),
    });
    if (projRes.status !== 201) throw new Error(`注册业务项目失败: ${projRes.json.message}`);

    const dsRes = await apiJson(`${EVALMESH_URL}/api/v1/datasets`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        code: `ds_live_mesh_${suffix}`,
        name: `跨服务联调评测集 (${suffix})`,
        version: 'v1.0.0',
        domain: '跨服务实测',
        sourceId: srcRes.json.data.id,
      }),
    });
    if (dsRes.status !== 201) throw new Error(`创建数据集失败: ${dsRes.json.message}`);

    // 4. Pull DWD samples over real HTTP from :4202
    const syncRes = await apiJson(`${EVALMESH_URL}/api/v1/datasets/${dsRes.json.data.id}/sync`, {
      method: 'POST',
      headers: authHeaders,
    });
    if (syncRes.status !== 200 || syncRes.json.data.syncedCount < 1) {
      throw new Error(`上游跨服务同步失败: ${JSON.stringify(syncRes.json)}`);
    }
    console.log(
      `[3/6] 上游跨服务拉取成功: 从 :4202/dwd/cases 同步 ${syncRes.json.data.syncedCount} 条样本 (快照 ${syncRes.json.data.snapshotId})`,
    );

    // 5. Ping external business service (:4201)
    const pingRes = await apiJson(`${EVALMESH_URL}/api/v1/projects/${projRes.json.data.id}/ping`, {
      method: 'POST',
      headers: authHeaders,
    });
    if (!pingRes.json.data.reachable) throw new Error('外部业务服务探测不可达');
    console.log(`[4/6] 外部业务服务连通探测通过: ${pingRes.json.data.statusText} (${pingRes.json.data.latencyMs}ms)`);

    // 6. Execute real HTTP evaluation against :4201 and sink to :4202/dws/ingest
    const runRes = await apiJson(`${EVALMESH_URL}/api/v1/runs`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        projectId: projRes.json.data.id,
        targetVersion: 'v1.0.0-mesh',
        datasetId: dsRes.json.data.id,
        metricCodes: ['semantic_similarity', 'keyword_coverage', 'llm_judge_rubric', 'latency_sla'],
        triggerSource: 'open-api',
        dispatchToSinks: true,
        waitForCompletion: true,
      }),
    });
    if (runRes.status !== 201 || runRes.json.data.status !== 'COMPLETED') {
      throw new Error(`跨服务评测失败: ${JSON.stringify(runRes.json)}`);
    }
    const run = runRes.json.data;
    console.log(
      `[5/6] 真实跨服务评测完成: ${run.runNo} | 得分 ${run.overallScore} | 延迟 ${run.avgLatencyMs}ms | 门禁 ${run.gateVerdict}`,
    );

    // 7. Verify :4202/dws/records actually received the wide-table webhook event!
    const dwsRes = await apiJson('http://localhost:4202/dws/records');
    const matched = (dwsRes.json.records ?? []).find((r) => r.event?.evaluation?.runNo === run.runNo);
    if (!matched) {
      throw new Error('外部数据中台未收到预期的 DWS 宽表回流事件！');
    }
    console.log(
      `[6/6] 下游跨服务回流验证通过: :4202/dws/records 已成功落库事件 ${matched.event.eventId} (血缘快照 ${matched.event.lineage.lineageSnapshotId})`,
    );

    // Disable temporary webhook sink so future local runs don't hit closed port 4202
    await apiJson(`${EVALMESH_URL}/api/v1/datamesh/sinks/${sinkRes.json.data.id}/toggle`, {
      method: 'PATCH',
      headers: authHeaders,
    });

    console.log('==============================================================');
    console.log(' ✅ 三进程跨服务闭环验证全部通过！（DWD拉取 → HTTP拨测 → DWS回流）');
    console.log('==============================================================');
  } finally {
    bizProc.kill();
    dpProc.kill();
  }
}

main().catch((err) => {
  console.error('❌ 联调验证失败:', err);
  process.exitCode = 1;
});
