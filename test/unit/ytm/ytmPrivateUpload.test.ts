import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { YTNodes } from 'youtubei.js';
import { normalizeYtmSong } from '../../../sources/ytm/client/ytmNormalize';

const require = createRequire(import.meta.url);
const { songFromListItem, songFromPrivateAlbumRow } = require('../../../sources/ytm/main/catalog.cjs');

const PRIVATE_VIDEO_KIND = 'MUSIC_VIDEO_TYPE_PRIVATELY_OWNED_TRACK';
const flex = (text: string, endpoint?: object) => ({
    musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text, ...(endpoint ? { navigationEndpoint: endpoint } : {}) }] } },
});
const row = (kind: string, videoId = 'upload00001', watchId = videoId) => new YTNodes.MusicResponsiveListItem({
    playlistItemData: { videoId, playlistSetVideoId: 'fixture-row' },
    flexColumns: [
        flex('Fixture recording', { watchEndpoint: {
            videoId: watchId,
            watchEndpointMusicSupportedConfigs: { watchEndpointMusicConfig: { musicVideoType: kind } },
        } }),
        flex('Fixture artist'),
        flex('Fixture album'),
    ],
    fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '3:04' }] } } }],
});

describe('private uploads in the pinned YouTube Music parser', () => {
    it('recovers the exact watch ID and metadata only on an authenticated list read', () => {
        const entry = row(PRIVATE_VIDEO_KIND);
        expect(entry.id).toBeUndefined();
        expect(songFromListItem(entry)).toBeNull();
        expect(songFromListItem(entry, { allowPrivateUploads: true })).toMatchObject({
            id: 'upload00001', name: 'Fixture recording', durationMs: 184000, privateUpload: true,
            artists: [{ id: '', name: 'Fixture artist' }], album: { id: '', name: 'Fixture album' },
        });
        expect(normalizeYtmSong(songFromListItem(entry, { allowPrivateUploads: true }))).toMatchObject({
            id: 'upload00001', kind: 'private-upload', variant: 'private-upload',
        });
    });

    it('uses a menu ID only when an authenticated album row proves private ownership and the IDs agree', () => {
        const item = row('UNRECOGNIZED');
        const ownership = { menuNavigationItemRenderer: { navigationEndpoint: { confirmDialogEndpoint: { content: {
            confirmDialogRenderer: { confirmButton: { buttonRenderer: { command: {
                musicDeletePrivatelyOwnedEntityCommand: { entityId: 't_po_fixture' },
            } } } },
        } } } } };
        const queue = { menuServiceItemRenderer: { serviceEndpoint: { queueAddEndpoint: { queueTarget: { videoId: 'upload00001' } } } } };
        const raw = (items: unknown[], videoId = 'upload00001') => ({ playlistItemData: { videoId }, menu: { menuRenderer: { items } } });
        const allowed = { allowPrivateUploads: true };
        expect(songFromPrivateAlbumRow(raw([queue]), item, allowed)).toBeNull();
        expect(songFromPrivateAlbumRow(raw([ownership, queue], 'upload00002'), item, allowed)).toBeNull();
        expect(songFromPrivateAlbumRow(raw([ownership, queue]), item, {})).toBeNull();
        expect(songFromPrivateAlbumRow(raw([ownership, queue]), item, allowed)).toMatchObject({ id: 'upload00001', privateUpload: true });
    });

    it('never promotes unknown types and leaves ordinary catalog rows unchanged', () => {
        expect(songFromListItem(row('UNRECOGNIZED', 'upload00001'), { allowPrivateUploads: true })).toBeNull();
        expect(songFromListItem(row(PRIVATE_VIDEO_KIND, 'bad-id'), { allowPrivateUploads: true })).toBeNull();
        const conflicting = row(PRIVATE_VIDEO_KIND, 'upload00001', 'upload00002');
        Object.defineProperty(conflicting, 'id', { value: 'upload00001' });
        expect(songFromListItem(conflicting, { allowPrivateUploads: true })).toBeNull();
        expect(songFromListItem(row('MUSIC_VIDEO_TYPE_ATV', 'catalog0001'))).toMatchObject({ id: 'catalog0001', name: 'Fixture recording' });
        expect(songFromListItem(row('MUSIC_VIDEO_TYPE_ATV', 'catalog0001'))).not.toHaveProperty('privateUpload');
    });
});
