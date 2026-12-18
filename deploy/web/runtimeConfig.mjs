import { parseKugouCatalogOrigin } from '../../api/kugou-catalog.js';

const safeHeaders = {
  'Content-Type': 'application/javascript; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
};

/**
 * Only booleans and a literal same-origin route may cross this boundary.
 * @param {{
 *   env: Partial<Record<'FOLIA_KUGOU_GUEST_CATALOG' | 'FOLIA_KUGOU_CATALOG_ORIGIN' | 'FOLIA_HEARTHIS_GUEST' | 'FOLIA_COMMONS_RECORDINGS_GUEST', string>>,
 *   appleMusic?: boolean,
 *   managedQq?: boolean,
 *   qqPlaybackLoginConfigured?: boolean,
 * }} options
 */
export function webRuntimeConfigResponse({
  env, appleMusic = false, managedQq = false, qqPlaybackLoginConfigured,
}) {
  const flag = env.FOLIA_KUGOU_GUEST_CATALOG;
  const config = { qqGuestCatalogOnly: managedQq, appleMusicWeb: appleMusic === true,
    ...(managedQq && typeof qqPlaybackLoginConfigured === 'boolean' ? { qqPlaybackLoginConfigured } : {}),
    hearthisGuest: env.FOLIA_HEARTHIS_GUEST === 'true',
    commonsRecordingsGuest: env.FOLIA_COMMONS_RECORDINGS_GUEST === 'true',
    ...(flag === undefined ? {} : { kugouGuestCatalog: flag === 'true' && !!parseKugouCatalogOrigin(env.FOLIA_KUGOU_CATALOG_ORIGIN) }),
  };
  const qq = managedQq ? '{...previous.musicApiBases, qq: "/api/qq"}' : 'previous.musicApiBases';
  return new Response('{const previous = window.__FOLIA_RUNTIME_CONFIG__ || {}; ' +
    `window.__FOLIA_RUNTIME_CONFIG__ = {...previous, ...${JSON.stringify(config)}, musicApiBases: ${qq}};}\n`,
  { headers: safeHeaders });
}
