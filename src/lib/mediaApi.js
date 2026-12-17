/**
 * Media & Data URL resolution:
 * - Data/order JSONs (images_canonical.json, productions.json, views.json):
 *   served from local /api/* (public/data/) in dev and from /api.php (out/data/) in production,
 *   so editing order locally and deploying out/ updates production order directly.
 * - Image/video binary files (/imagenes web/*) & uploads:
 *   served from VITE_MEDIA_URL (https://maquillajefxmexico.com/media) so heavy media
 *   stays separate and is never re-uploaded on code deploys.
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

export function shouldUseRemoteMedia() {
  return Boolean(MEDIA_BASE_URL) || !isLocalHost();
}

/**
 * URL for reading/writing order & metadata JSONs (stored in public/data -> out/data).
 */
export function getDataApiUrl(action, localPath, withTimestamp = false) {
  if (isLocalHost()) {
    return withTimestamp ? `${localPath}?t=${Date.now()}` : localPath;
  }
  const qs = `action=${encodeURIComponent(action)}${withTimestamp ? `&t=${Date.now()}` : ''}`;
  return `/api.php?${qs}`;
}

/**
 * URL for uploading binary media files into the media folder/subdomain.
 */
export function getMediaApiUrl(action, localPath, withTimestamp = false) {
  if (!MEDIA_BASE_URL && isLocalHost()) {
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
  const encoded = encodeURI(normalized);
  if (!MEDIA_BASE_URL) {
    return encoded;
  }
  return `${MEDIA_BASE_URL}${encoded}`;
}
