import { createGuestCatalogTransport, guestCatalogIsReady, GUEST_CATALOG_ID, GUEST_CATALOG_PREVIEW } from './guestCatalogTransport';
import { registerFoliumWebSource } from './foliumWebSource';

export async function registerGuestCatalogSource(): Promise<boolean> {
    if (typeof window === 'undefined' || ![
        GUEST_CATALOG_PREVIEW,
        'https://engineering-ytmusic-api-isol.folia-one.pages.dev',
    ].includes(window.location.origin)) return false;
    const fetcher = window.fetch.bind(window);
    if (!await guestCatalogIsReady(fetcher)) return false;
    const name = 'Folia 訪客曲庫';
    try {
        registerFoliumWebSource({
            package: { manifest: { id: GUEST_CATALOG_ID, name, version: '1.0.0',
                sources: [{ id: GUEST_CATALOG_ID, name, requires: ['search@1', 'songs@1', 'playback.audio@1', 'lyrics@1'] }] }, locales: {} },
            create: ({ error }) => createGuestCatalogTransport(fetcher, error),
        });
        return true;
    } catch (error) {
        console.error('[Folia guest catalog] Could not register source', error);
        return false;
    }
}
