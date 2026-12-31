/**
 * Outbound URL security guard protecting against SSRF (especially Aliyun/AWS cloud metadata services)
 * and unsafe non-HTTP protocols (`file://`, `gopher://`, `ftp://`, etc.).
 */

const CLOUD_METADATA_HOSTS = new Set([
  '169.254.169.254', // AWS / Azure / GCP / OpenStack metadata
  '100.100.100.200', // Aliyun ECS / LightHouse metadata
  'metadata.google.internal',
  'metadata.goog',
  'fd00:ec2::254',
]);

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (lower === 'localhost' || lower === '::1' || lower === '0.0.0.0') return true;
  if (lower.endsWith('.local') || lower.endsWith('.internal')) return true;

  // IPv4 private / loopback / link-local ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT / Aliyun metadata range
  }
  return false;
}

export function assertSafeOutboundUrl(
  rawUrl: string,
  options?: { allowMockSchemes?: boolean },
): URL | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error('目标 URL 不能为空');
  }

  // Allow internal virtual schemes only when explicitly permitted
  if (
    options?.allowMockSchemes &&
    (trimmed.startsWith('simulator://') ||
      trimmed.startsWith('mock://') ||
      trimmed.startsWith('internal://'))
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`目标 URL 格式非法：${trimmed.slice(0, 80)}`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`安全拦截：不支持的协议 "${parsed.protocol}"，仅允许 http/https`);
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host) {
    throw new Error('目标 URL 缺少有效主机名');
  }

  // Always block cloud metadata & link-local SSRF targets (including Aliyun 100.100.100.200)
  if (CLOUD_METADATA_HOSTS.has(host) || host.startsWith('169.254.')) {
    throw new Error(`安全拦截 (SSRF)：禁止访问云厂商元数据或链路本地地址 (${host})`);
  }

  // Optional strict private-network block for public-facing production instances
  if (process.env.EVALMESH_BLOCK_PRIVATE_URLS === 'true' && isPrivateOrLoopbackHost(host)) {
    throw new Error(`安全拦截 (SSRF)：生产安全策略禁止请求内网或回环地址 (${host})`);
  }

  return parsed;
}

export function sanitizeDownloadFilename(name: string, fallback = 'export.txt'): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/\.{2,}/g, '.');
  return cleaned.length > 0 ? cleaned.slice(0, 120) : fallback;
}

export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Prevent CSV / Excel formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
