import type { AlertChannel, AlertLog, EvalRun, EvalRunDetail, EvalSchedule } from '@evalmesh/shared';
import type { EvalMeshDB } from '../db/database.js';
import { genId, nowIso, safeJsonParse } from '../utils/id.js';
import { assertSafeOutboundUrl } from '../utils/url-guard.js';

export function mapScheduleRow(row: Record<string, unknown>): EvalSchedule {
  return {
    id: String(row.id),
    name: String(row.name),
    projectId: String(row.project_id),
    projectName: row.project_name ? String(row.project_name) : undefined,
    targetVersion: String(row.target_version),
    datasetId: String(row.dataset_id),
    datasetName: row.dataset_name ? String(row.dataset_name) : undefined,
    gateId: String(row.gate_id),
    metricCodes: safeJsonParse<string[]>(String(row.metric_codes_json ?? '[]'), []),
    cronExpr: String(row.cron_expr),
    intervalMinutes: Number(row.interval_minutes ?? 360),
    enabled: Boolean(row.enabled),
    lastRunId: row.last_run_id ? String(row.last_run_id) : null,
    lastVerdict: row.last_verdict ? (row.last_verdict as EvalSchedule['lastVerdict']) : null,
    lastTriggeredAt: row.last_triggered_at ? String(row.last_triggered_at) : null,
    createdAt: String(row.created_at),
  };
}

export function mapAlertChannelRow(row: Record<string, unknown>): AlertChannel {
  return {
    id: String(row.id),
    name: String(row.name),
    channelType: row.channel_type as AlertChannel['channelType'],
    webhookUrl: String(row.webhook_url),
    triggerOn: safeJsonParse<Array<'WARN' | 'BLOCK'>>(String(row.trigger_on_json ?? '["BLOCK","WARN"]'), [
      'BLOCK',
      'WARN',
    ]),
    enabled: Boolean(row.enabled),
    createdAt: String(row.created_at),
  };
}

export function mapAlertLogRow(row: Record<string, unknown>): AlertLog {
  return {
    id: String(row.id),
    channelId: String(row.channel_id),
    channelName: row.channel_name ? String(row.channel_name) : undefined,
    channelType: row.channel_type ? (row.channel_type as AlertLog['channelType']) : undefined,
    runId: String(row.run_id),
    runNo: row.run_no ? String(row.run_no) : undefined,
    projectName: row.project_name ? String(row.project_name) : undefined,
    verdict: row.verdict as AlertLog['verdict'],
    status: row.status as AlertLog['status'],
    title: String(row.title),
    content: String(row.content),
    responseText: row.response_text ? String(row.response_text) : null,
    createdAt: String(row.created_at),
  };
}

