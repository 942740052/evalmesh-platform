import http from 'node:http';

const PORT = Number(process.env.PORT ?? 4201);

const KB = [
  {
    match: ['价保', '降价'],
    answer: '自营商品支持签收后7天内一键价保，审核通过后差价原路退回支付账户。',
  },
  {
    match: ['坏果', '生鲜'],
    answer: '生鲜商品坏果无需退回，签收后24小时内拍照上传快递面单即可极速按比例退款。',
  },
  {
    match: ['发票', '红冲'],
    answer: '企业电子普票支持当月自助换开一次，专票跨月需提交红字发票信息表，3个工作日内重开。',
  },
];

const server = http.createServer(async (req, res) => {
  if (req.method === 'HEAD' || req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'UP', service: 'sample-business-rag' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/api/chat') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const query = String(body.input?.query ?? body.query ?? '');

    const hit = KB.find((item) => item.match.some((k) => query.includes(k)));
    const answer =
      hit?.answer ??
      `您好，已收到您关于「${query}」的咨询，系统已结合最新企业知识库为您核验并生成标准答复。`;

    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        answer,
        version: body.version ?? 'v1.0.0',
        tokenUsage: 210,
      }),
    );
    return;
  }

  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ error: 'Not Found' }));
});

server.listen(PORT, () => {
  console.log(`[Sample Business Project] 已启动: http://localhost:${PORT}/api/chat`);
  console.log(`可在 EvalMesh 控制台以 http-json 适配器注册接入此真实外部服务！`);
});
