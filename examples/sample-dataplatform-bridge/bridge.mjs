import http from 'node:http';

const PORT = Number(process.env.PORT ?? 4202);
const ingestedRecords = [];

const SAMPLE_DWD_ROWS = [
  {
    externalId: 'EXT-DP-001',
    input: { query: '大促期间购买的商品支持 7 天无理由退货吗？' },
    expected: {
      answer: '除生鲜定制等特殊类目外，大促商品同样支持签收后7天无理由退货，退货运费按运费险规则赔付。',
      keywords: ['7天无理由', '特殊类目', '运费险'],
    },
    context: '数据中台实时拉取表：dwd_order_aftersales_faq_df',
    tags: ['外部数据中台拉取', '大促规则'],
    difficulty: 'medium',
  },
];

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/dwd/cases') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        sourceTable: 'dwd_order_aftersales_faq_df',
        exportedAt: new Date().toISOString(),
        cases: SAMPLE_DWD_ROWS,
      }),
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/dws/ingest') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const event = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    ingestedRecords.unshift({ receivedAt: new Date().toISOString(), event });
    console.log(
      `[DataPlatform Bridge] 收到 EvalMesh 回流宽表事件: ${event.eventId} | 项目 ${event.project?.projectCode} (${event.project?.targetVersion}) | 综合分 ${event.evaluation?.overallScore} | 门禁 ${event.evaluation?.gateVerdict}`,
    );
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ accepted: true, totalIngested: ingestedRecords.length }));
    return;
  }

  if (req.method === 'GET' && req.url === '/dws/records') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ count: ingestedRecords.length, records: ingestedRecords }));
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(PORT, () => {
  console.log(`[Sample DataPlatform Bridge] 数据中台双向桥接服务已启动: http://localhost:${PORT}`);
  console.log(`  - 上游拉取样本接口 (http-pull):    GET  http://localhost:${PORT}/dwd/cases`);
  console.log(`  - 下游宽表回流接收 (http-webhook): POST http://localhost:${PORT}/dws/ingest`);
  console.log(`  - 查看已入库宽表行:                GET  http://localhost:${PORT}/dws/records`);
});
