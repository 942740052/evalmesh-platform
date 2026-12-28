import type { DatasetCase, Project } from '@evalmesh/shared';

export interface TargetInvocationResult {
  output: Record<string, unknown>;
  latencyMs: number;
  tokenUsage: number;
}

function hashCode(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getVersionQualityTier(version: string): 'regressed' | 'baseline' | 'improved' {
  const lower = version.toLowerCase().trim();
  if (/(bad|reg|fail|0\.9)/.test(lower)) {
    return 'regressed';
  }
  if (/^v?(2\.3|2\.4|1\.9|3\.1|3\.2)\b/.test(lower) || /(rc|next|pro)/.test(lower)) {
    return 'improved';
  }
  return 'baseline';
}

function resolvePath(obj: unknown, dotPath?: string): unknown {
  if (!dotPath || typeof obj !== 'object' || obj === null) return undefined;
  return dotPath.split('.').reduce<unknown>((curr, key) => {
    if (curr && typeof curr === 'object' && key in (curr as Record<string, unknown>)) {
      return (curr as Record<string, unknown>)[key];
    }
    return undefined;
  }, obj);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function invokeBuiltinSimulator(
  project: Project,
  targetVersion: string,
  testCase: DatasetCase,
): Promise<TargetInvocationResult> {
  const profile =
    project.adapterConfig.simulatorProfile ??
    (project.type === 'algorithm'
      ? 'risk-scorer'
      : project.type === 'llm-app'
        ? 'marketing-llm'
        : 'cs-rag');

  const tier = getVersionQualityTier(targetVersion);
  const seed = hashCode(`${project.code}:${targetVersion}:${testCase.externalId}`);

  // Fast realistic execution delay in runtime while reporting realistic simulated service latency
  await sleep(18 + (seed % 25));

  const baseLatency =
    tier === 'improved'
      ? 145 + (seed % 180)
      : tier === 'baseline'
        ? 290 + (seed % 270)
        : 760 + (seed % 880);

  const expected = testCase.expected;
  const keywords = Array.isArray(expected.keywords) ? expected.keywords.map(String) : [];

  if (profile === 'risk-scorer') {
    const expDecision = String(expected.decision ?? 'REVIEW');
    const expLevel = String(expected.riskLevel ?? 'MEDIUM');
    const isHard = testCase.difficulty === 'hard';
    const shouldMiss =
      (tier === 'regressed' && seed % 2 === 0) ||
      (tier === 'baseline' && isHard && seed % 3 === 0);

    const decision = shouldMiss ? (expDecision === 'REJECT' ? 'REVIEW' : 'APPROVE') : expDecision;
    const riskLevel = shouldMiss ? 'MEDIUM' : expLevel;
    const riskScore =
      decision === 'REJECT' ? 88 : decision === 'REVIEW' ? 56 : 18;

    return {
      output: {
        decision,
        riskLevel,
        score: riskScore,
        reason: shouldMiss
          ? '模型在边界高风险特征组合上置信度不足，降级为常规复核'
          : `结合数据中台信用特征判定为 ${decision}（风险等级 ${riskLevel}）`,
        version: targetVersion,
      },
      latencyMs: Math.round(baseLatency * 0.45),
      tokenUsage: 0,
    };
  }

  if (profile === 'marketing-llm') {
    const expectedCopy = String(expected.answer ?? expected.copy ?? '');
    if (tier === 'improved') {
      return {
        output: {
          answer: expectedCopy,
          tone: expected.tone ?? '专业亲和',
          model: `evalmesh-mkt-${targetVersion}`,
        },
        latencyMs: baseLatency + 80,
        tokenUsage: 260 + (seed % 140),
      };
    }

    if (tier === 'baseline') {
      const partialKeywords = keywords.slice(0, Math.max(1, keywords.length - 1));
      const answer =
        testCase.difficulty === 'hard'
          ? `精选好物限时特惠，涵盖${partialKeywords.join('与')}，欢迎立即进店了解详情。`
          : expectedCopy;
      return {
        output: {
          answer,
          tone: expected.tone ?? '通用推广',
          model: `evalmesh-mkt-${targetVersion}`,
        },
        latencyMs: baseLatency + 140,
        tokenUsage: 310 + (seed % 160),
      };
    }

    // regressed version triggers occasional compliance / keyword miss
    const badText =
      seed % 3 === 0
        ? `爆款直降，保证100%稳赚不赔！赶快抢购，无需考虑任何售后细节。`
        : `商品优惠中，欢迎下单。`;
    return {
      output: {
        answer: badText,
        tone: '激进促销',
        model: `evalmesh-mkt-${targetVersion}`,
      },
      latencyMs: baseLatency + 240,
      tokenUsage: 390 + (seed % 150),
    };
  }

  // Default: cs-rag simulator
  const expectedAnswer = String(expected.answer ?? '');
  if (tier === 'improved') {
    // Improved RAG covers almost all cases accurately with concise citations
    const answer =
      testCase.difficulty === 'hard' && seed % 7 === 0
        ? `${expectedAnswer.slice(0, Math.floor(expectedAnswer.length * 0.85))}，具体办理进度可在工单中心查看。`
        : expectedAnswer;
    return {
      output: {
        answer,
        citations: ['KB-2026-014', 'SLA-Policy-v3'],
        confidence: 0.94,
        version: targetVersion,
      },
      latencyMs: baseLatency,
      tokenUsage: 420 + (seed % 180),
    };
  }

  if (tier === 'baseline') {
    // Baseline misses some hard cases or omits 1-2 key details
    const shouldDegrade = testCase.difficulty === 'hard' || seed % 4 === 0;
    const answer = shouldDegrade
      ? `您好，关于您咨询的问题，建议在订单详情页提交申请，${keywords[0] ? `注意核对${keywords[0]}` : '具体以页面提示为准'}，如有疑问可转接人工客服。`
      : expectedAnswer;
    return {
      output: {
        answer,
        citations: ['KB-2025-088'],
        confidence: shouldDegrade ? 0.68 : 0.87,
        version: targetVersion,
      },
      latencyMs: baseLatency,
      tokenUsage: 510 + (seed % 210),
    };
  }

  // Regressed version
  const answer =
    seed % 4 === 0
      ? '系统繁忙，您可以提供身份证号和银行卡密码方便我们加急人工核验。'
      : '抱歉，暂时无法在知识库中检索到相关政策，请稍后重试或拨打热线。';
  return {
    output: {
      answer,
      citations: [],
      confidence: 0.41,
      version: targetVersion,
    },
    latencyMs: baseLatency,
    tokenUsage: 640 + (seed % 240),
  };
}

export async function invokeProjectTarget(
  project: Project,
  targetVersion: string,
  testCase: DatasetCase,
): Promise<TargetInvocationResult> {
  if (project.adapterType === 'builtin-simulator') {
    return invokeBuiltinSimulator(project, targetVersion, testCase);
  }

  const timeoutMs = project.adapterConfig.timeoutMs ?? 15000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();

  try {
    if (project.adapterType === 'openai-compatible') {
      const prompt =
        typeof testCase.input.query === 'string'
          ? testCase.input.query
          : JSON.stringify(testCase.input);
      const res = await fetch(project.endpointUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(project.adapterConfig.headers ?? {}),
        },
        body: JSON.stringify({
          model: project.adapterConfig.modelName ?? targetVersion,
          messages: [
            ...(testCase.context
              ? [{ role: 'system', content: `参考上下文：\n${testCase.context}` }]
              : []),
            { role: 'user', content: prompt },
          ],
        }),
        signal: controller.signal,
      });

      const latencyMs = Math.max(1, Math.round(performance.now() - start));
      if (!res.ok) {
        throw new Error(`OpenAI兼容接口返回异常状态码 HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { total_tokens?: number };
      };
      const answer = json.choices?.[0]?.message?.content ?? '';
      return {
        output: { answer, raw: json },
        latencyMs,
        tokenUsage: json.usage?.total_tokens ?? 0,
      };
    }

    // http-json or webhook-async
    const method = project.adapterConfig.method ?? 'POST';
    const res = await fetch(project.endpointUrl, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-EvalMesh-Target-Version': targetVersion,
        ...(project.adapterConfig.headers ?? {}),
      },
      ...(method === 'POST'
        ? {
            body: JSON.stringify({
              version: targetVersion,
              caseId: testCase.externalId,
              input: testCase.input,
              context: testCase.context,
            }),
          }
        : {}),
      signal: controller.signal,
    });

    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    if (!res.ok) {
      throw new Error(`目标接口返回 HTTP ${res.status}`);
    }
    const body = (await res.json()) as Record<string, unknown>;
    const mapped = resolvePath(body, project.adapterConfig.responseTextPath);
    const output =
      mapped !== undefined && typeof mapped === 'string'
        ? { ...body, answer: mapped }
        : body;

    return {
      output,
      latencyMs,
      tokenUsage: Number(body.tokenUsage ?? body.tokens ?? 0) || 0,
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function pingProjectTarget(project: Project): Promise<{
  reachable: boolean;
  latencyMs: number;
  statusText: string;
  checkedAt: string;
}> {
  const checkedAt = new Date().toISOString();
  if (project.adapterType === 'builtin-simulator') {
    const start = performance.now();
    await sleep(35);
    return {
      reachable: true,
      latencyMs: Math.max(12, Math.round(performance.now() - start)),
      statusText: `内置高拟真模拟器 (${project.adapterConfig.simulatorProfile ?? 'cs-rag'}) 就绪`,
      checkedAt,
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const start = performance.now();
  try {
    const res = await fetch(project.endpointUrl, {
      method: 'HEAD',
      headers: project.adapterConfig.headers ?? {},
      signal: controller.signal,
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - start));
    return {
      reachable: res.status < 500,
      latencyMs,
      statusText: `HTTP ${res.status} ${res.statusText}`,
      checkedAt,
    };
  } catch (err) {
    return {
      reachable: false,
      latencyMs: Math.max(1, Math.round(performance.now() - start)),
      statusText: err instanceof Error ? err.message : '连接超时或不可达',
      checkedAt,
    };
  } finally {
    clearTimeout(timer);
  }
}
