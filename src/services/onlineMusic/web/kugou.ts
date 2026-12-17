import md5 from 'blueimp-md5';
import source from 'virtual:folia-source/kugou';
import { COVER_HOSTS, createSource } from '../../../../sources/kugou/core';
import { lyricProxyWebUrl } from '../../lyricProxy';
import { registerFoliumWebSource } from './foliumWebSource';
import { resolveBundledGuestCatalog, resolveBundledWebApiBase } from './bundledWebApiBase';

// src/services/onlineMusic/web/kugou.ts
// The web build's source of this platform (web/index.ts): the core's createSource with the web's pieces, registered
// through the adapter like the desktop's mod (foliumWebSource.ts). Requests go to the platform's API deployment at the
// address configured for it (none: the source is listed as not configured), the anonymous search, the legacy play-info
// endpoint and the covers through the lyric proxy (the platform's hosts send no CORS headers).

// The configured address. Unit tests set it on process.env (Vite's own env is fixed when a test file loads).
const getWebApiBase = (): string => resolveBundledWebApiBase(
    typeof window === 'undefined' ? undefined : window.__FOLIA_RUNTIME_CONFIG__?.musicApiBases?.kugou,
    (import.meta.env.MODE !== 'test' ? import.meta.env.VITE_KUGOU_API_BASE : undefined)
        ?? (typeof process !== 'undefined' ? process.env.VITE_KUGOU_API_BASE : undefined),
    typeof window === 'undefined' ? undefined : window.location?.protocol,
);

/** Registers the source on the web; hands back its host ids. */
export const registerWebSource = (): string[] => registerFoliumWebSource({
    package: source,
    create: env => createSource({ ...env, web: { apiBase: getWebApiBase(), guestCatalog: resolveBundledGuestCatalog(
        typeof window === 'undefined' ? undefined : window.__FOLIA_RUNTIME_CONFIG__?.kugouGuestCatalog,
        import.meta.env.VITE_KUGOU_GUEST_CATALOG,
    ), md5: text => md5(text), relayUrl: lyricProxyWebUrl } }),
    proxiedCoverHosts: COVER_HOSTS,
});
