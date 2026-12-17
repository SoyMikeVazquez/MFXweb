/**
 * Media & API URL resolution for separating media storage into a Hostinger subdomain.
 * - On localhost/local network dev: uses Vite middleware (/api/* and /imagenes web/*).
 * - In production with VITE_MEDIA_URL: routes gallery, productions, views, uploads,
 *   and /imagenes web/* assets to the dedicated media subdomain (e.g. https://media.maquillajefxmexico.com),
 *   while leaving contact/lead email endpoints on the main domain's /api.php.
 */

export function isLocalHost() {
  if (typeof window === 'undefined') return false;
  return (
    window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1' ||
    window.location.hostname.startsWith('192.168.') ||
    window.location.hostname.startsWith('10.') ||
    window.location.port === '5173'
  );
}

export const MEDIA_BASE_URL = (import.meta.env.VITE_MEDIA_URL || '').replace(/\/+$/, '');

export function getMediaApiUrl(action, localPath, withTimestamp = false) {
  if (isLocalHost()) {
    return withTimestamp ? `${localPath}?t=${Date.now()}` : localPath;
  }
  const base = MEDIA_BASE_URL ? `${MEDIA_BASE_URL}/api.php` : '/api.php';
  const qs = `action=${encodeURIComponent(action)}${withTimestamp ? `&t=${Date.now()}` : ''}`;
  return `${base}?${qs}`;
}

export function resolveMediaAssetUrl(urlOrPath, fallbackPrefix = '/imagenes web/imagenes/') {
  if (!urlOrPath) return '';
  if (/^https?:\/\//i.test(urlOrPath) || urlOrPath.startsWith('data:') || urlOrPath.startsWith('blob:')) {
    return urlOrPath;
  }
  const normalized = urlOrPath.startsWith('/') ? urlOrPath : `${fallbackPrefix}${urlOrPath}`;
  if (isLocalHost() || !MEDIA_BASE_URL) {
    return normalized;
  }
  return `${MEDIA_BASE_URL}${normalized}`;
}
