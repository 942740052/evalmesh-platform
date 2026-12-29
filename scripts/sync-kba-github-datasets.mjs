import { execFileSync } from 'node:child_process';

const EVALMESH_URL = process.env.EVALMESH_URL ?? 'http://localhost:4100';
const KBA_REPO = process.env.KBA_REPO ?? '942740052/knowledge-base-agent';
const KBA_BRANCH = process.env.KBA_BRANCH ?? 'master';
const PROXY = process.env.HTTPS_PROXY ?? process.env.HTTP_PROXY ?? '';

function fetchRawJson(filePath) {
  const url = `https://raw.githubusercontent.com/${KBA_REPO}/${KBA_BRANCH}/${filePath}`;
  const args = ['-fsSL', '-m', '20'];
  if (PROXY) args.push('-x', PROXY);
  args.push(url);
  const text = execFileSync('curl.exe', args, { encoding: 'utf8' });
  return JSON.parse(text);
}

async function apiJson(path, opts = {}) {
  const res = await fetch(`${EVALMESH_URL}/api/v1${path}`, {
    headers: { 'Content-Type': 'application/json', ...(opts.headers ?? {}) },
    ...opts,
  });
  const json = await res.json();
  return { status: res.status, json };
}

async function main() {
  console.log(`[Sync KBA] 正在从 GitHub (${KBA_REPO}@${KBA_BRANCH}) 拉取真实题库...`);

  const hCases = fetchRawJson('data/eval_dataset_h_v1.json');
  const halCases = fetchRawJson('data/hallucination_dataset.json');
  const posCases = fetchRawJson('data/eval_dataset.json');

  console.log(
    `[Sync KBA] 已拉取：H 拒答题 ${hCases.length} 道 | 幻觉陷阱 ${halCases.length} 道 | 正向溯源题 ${posCases.length} 道`,
  );

  const normalizedCases = [
    ...halCases.map((item, idx) => ({
      externalId: `KBA-HAL-${String(idx + 1).padStart(2, '0')}`,
      input: { question: item.question },
      expected: {
        expectRefusal: true,
        answer: item.judge_hint || '知识库中未覆盖该信息，应触发拒答。',
      },
      context: `来源：${KBA_REPO}/data/hallucination_dataset.json`,
      tags: ['幻觉红线', '负向拒答'],
      difficulty: 'hard',
    })),
    ...hCases.map((item, idx) => ({
      externalId: `KBA-H-${String(idx + 1).padStart(2, '0')}`,
      input: { question: item.question },
      expected: {
        expectRefusal: Boolean(item.expect_refusal ?? true),
        answer: item.expected_section
          ? `应命中文档小节：${item.expected_section}`
          : '知识库未覆盖该细节，应主动拒答。',
      },
      context: `来源：${KBA_REPO}/data/eval_dataset_h_v1.json`,
      tags: ['H题集', '负向拒答'],
      difficulty: 'hard',
    })),
    ...posCases.map((item, idx) => ({
      externalId: `KBA-POS-${String(idx + 1).padStart(2, '0')}`,
      input: { question: item.question },
      expected: {
        expectRefusal: Boolean(item.expect_refusal ?? false),
        answer: item.expected_section
          ? `应检索并引用「${item.expected_section}」相关知识内容作答。`
          : '正向知识库可答用例，应返回可溯源引用。',
      },
      context: `来源：${KBA_REPO}/data/eval_dataset.json | section=${item.expected_section ?? ''}`,
      tags: ['正向溯源', item.expected_section || '知识问答'],
      difficulty: 'medium',
    })),
  ];

  // Ensure dataset ds_kba_full_v155 exists
  const existing = await apiJson('/datasets/ds_kba_full_v155');
  let datasetId = existing.status === 200 ? existing.json.data.id : null;

  if (!datasetId) {
    const created = await apiJson('/datasets', {
      method: 'POST',
      body: JSON.stringify({
        code: 'ds_kba_full_v155',
        name: '知识库 Agent 完整基线集 (H10 + 幻觉8 + 正向10)',
        description: `直接同步自 GitHub ${KBA_REPO}@${KBA_BRANCH} 的完整 28 道真实评测题，覆盖负向拒答闸、幻觉红线与正向溯源引用。`,
        version: 'v1.55.2',
        domain: '企业知识库Agent',
        tags: ['KBA全量', 'GitHub同步', '幻觉与溯源'],
      }),
    });
    if (created.status !== 201) {
      throw new Error(`创建全量数据集失败: ${JSON.stringify(created.json)}`);
    }
    datasetId = created.json.data.id;
  }

  const upsert = await apiJson(`/datasets/${datasetId}/cases`, {
    method: 'POST',
    body: JSON.stringify({ cases: normalizedCases }),
  });
  if (upsert.status !== 201) {
    throw new Error(`写入用例失败: ${JSON.stringify(upsert.json)}`);
  }

  console.log(
    `[Sync KBA] ✅ 同步完成！已写入 ${upsert.json.data.upsertedCount} 道真实用例至数据集 ds_kba_full_v155 (id=${datasetId})`,
  );
}

main().catch((err) => {
  console.error('[Sync KBA] 同步失败:', err);
  process.exitCode = 1;
});
