import { parseKugouCatalogOrigin } from '../../api/kugou-catalog.js';

const safeHeaders = {
  'Content-Type': 'application/javascript; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

/** Only expose an explicitly enabled, public QA API origin (never credentials or paths). */
function parseYtMusicLabOrigin(value) {
  if (typeof value !== 'string' || value.length > 500) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' ||
      url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

/**
 * Only booleans and a literal same-origin route may cross this boundary.
 * @param {{
 *   env: Partial<Record<'FOLIA_KUGOU_GUEST_CATALOG' | 'FOLIA_KUGOU_CATALOG_ORIGIN' | 'FOLIA_HEARTHIS_GUEST' | 'FOLIA_COMMONS_RECORDINGS_GUEST' | 'FOLIA_YTMUSIC_API_LAB' | 'FOLIA_YTMUSIC_API_BASE', string>>,
 *   managedQq?: boolean,
 *   qqPlaybackLoginConfigured?: boolean,
 * }} options
 */
export function webRuntimeConfigResponse({
  env, managedQq = false, qqPlaybackLoginConfigured,
}) {
  const flag = env.FOLIA_KUGOU_GUEST_CATALOG;
  const ytLabOrigin = env.FOLIA_YTMUSIC_API_LAB === 'true' ? parseYtMusicLabOrigin(env.FOLIA_YTMUSIC_API_BASE) : null;
  const config = { qqGuestCatalogOnly: managedQq,
    ...(managedQq && typeof qqPlaybackLoginConfigured === 'boolean' ? { qqPlaybackLoginConfigured } : {}),
    hearthisGuest: env.FOLIA_HEARTHIS_GUEST === 'true',
    commonsRecordingsGuest: env.FOLIA_COMMONS_RECORDINGS_GUEST === 'true',
    // Unset means no operator override: do not disable the isolated preview's verified backend.
    ...(env.FOLIA_YTMUSIC_API_LAB === undefined ? {} : { ytMusicApiLab: !!ytLabOrigin }),
    ...(ytLabOrigin ? { ytMusicApiBase: ytLabOrigin } : {}),
    ...(flag === undefined ? {} : { kugouGuestCatalog: flag === 'true' && !!parseKugouCatalogOrigin(env.FOLIA_KUGOU_CATALOG_ORIGIN) }),
  };
  const qq = managedQq ? '{...previous.musicApiBases, qq: "/api/qq"}' : 'previous.musicApiBases';
  return new Response('{const previous = window.__FOLIA_RUNTIME_CONFIG__ || {}; ' +
    `window.__FOLIA_RUNTIME_CONFIG__ = {...previous, ...${JSON.stringify(config)}, musicApiBases: ${qq}};}\n`,
  { headers: safeHeaders });
}
