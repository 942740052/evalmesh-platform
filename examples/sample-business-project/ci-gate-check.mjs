import { EvalMeshClient, QualityGateBlockedError } from '../../packages/sdk/dist/index.js';

const baseUrl = process.env.EVALMESH_URL ?? 'http://localhost:4100';
const apiKey = process.env.EVALMESH_API_KEY ?? 'em_live_cs_rag_demo_key_9f2a41c8';
const targetVersion = process.argv[2] ?? 'v2.4.0-rc1';

const client = new EvalMeshClient({ baseUrl, apiKey });

async function main() {
  console.log(`[CI Gate] 正在向 EvalMesh-衡脉评测中台发起门禁校验 (版本 ${targetVersion})...`);
  try {
    const run = await client.assertQualityGate({
      targetVersion,
      datasetCode: 'ds_cs_rag_gold',
      metricCodes: ['semantic_similarity', 'keyword_coverage', 'llm_judge_rubric', 'safety_guard'],
      allowWarn: false,
    });
    console.log(
      `[CI Gate] ✅ 门禁通过！任务 ${run.runNo} | 综合得分 ${run.overallScore} | 通过率 ${run.passRate}% | P95 ${run.p95LatencyMs}ms`,
    );
  } catch (err) {
    if (err instanceof QualityGateBlockedError) {
      console.error(`[CI Gate] ❌ ${err.message}`);
      process.exitCode = 1;
      return;
    }
    console.error('[CI Gate] 调用失败:', err);
    process.exitCode = 2;
  }
}

main();
