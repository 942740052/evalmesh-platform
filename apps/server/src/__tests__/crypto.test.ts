import { describe, expect, it } from 'vitest';
import type { Project } from '@evalmesh/shared';
import {
  ENC_PREFIX,
  MASKED_SECRET,
  decryptAdapterHeaders,
  decryptSecret,
  encryptAdapterConfig,
  encryptSecret,
  sanitizeProjectForApi,
} from '../utils/crypto.js';

describe('AES-256-GCM Secret Encryption Utilities', () => {
  it('encrypts and decrypts secrets with round-trip fidelity', () => {
    const plain = 'Bearer eyJhbGciOiJIUzI1NiJ9.secret.payload';
    const encrypted = encryptSecret(plain);

    expect(encrypted.startsWith(ENC_PREFIX)).toBe(true);
    expect(encrypted).not.toContain('eyJhbGci');
    expect(decryptSecret(encrypted)).toBe(plain);
  });

  it('is idempotent on already-encrypted values and passes through legacy plaintext', () => {
    const encrypted = encryptSecret('sk-test-123456');
    expect(encryptSecret(encrypted)).toBe(encrypted);
    expect(decryptSecret('legacy-plaintext-token')).toBe('legacy-plaintext-token');
  });

  it('preserves existing encrypted header when masked placeholder is submitted', () => {
    const prev = {
      timeoutMs: 8000,
      headers: {
        Authorization: encryptSecret('Bearer my-real-secret-token'),
        'X-Custom': 'keep-me',
      },
    };

    const next = encryptAdapterConfig(
      {
        timeoutMs: 12000,
        headers: {
          Authorization: `Bearer ${MASKED_SECRET}`,
          'X-Api-Key': 'raw-new-api-key',
          'X-Custom': 'updated',
        },
      },
      prev,
    );

    expect(next.headers?.Authorization).toBe(prev.headers.Authorization);
    expect(next.headers?.['X-Api-Key']?.startsWith(ENC_PREFIX)).toBe(true);
    expect(next.headers?.['X-Custom']).toBe('updated');

    const decrypted = decryptAdapterHeaders(next.headers);
    expect(decrypted.Authorization).toBe('Bearer my-real-secret-token');
    expect(decrypted['X-Api-Key']).toBe('raw-new-api-key');
  });

  it('masks sensitive headers in sanitizeProjectForApi without mutating non-sensitive headers', () => {
    const project = {
      id: 'proj_1',
      code: 'proj_1',
      name: '测试项目',
      description: '',
      type: 'rag',
      owner: 'admin',
      environment: 'prod',
      adapterType: 'http-json',
      endpointUrl: 'https://example.com/api',
      adapterConfig: {
        headers: {
          Authorization: encryptSecret('Bearer super-secret'),
          'X-Api-Key': encryptSecret('api-secret-xyz'),
          'X-Tenant': 'tenant-a',
        },
      },
      apiKey: 'em_live_1',
      baselineVersion: 'v1.0.0',
      status: 'ACTIVE',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    } as Project;

    const sanitized = sanitizeProjectForApi(project);
    expect(sanitized.adapterConfig.headers?.Authorization).toBe(`Bearer ${MASKED_SECRET}`);
    expect(sanitized.adapterConfig.headers?.['X-Api-Key']).toBe(MASKED_SECRET);
    expect(sanitized.adapterConfig.headers?.['X-Tenant']).toBe('tenant-a');
  });
});
