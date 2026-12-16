import { createAudiusGuestSource } from '../audiusGuestSource';
import { registerFoliumWebSource } from './foliumWebSource';

/** Local/isolated browser builds only. This does not add a native source. */
export const audiusGuestPreview = {
    id: 'audius',
    register() {
        registerFoliumWebSource({
            package: {
                manifest: {
                    id: 'audius',
                    name: 'Audius',
                    version: '0.1.0',
                    sources: [{ id: 'audius', name: 'Audius', requires: ['search@1', 'songs@1', 'playback.audio@1'] }],
                },
                locales: {},
            },
            create: () => createAudiusGuestSource(),
        });
    },
};
