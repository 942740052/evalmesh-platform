import crypto from 'node:crypto';
import type { AdapterConfig, Project } from '@evalmesh/shared';

export const ENC_PREFIX = 'enc:v1:';
export const MASKED_SECRET = '••••••••';

const SENSITIVE_HEADER_RE = /^(authorization|x-api-key|api-key|x-auth-token)$/i;

function deriveKey(): Buffer {
  const seed =
    process.env.EVALMESH_SECRET_KEY ??
    process.env.EVALMESH_JWT_SECRET ??
    'evalmesh-dev-secret-change-in-prod-2026';
  return crypto.createHash('sha256').update(seed).digest();
}

export function isSensitiveHeader(key: string): boolean {
  return SENSITIVE_HEADER_RE.test(key.trim());
}

export function encryptSecret(plain: string): string {
  if (!plain || plain.startsWith(ENC_PREFIX)) return plain;
  const key = deriveKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${ENC_PREFIX}${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSecret(value: string): string {
  if (!value || !value.startsWith(ENC_PREFIX)) return value;
  const parts = value.slice(ENC_PREFIX.length).split(':');
  if (parts.length !== 3) return '';
  try {
    const [ivB64, tagB64, dataB64] = parts;
    const key = deriveKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecretValue(value: string): string {
  if (!value) return '';
  if (value.startsWith('Bearer ') || value.startsWith(`${ENC_PREFIX}`)) {
    const raw = decryptSecret(value);
    if (raw.startsWith('Bearer ')) return `Bearer ${MASKED_SECRET}`;
  }
  return MASKED_SECRET;
}

export function encryptAdapterConfig(next: AdapterConfig, prev?: AdapterConfig): AdapterConfig {
  if (!next.headers) {
    return { ...next };
  }
  const encryptedHeaders: Record<string, string> = {};
  for (const [k, v] of Object.entries(next.headers)) {
    if (typeof v !== 'string') continue;
    if (isSensitiveHeader(k)) {
      if (v.includes('••••') && prev?.headers?.[k]) {
        encryptedHeaders[k] = prev.headers[k];
      } else {
        encryptedHeaders[k] = encryptSecret(v);
      }
    } else {
      encryptedHeaders[k] = v;
    }
  }
  return {
    ...next,
    headers: encryptedHeaders,
  };
}

export function decryptAdapterHeaders(headers?: Record<string, string>): Record<string, string> {
  if (!headers) return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(headers)) {
    result[k] = isSensitiveHeader(k) ? decryptSecret(v) : v;
  }
  return result;
}

export function maskApiKey(apiKey: string): string {
  if (!apiKey || apiKey.length <= 12) return MASKED_SECRET;
  return `${apiKey.slice(0, 8)}${MASKED_SECRET}${apiKey.slice(-4)}`;
}

export function maskWebhookUrl(url: string): string {
  if (!url || url.startsWith('mock://') || url.startsWith('internal://')) return url;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return url;
    }
    const segments = parsed.pathname.split('/').filter(Boolean);
    if (segments.length > 0) {
      segments[segments.length - 1] = MASKED_SECRET;
    }
    return `${parsed.origin}/${segments.join('/')}${parsed.search ? '?••••' : ''}`;
  } catch {
    return MASKED_SECRET;
  }
}

export function sanitizeProjectForApi(
  project: Project,
  options?: { maskProjectKey?: boolean },
): Project {
  const headers = project.adapterConfig?.headers;
  let nextAdapterConfig = project.adapterConfig;
  if (headers) {
    const maskedHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(headers)) {
      maskedHeaders[k] = isSensitiveHeader(k) ? maskSecretValue(v) : v;
    }
    nextAdapterConfig = {
      ...project.adapterConfig,
      headers: maskedHeaders,
    };
  }
  return {
    ...project,
    apiKey: options?.maskProjectKey ? maskApiKey(project.apiKey) : project.apiKey,
    adapterConfig: nextAdapterConfig,
  };
}