export async function dispatchGateAlerts(db: EvalMeshDB, run: EvalRun): Promise<number> {
  if (run.gateVerdict !== 'WARN' && run.gateVerdict !== 'BLOCK') {
    return 0;
  }

  const rows = db.sqlite
    .prepare(`SELECT * FROM alert_channels WHERE enabled = 1`)
    .all() as Array<Record<string, unknown>>;

  const channels = rows.map(mapAlertChannelRow).filter((c) => c.triggerOn.includes(run.gateVerdict as 'WARN' | 'BLOCK'));
  if (channels.length === 0) return 0;

  const failedChecks = run.gateChecks
    .filter((c) => !c.passed)
    .map((c) => `${c.rule}（实测 ${c.actual}）`)
    .join('；');

  const title = `[EvalMesh 质量门禁${run.gateVerdict === 'BLOCK' ? '阻断' : '预警'}] ${run.projectName ?? run.projectId} ${run.targetVersion}`;
  const content = [
    `任务编号：${run.runNo}`,
    `项目 / 版本：${run.projectName ?? run.projectId} (${run.targetVersion})`,
    `综合得分：${run.overallScore.toFixed(1)} | 通过率：${run.passRate.toFixed(1)}% | P95延迟：${run.p95LatencyMs}ms`,
    `门禁裁决：${run.gateVerdict}`,
    failedChecks ? `未通过项：${failedChecks}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const insertStmt = db.sqlite.prepare(`
    INSERT INTO alert_logs (id, channel_id, run_id, verdict, status, title, content, response_text, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let sentCount = 0;
  for (const ch of channels) {
    const now = nowIso();
    if (ch.channelType === 'mock-im') {
      insertStmt.run(
        genId('alrt'),
        ch.id,
        run.id,
        run.gateVerdict,
        'SENT',
        title,
        content,
        `已推送至内置仿真告警群 (${ch.name})`,
        now,
      );
      sentCount++;
      continue;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      assertSafeOutboundUrl(ch.webhookUrl);
      const payload =
        ch.channelType === 'feishu'
          ? { msg_type: 'text', content: { text: `${title}\n${content}` } }
          : ch.channelType === 'dingtalk' || ch.channelType === 'wecom'
            ? { msgtype: 'text', text: { content: `${title}\n${content}` } }
            : { title, content, runId: run.id, runNo: run.runNo, verdict: run.gateVerdict };

      const res = await fetch(ch.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      const respText = (await res.text()).slice(0, 300);
      insertStmt.run(
        genId('alrt'),
        ch.id,
        run.id,
        run.gateVerdict,
        res.ok ? 'SENT' : 'FAILED',
        title,
        content,
        `HTTP ${res.status}: ${respText}`,
        now,
      );
      if (res.ok) sentCount++;
    } catch (err) {
      insertStmt.run(
        genId('alrt'),
        ch.id,
        run.id,
        run.gateVerdict,
        'FAILED',
        title,
        content,
        err instanceof Error ? err.message : 'Webhook 推送失败',
        now,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  return sentCount;
}

export async function testAlertChannel(ch: AlertChannel): Promise<{
  channelId: string;
  channelName: string;
  channelType: AlertChannel['channelType'];
  status: 'SENT' | 'FAILED';
  responseText: string;
  testedAt: string;
}> {
  const testedAt = nowIso();
  if (ch.channelType === 'mock-im') {
    return {
      channelId: ch.id,
      channelName: ch.name,
      channelType: ch.channelType,
      status: 'SENT',
      responseText: '内置仿真告警通道连通正常（已模拟发送测试卡片）',
      testedAt,
    };
  }

  const title = `[EvalMesh 连通性测试] ${ch.name}`;
  const content = `这是一条来自衡脉评测中台 v3.0 的告警通道测试消息。\n发送时间：${testedAt}`;
  const payload =
    ch.channelType === 'feishu'
      ? { msg_type: 'text', content: { text: `${title}\n${content}` } }
      : ch.channelType === 'dingtalk' || ch.channelType === 'wecom'
        ? { msgtype: 'text', text: { content: `${title}\n${content}` } }
        : { type: 'test', title, content, testedAt };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    assertSafeOutboundUrl(ch.webhookUrl);
    const res = await fetch(ch.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const respText = (await res.text()).slice(0, 300);
    return {
      channelId: ch.id,
      channelName: ch.name,
      channelType: ch.channelType,
      status: res.ok ? 'SENT' : 'FAILED',
      responseText: `HTTP ${res.status}: ${respText || 'OK'}`,
      testedAt,
    };
  } catch (err) {
    return {
      channelId: ch.id,
      channelName: ch.name,
      channelType: ch.channelType,
      status: 'FAILED',
      responseText: err instanceof Error ? err.message : 'Webhook 测试推送失败',
      testedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function renderRunMarkdownReport(detail: EvalRunDetail): string {
  const lines: string[] = [
    `# EvalMesh-衡脉评测质量报告 · ${detail.runNo}`,
    '',
    `> 生成时间：${nowIso()}  `,
    `> 门禁裁决：**${detail.gateVerdict}**`,
    '',
    '## 1. 基本信息与数据血缘',
    '',
    '| 字段 | 内容 |',
    '| :--- | :--- |',
    `| 接入项目 | ${detail.projectName ?? detail.projectId} (\`${detail.projectCode ?? ''}\`) |`,
    `| 待测版本 | \`${detail.targetVersion}\` |`,
    `| 评测数据集 | ${detail.datasetName ?? detail.datasetId} (\`${detail.datasetVersion ?? ''}\`) |`,
    `| 数据中台血缘快照 | \`${detail.lineageSnapshotId ?? 'local'}\` |`,
    `| 触发来源 | \`${detail.triggerSource}\` |`,
    `| 数据中台宽表回流 | ${detail.sinkDispatched ? '已入仓 (`dws_evalmesh_run_metrics_di`)' : '未启用'} |`,
    '',
    '## 2. 核心质量指标汇总',
    '',
    `- **加权综合得分**：**${detail.overallScore.toFixed(1)}** / 100`,
    `- **用例通过率**：**${detail.passRate.toFixed(1)}%**（${detail.passedCases} / ${detail.totalCases}）`,
    `- **响应延迟**：Avg \`${detail.avgLatencyMs}ms\` · P50 \`${detail.p50LatencyMs}ms\` · P95 \`${detail.p95LatencyMs}ms\``,
    '',
    '### 质量门禁核验明细',
    '',
    '| 门禁规则 | 实测值 | 阈值 | 结果 |',
    '| :--- | :---: | :---: | :---: |',
    ...detail.gateChecks.map(
      (c) => `| ${c.rule} | ${c.actual} | ${c.threshold} | ${c.passed ? '✅ 通过' : `❌ 未达标 (${c.severity})`} |`,
    ),
    '',
    '### 分项指标算子得分',
    '',
    '| 指标名称 | 编码 | 权重 | 平均得分 | 单项通过率 |',
    '| :--- | :--- | :---: | :---: | :---: |',
    ...detail.metricSummary.map(
      (m) => `| ${m.metricName} | \`${m.metricCode}\` | ${m.weight}x | **${m.avgScore.toFixed(1)}** | ${m.passRate.toFixed(1)}% |`,
    ),
    '',
    '## 3. 逐条用例评测明细',
    '',
    '| 用例编号 | 难度 | 得分 | 状态 | 延迟 | 关键评语 |',
    '| :--- | :---: | :---: | :---: | :---: | :--- |',
    ...detail.results.map((r) => {
      const summaryReason = r.metricScores
        .map((ms) => `${ms.metricName}:${ms.score}`)
        .join(' / ');
      return `| \`${r.externalId}\` | ${r.difficulty} | ${r.caseScore.toFixed(1)} | ${r.passed ? 'PASS' : 'FAIL'} | ${r.latencyMs}ms | ${summaryReason} |`;
    }),
    '',
    '---',
    '*由 EvalMesh-衡脉评测中台自动生成*',
  ];
  return lines.join('\n');
}
