import { describe, expect, it, vi } from 'vitest';
import { EvalMeshClient, QualityGateBlockedError } from '../index.js';

describe('@evalmesh/sdk EvalMeshClient', () => {
  it('throws QualityGateBlockedError when gate verdict is BLOCK', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        code: 'OK',
        message: 'success',
        requestId: 'req_test',
        timestamp: new Date().toISOString(),
        data: {
          id: 'run_1',
          runNo: 'EVAL-20261228-0099',
          targetVersion: 'v2.0.0-bad',
          overallScore: 52.3,
          gateVerdict: 'BLOCK',
        },
      }),
    })) as unknown as typeof fetch;

    const client = new EvalMeshClient({
      baseUrl: 'http://localhost:4100',
      apiKey: 'em_live_demo',
      fetchImpl: mockFetch,
    });

    await expect(
      client.assertQualityGate({
        targetVersion: 'v2.0.0-bad',
        datasetCode: 'ds_cs_rag_gold',
      }),
    ).rejects.toThrow(QualityGateBlockedError);
  });

  it('sends X-EvalMesh-Key header when reporting telemetry', async () => {
    const mockFetch = vi.fn(async () => ({
      ok: true,
      status: 201,
      json: async () => ({
        code: 'OK',
        message: 'success',
        requestId: 'req_test2',
        timestamp: new Date().toISOString(),
        data: {
          id: 'tel_1',
          projectCode: 'proj_cs_rag',
          traceId: 'tr_123',
          acceptedAt: new Date().toISOString(),
        },
      }),
    })) as unknown as typeof fetch;

    const client = new EvalMeshClient({
      baseUrl: 'http://localhost:4100/',
      apiKey: 'em_live_secret_123',
      fetchImpl: mockFetch,
    });

    const res = await client.reportTelemetry({
      traceId: 'tr_123',
      version: 'v2.3.0',
      input: { query: '测试问题' },
      output: { answer: '测试回答' },
      userFeedback: 'thumbs_down',
    });

    expect(res.traceId).toBe('tr_123');
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:4100/api/v1/open/telemetry',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'X-EvalMesh-Key': 'em_live_secret_123',
        }),
      }),
    );
  });
});
