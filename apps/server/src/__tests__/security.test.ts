import { describe, expect, it } from 'vitest';
import type { MetricDefinition } from '@evalmesh/shared';
import {
  assertSafeOutboundUrl,
  escapeCsvCell,
  sanitizeDownloadFilename,
} from '../utils/url-guard.js';
import { evaluateMetric } from '../engine/evaluators.js';

describe('Security Guards (SSRF, ReDoS, CSV Injection, Filename Sanitization)', () => {
  it('blocks cloud metadata SSRF targets and non-HTTP protocols', () => {
    // Aliyun ECS & AWS/GCP metadata IPs must ALWAYS be blocked
    expect(() => assertSafeOutboundUrl('http://100.100.100.200/latest/meta-data/')).toThrow(/SSRF/);
    expect(() => assertSafeOutboundUrl('http://169.254.169.254/latest/meta-data/')).toThrow(/SSRF/);
    expect(() => assertSafeOutboundUrl('http://metadata.google.internal/computeMetadata/v1/')).toThrow(/SSRF/);

    // Unsafe protocols must be blocked
    expect(() => assertSafeOutboundUrl('file:///etc/passwd')).toThrow(/协议/);
    expect(() => assertSafeOutboundUrl('gopher://127.0.0.1:6379/_INFO')).toThrow(/协议/);
    expect(() => assertSafeOutboundUrl('javascript:alert(1)')).toThrow(/协议/);

    // Public HTTPS URLs are permitted
    expect(assertSafeOutboundUrl('https://demo.zystop.cn/api/chat')?.hostname).toBe('demo.zystop.cn');

    // Optional private network lock when EVALMESH_BLOCK_PRIVATE_URLS=true
    const prev = process.env.EVALMESH_BLOCK_PRIVATE_URLS;
    process.env.EVALMESH_BLOCK_PRIVATE_URLS = 'true';
    try {
      expect(() => assertSafeOutboundUrl('http://127.0.0.1:8080/internal')).toThrow(/SSRF/);
      expect(() => assertSafeOutboundUrl('http://192.168.1.10/admin')).toThrow(/SSRF/);
      expect(() => assertSafeOutboundUrl('http://localhost:3000/api')).toThrow(/SSRF/);
    } finally {
      if (prev === undefined) delete process.env.EVALMESH_BLOCK_PRIVATE_URLS;
      else process.env.EVALMESH_BLOCK_PRIVATE_URLS = prev;
    }
  });

  it('neutralizes CSV formula injection and escapes special characters', () => {
    expect(escapeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('@SUM(A1:A10)')).toBe("'@SUM(A1:A10)");
    expect(escapeCsvCell('hello, "world"')).toBe('"hello, ""world"""');
    expect(escapeCsvCell('normal_v1.0.0')).toBe('normal_v1.0.0');
  });

  it('sanitizes download filenames against header injection and path traversal', () => {
    const cleaned = sanitizeDownloadFilename('../../evil\r\nX-Injected: 1.md');
    expect(cleaned).not.toContain('/');
    expect(cleaned).not.toContain('\r');
    expect(cleaned).not.toContain('\n');
    expect(cleaned).not.toContain('..');
  });

  it('rejects ReDoS catastrophic backtracking patterns in regex_match', () => {
    const regexMetric: MetricDefinition = {
      id: 'm_re',
      code: 'regex_match',
      name: '正则格式契约',
      description: '',
      category: 'format',
      evaluatorType: 'regex_match',
      config: {},
      defaultWeight: 1,
      passThreshold: 100,
      isBuiltin: true,
      createdAt: new Date().toISOString(),
    };

    const res = evaluateMetric(regexMetric, {
      input: {},
      expected: { pattern: '(a+)+$' },
      actualOutput: { answer: 'a'.repeat(50) + '!' },
      latencyMs: 10,
    });
    expect(res.score).toBe(0);
    expect(res.passed).toBe(false);
    expect(res.reason).toContain('ReDoS');
  });
});
