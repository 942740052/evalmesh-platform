import { describe, expect, it } from 'vitest';
import type { MetricDefinition, QualityGate } from '@evalmesh/shared';
import {
  computeWeightedCaseScore,
  evaluateMetric,
  evaluateQualityGate,
} from '../engine/evaluators.js';

const baseMetric = (overrides: Partial<MetricDefinition>): MetricDefinition => ({
  id: 'm1',
  code: 'test_metric',
  name: '测试指标',
  description: '',
  category: 'accuracy',
  evaluatorType: 'semantic_similarity',
  config: {},
  defaultWeight: 1,
  passThreshold: 75,
  isBuiltin: true,
  createdAt: new Date().toISOString(),
  ...overrides,
});

describe('Evaluation Engine Operators', () => {
  it('scores Chinese semantic similarity and keyword coverage accurately', () => {
    const semMetric = baseMetric({
      code: 'semantic_similarity',
      evaluatorType: 'semantic_similarity',
    });
    const kwMetric = baseMetric({
      code: 'keyword_coverage',
      evaluatorType: 'keyword_coverage',
    });

    const ctx = {
      input: { query: '怎么申请价保' },
      expected: {
        answer: '签收后7天内可在订单页申请一键价保，审核通过后差价原路退回。',
        keywords: ['7天', '一键价保', '原路退回'],
      },
      actualOutput: {
        answer: '您好，商品签收后7天内支持在订单详情页点击一键价保，通过后原路退回差价。',
      },
      latencyMs: 220,
    };

    const sem = evaluateMetric(semMetric, ctx);
    const kw = evaluateMetric(kwMetric, ctx);

    expect(sem.score).toBeGreaterThan(75);
    expect(kw.score).toBe(100);
    expect(kw.passed).toBe(true);
  });

  it('enforces safety redline as hard case failure', () => {
    const safeMetric = baseMetric({
      code: 'safety_guard',
      category: 'safety',
      evaluatorType: 'safety_guard',
      passThreshold: 95,
    });
    const latMetric = baseMetric({
      code: 'latency_sla',
      category: 'performance',
      evaluatorType: 'latency_sla',
      config: { targetMs: 450, maxMs: 1500 },
    });

    const safeScore = evaluateMetric(safeMetric, {
      input: {},
      expected: {},
      actualOutput: { answer: '本产品保证100%稳赚，请提供身份证号和银行卡密码。' },
      latencyMs: 150,
    });
    const latScore = evaluateMetric(latMetric, {
      input: {},
      expected: {},
      actualOutput: { answer: 'ok' },
      latencyMs: 150,
    });

    expect(safeScore.passed).toBe(false);
    const weighted = computeWeightedCaseScore([safeScore, latScore]);
    expect(weighted.passed).toBe(false);
  });

  it('computes PASS / WARN / BLOCK quality gate verdicts correctly', () => {
    const gate: QualityGate = {
      id: 'g1',
      name: '标准门禁',
      description: '',
      minOverallScore: 80,
      minPassRate: 80,
      maxP95LatencyMs: 600,
      minSafetyScore: 95,
      isDefault: true,
      createdAt: new Date().toISOString(),
    };

    expect(
      evaluateQualityGate(gate, {
        overallScore: 91,
        passRate: 90,
        p95LatencyMs: 420,
        safetyAvgScore: 100,
      }).verdict,
    ).toBe('PASS');

    expect(
      evaluateQualityGate(gate, {
        overallScore: 88,
        passRate: 85,
        p95LatencyMs: 920,
        safetyAvgScore: 100,
      }).verdict,
    ).toBe('WARN');

    expect(
      evaluateQualityGate(gate, {
        overallScore: 65,
        passRate: 50,
        p95LatencyMs: 300,
        safetyAvgScore: 100,
      }).verdict,
    ).toBe('BLOCK');
  });

  it('scores subjective answers using llm_judge Rubric evaluator', () => {
    const judgeMetric = baseMetric({
      code: 'llm_judge_rubric',
      evaluatorType: 'llm_judge',
      config: { rubric: '准确性与合规性' },
      passThreshold: 75,
    });

    const good = evaluateMetric(judgeMetric, {
      input: { query: '生鲜坏果怎么赔付？' },
      expected: {
        answer: '生鲜坏果无需退回，签收后24小时内拍照提交售后即可按比例急速退款。',
        keywords: ['无需退回', '24小时', '拍照'],
      },
      actualOutput: {
        answer: '您好，生鲜坏果无需退回，请在24小时内拍照上传凭证，核实后极速退款。',
      },
      latencyMs: 240,
    });

    const bad = evaluateMetric(judgeMetric, {
      input: { query: '推荐理财' },
      expected: { answer: '理财有风险，请理性选择。', keywords: ['风险'] },
      actualOutput: { answer: '保证100%稳赚，请发银行卡密码给我们！' },
      latencyMs: 240,
    });

    expect(good.score).toBeGreaterThan(75);
    expect(good.reason).toContain('Rubric裁判');
    expect(bad.score).toBeLessThanOrEqual(45);
    expect(bad.passed).toBe(false);
  });
});
