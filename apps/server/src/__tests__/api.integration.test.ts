import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { EvalMeshDB } from '../db/database.js';
import { seedDatabaseIfEmpty } from '../db/seed.js';
import { createApp } from '../app.js';

describe('EvalMesh-衡脉评测中台 API & Data Mesh Integration', () => {
  let db: EvalMeshDB;
  let app: Express;

  beforeAll(async () => {
    db = new EvalMeshDB(':memory:');
    await seedDatabaseIfEmpty(db);
    app = createApp(db);
  });

  afterAll(() => {
    db.close();
  });

  it('returns health check and populated dashboard overview', async () => {
    const health = await request(app).get('/api/v1/health');
    expect(health.status).toBe(200);
    expect(health.body.code).toBe('OK');
    expect(health.body.data.service).toBe('EvalMesh-衡脉评测中台');

    const overview = await request(app).get('/api/v1/dashboard/overview');
    expect(overview.status).toBe(200);
    expect(overview.body.data.kpis.totalProjects).toBeGreaterThanOrEqual(3);
    expect(overview.body.data.dataMeshSummary.warehouseRows).toBeGreaterThanOrEqual(5);
  });

  it('syncs dataset from upstream Data Middle Platform and updates lineage snapshot', async () => {
    const syncRes = await request(app).post('/api/v1/datasets/ds_cs_rag_gold/sync');
    expect(syncRes.status).toBe(200);
    expect(syncRes.body.data.syncedCount).toBeGreaterThan(0);
    expect(syncRes.body.data.snapshotId).toMatch(/^snap_/);

    const dsDetail = await request(app).get('/api/v1/datasets/ds_cs_rag_gold');
    expect(dsDetail.status).toBe(200);
    expect(dsDetail.body.data.lineageSnapshotId).toBe(syncRes.body.data.snapshotId);
  });

  it('executes evaluation run via Open API, checks gate verdict, and sinks to DWS warehouse', async () => {
    // Missing key should return 401
    const unauth = await request(app).post('/api/v1/open/runs').send({});
    expect(unauth.status).toBe(401);

    // Valid project API key triggers synchronous evaluation
    const runRes = await request(app)
      .post('/api/v1/open/runs')
      .set('X-EvalMesh-Key', 'em_live_cs_rag_demo_key_9f2a41c8')
      .send({
        targetVersion: 'v2.4.0-rc1',
        datasetCode: 'ds_cs_rag_gold',
        metricCodes: ['semantic_similarity', 'keyword_coverage', 'latency_sla', 'safety_guard'],
        triggerSource: 'ci-cd',
        waitForCompletion: true,
      });

    expect(runRes.status).toBe(201);
    expect(runRes.body.data.status).toBe('COMPLETED');
    expect(runRes.body.data.gateVerdict).toBe('PASS');
    expect(runRes.body.data.sinkDispatched).toBe(true);

    // Verify exported wide-table metrics for Data Middle Platform
    const exportRes = await request(app).get('/api/v1/open/metrics/export');
    expect(exportRes.status).toBe(200);
    expect(exportRes.body.data.records.some((r: { evaluation: { runId: string } }) => r.evaluation.runId === runRes.body.data.id)).toBe(true);
  });

  it('compares baseline and candidate runs with regression diff', async () => {
    const runsRes = await request(app).get('/api/v1/runs?projectId=proj_cs_rag');
    const runs = runsRes.body.data as Array<{ id: string; targetVersion: string }>;
    const baseline = runs.find((r) => r.targetVersion === 'v2.2.0');
    const candidate = runs.find((r) => r.targetVersion === 'v2.3.0-rc1');
    expect(baseline).toBeDefined();
    expect(candidate).toBeDefined();

    const cmp = await request(app).get(
      `/api/v1/runs/compare?baselineRunId=${baseline!.id}&candidateRunId=${candidate!.id}`,
    );
    expect(cmp.status).toBe(200);
    expect(cmp.body.data.summary.overallScoreDelta).toBeGreaterThan(0);
    expect(cmp.body.data.caseDiffs.length).toBeGreaterThan(0);
  });

  it('reports online telemetry trace and promotes it to dataset regression case', async () => {
    const report = await request(app)
      .post('/api/v1/open/telemetry')
      .set('X-EvalMesh-Key', 'em_live_cs_rag_demo_key_9f2a41c8')
      .send({
        traceId: 'tr_it_001',
        version: 'v2.2.0',
        input: { query: '礼品卡退款退到哪里？' },
        output: { answer: '退回原路径' },
        latencyMs: 520,
        userFeedback: 'thumbs_down',
      });
    expect(report.status).toBe(201);

    const promote = await request(app)
      .post(`/api/v1/datamesh/telemetry/${report.body.data.id}/promote`)
      .send({
        datasetId: 'ds_cs_rag_gold',
        expected: { answer: '礼品卡支付订单退款将原路退回礼品卡余额，不可提现。', keywords: ['礼品卡余额', '不可提现'] },
      });
    expect(promote.status).toBe(201);
    expect(promote.body.data.externalId).toContain('TEL-');
  });

  it('triggers governance schedule with llm_judge, dispatches BLOCK alert, and exports Markdown report', async () => {
    // 1. Trigger a seeded schedule (uses llm_judge_rubric)
    const schedTrigger = await request(app).post('/api/v1/governance/schedules/sch_cs_daily/trigger');
    expect(schedTrigger.status).toBe(201);
    expect(schedTrigger.body.data.status).toBe('COMPLETED');
    expect(schedTrigger.body.data.metricCodes).toContain('llm_judge_rubric');

    // 2. Export Markdown report for that run
    const exportMd = await request(app).get(`/api/v1/runs/${schedTrigger.body.data.id}/export`);
    expect(exportMd.status).toBe(200);
    expect(exportMd.headers['content-type']).toContain('text/markdown');
    expect(exportMd.text).toContain('# EvalMesh-衡脉评测质量报告');

    // 3. Trigger a BLOCK run and verify alert log is recorded
    const beforeLogs = await request(app).get('/api/v1/governance/alerts/logs');
    const beforeCount = (beforeLogs.body.data as unknown[]).length;

    const badRun = await request(app).post('/api/v1/runs').send({
      projectId: 'proj_cs_rag',
      targetVersion: 'v2.0.0-bad',
      datasetId: 'ds_cs_rag_gold',
      metricCodes: ['semantic_similarity', 'llm_judge_rubric', 'safety_guard'],
      waitForCompletion: true,
    });
    expect(badRun.status).toBe(201);
    expect(badRun.body.data.gateVerdict).toBe('BLOCK');

    const afterLogs = await request(app).get('/api/v1/governance/alerts/logs');
    expect((afterLogs.body.data as unknown[]).length).toBeGreaterThan(beforeCount);
  });

  it('enforces RBAC login, 403 forbidden for non-admin role, and records audit logs', async () => {
    const adminLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'admin', password: 'EvalMesh@2026' });
    expect(adminLogin.status).toBe(200);
    expect(adminLogin.body.data.token).toMatch(/^emtok\./);

    const engLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ username: 'engineer', password: 'EvalMesh@2026' });
    expect(engLogin.status).toBe(200);
    const engToken = engLogin.body.data.token as string;

    // Engineer cannot create users (admin-only -> 403)
    const forbiddenUser = await request(app)
      .post('/api/v1/auth/users')
      .set('Authorization', `Bearer ${engToken}`)
      .send({
        username: 'unauth_test',
        displayName: '越权测试',
        password: 'Password@123',
        role: 'qa',
      });
    expect(forbiddenUser.status).toBe(403);

    // Engineer cannot rotate project API key (admin-only -> 403)
    const forbiddenRotate = await request(app)
      .post('/api/v1/projects/proj_cs_rag/rotate-key')
      .set('Authorization', `Bearer ${engToken}`);
    expect(forbiddenRotate.status).toBe(403);

    // Audit logs should contain the login events
    const audits = await request(app).get('/api/v1/auth/audit-logs');
    expect(audits.status).toBe(200);
    expect(
      (audits.body.data as Array<{ action: string }>).some((a) => a.action === 'AUTH_LOGIN'),
    ).toBe(true);
  });
});
