const LOCAL_BACKEND_ORIGIN = 'http://localhost:8081';
const BACKEND_URL_STORAGE_KEY = 'qma_backend_url';

declare global {
  interface Window {
    __QMA_BACKEND_URL__?: string;
  }
}

function normalizePath(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
}

function normalizeOrigin(origin: string | null | undefined): string {
  return String(origin ?? '').trim().replace(/\/+$/, '');
}

function readConfiguredOrigin(): string {
  if (typeof window === 'undefined') {
    return '';
  }

  const runtimeOrigin = normalizeOrigin(window.__QMA_BACKEND_URL__);
  if (runtimeOrigin) {
    return runtimeOrigin;
  }

  try {
    return normalizeOrigin(localStorage.getItem(BACKEND_URL_STORAGE_KEY));
  } catch {
    return '';
  }
}

function shouldUseLocalFallback(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  return (
    window.location.protocol === 'file:' ||
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1'
  );
}

export function buildApiCandidates(path: string): string[] {
  const normalizedPath = normalizePath(path);
  const configuredOrigin = readConfiguredOrigin();

  const candidates = [normalizedPath];
  if (configuredOrigin) {
    candidates.push(`${configuredOrigin}${normalizedPath}`);
  } else if (shouldUseLocalFallback()) {
    candidates.push(`${LOCAL_BACKEND_ORIGIN}${normalizedPath}`);
  }

  return [...new Set(candidates)];
}

export function resolveBackendOrigin(): string {
  const configuredOrigin = readConfiguredOrigin();
  if (configuredOrigin) {
    return configuredOrigin;
  }

  if (shouldUseLocalFallback()) {
    return LOCAL_BACKEND_ORIGIN;
  }

  return '';
}

export function shouldRetryWithFallback(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  if ('name' in error && (error as { name?: unknown }).name === 'TimeoutError') {
    return true;
  }

  if (!('status' in error)) {
    return false;
  }

  const status = (error as { status?: unknown }).status;
  return status === 0 || status === 404 || status === 502 || status === 503 || status === 504;
}

export { LOCAL_BACKEND_ORIGIN };
