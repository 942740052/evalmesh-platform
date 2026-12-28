import type {
  ApiResponse,
  DataPlatformWideEvent,
  EvalRun,
  TelemetryFeedback,
  TriggerSource,
} from '@evalmesh/shared';

export interface EvalMeshClientOptions {
  baseUrl: string;
  apiKey: string;
  fetchImpl?: typeof fetch;
}

export interface TriggerRunOptions {
  targetVersion: string;
  datasetCode: string;
  gateId?: string;
  metricCodes?: string[];
  triggerSource?: TriggerSource;
  waitForCompletion?: boolean;
}

export interface ReportTelemetryOptions {
  traceId: string;
  version: string;
  input: Record<string, unknown>;
  output: Record<string, unknown>;
  latencyMs?: number;
  userFeedback?: TelemetryFeedback;
  metadata?: Record<string, unknown>;
}

export class QualityGateBlockedError extends Error {
  constructor(public readonly run: EvalRun) {
    super(
      `EvalMesh 质量门禁阻断发布: ${run.runNo} (版本 ${run.targetVersion}, 综合分 ${run.overallScore}, 裁决 ${run.gateVerdict})`,
    );
    this.name = 'QualityGateBlockedError';
  }
}

export class EvalMeshClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: EvalMeshClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '');
    this.apiKey = options.apiKey;
    this.fetchFn = options.fetchImpl ?? globalThis.fetch;
  }

  private async call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await this.fetchFn(`${this.baseUrl}/api/v1${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        'X-EvalMesh-Key': this.apiKey,
        ...(init?.headers ?? {}),
      },
    });
    const json = (await res.json()) as ApiResponse<T>;
    if (!res.ok || json.code !== 'OK') {
      throw new Error(json.message || `EvalMesh API Error (${res.status})`);
    }
    return json.data;
  }

  public async triggerRun(options: TriggerRunOptions): Promise<EvalRun> {
    return this.call<EvalRun>('/open/runs', {
      method: 'POST',
      body: JSON.stringify(options),
    });
  }

  public async getRun(runId: string): Promise<EvalRun> {
    return this.call<EvalRun>(`/open/runs/${encodeURIComponent(runId)}`);
  }

  /**
   * CI/CD 发布门禁断言：触发同步评测并在门禁为 BLOCK 时抛出 QualityGateBlockedError。
   */
  public async assertQualityGate(
    options: Omit<TriggerRunOptions, 'waitForCompletion'> & { allowWarn?: boolean },
  ): Promise<EvalRun> {
    const run = await this.triggerRun({
      ...options,
      triggerSource: options.triggerSource ?? 'ci-cd',
      waitForCompletion: true,
    });
    const blocked =
      run.gateVerdict === 'BLOCK' || (!options.allowWarn && run.gateVerdict === 'WARN');
    if (blocked) {
      throw new QualityGateBlockedError(run);
    }
    return run;
  }

  /**
   * 业务项目将线上低分或异常请求回流至衡脉评测中台。
   */
  public async reportTelemetry(
    options: ReportTelemetryOptions,
  ): Promise<{ id: string; projectCode: string; traceId: string; acceptedAt: string }> {
    return this.call('/open/telemetry', {
      method: 'POST',
      body: JSON.stringify(options),
    });
  }

  /**
   * 供数据中台调度任务拉取增量评测宽表指标。
   */
  public async exportMetricsForDataPlatform(sinceIso?: string): Promise<{
    schemaVersion: string;
    tableHint: string;
    count: number;
    records: DataPlatformWideEvent[];
  }> {
    const qs = sinceIso ? `?since=${encodeURIComponent(sinceIso)}` : '';
    return this.call(`/open/metrics/export${qs}`);
  }
}
