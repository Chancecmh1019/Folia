// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { SongResult } from '@/types';
import { getYtmUploadPageUrl } from '@/services/onlineMusic/ytmUploadPage';
import { TrackListItem } from '@/components/shared/SidePanelList';

const env = vi.hoisted(() => ({
    page: vi.fn(),
    open: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@/services/onlineMusic/songMetadata', () => ({
    getProviderSongPageUrl: env.page,
    getSongCoverUrl: () => '',
    getSongArtistLabel: () => 'Artist',
}));
vi.mock('@/utils/system/outsideLink', () => ({
    openOutsideLink: env.open,
    opensThroughDesktopApp: () => true,
}));
vi.mock('react-i18next', async importOriginal => ({ ...await importOriginal<typeof import('react-i18next')>(), useTranslation: () => ({ t: (key: string) => key }) }));

const id = 'upload00001';
const official = `https://music.youtube.com/watch?v=${id}`;
const upload = {
    id, name: 'Private upload', artists: [], album: { id: '', name: '' }, durationMs: 1000,
    itemKind: 'private-upload', sourceRef: { kind: 'online', providerId: 'ytm', mediaId: id },
} satisfies SongResult;

beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

describe('YouTube Music private uploads', () => {
    it('only accepts a provider-issued official watch URL for the exact upload identity', () => {
        env.page.mockReturnValue(official);
        expect(getYtmUploadPageUrl(upload)).toBe(official);
        expect(getYtmUploadPageUrl({ ...upload, itemKind: undefined })).toBeNull();
        expect(getYtmUploadPageUrl({ ...upload, sourceRef: { ...upload.sourceRef, mediaId: 'catalog0001' } })).toBeNull();
        expect(getYtmUploadPageUrl({ ...upload, sourceRef: { ...upload.sourceRef, providerId: 'qq' } })).toBeNull();
        for (const unsafe of [official + '&next=other', official.replace('youtube.com', 'youtube.example'), official.replace(id, 'catalog0001')]) {
            env.page.mockReturnValueOnce(unsafe);
            expect(getYtmUploadPageUrl(upload)).toBeNull();
        }
    });

    it('offers no external action on uploads and plays available tracks in Folia', async () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        const play = vi.fn();
        const queue = vi.fn();
        env.open.mockClear();
        try {
            act(() => root.render(React.createElement(TrackListItem, { track: upload, index: 0, style: {}, onPlay: play, onAddToQueue: queue, isUnavailable: true })));
            expect(env.open).not.toHaveBeenCalled();
            expect(host.querySelector('button')).toBeNull();
            expect(host.querySelector('a')).toBeNull();
            expect(host.textContent).not.toContain('YouTube Music');
            expect(play).not.toHaveBeenCalled();
            act(() => root.render(React.createElement(TrackListItem, { track: upload, index: 0, style: {}, onPlay: play, onAddToQueue: queue })));
            act(() => host.querySelector<HTMLElement>('.cursor-pointer')!.click());
            expect(play).toHaveBeenCalledOnce();
            expect(env.open).not.toHaveBeenCalled();
            play.mockClear();
            act(() => root.render(React.createElement(TrackListItem, { track: { ...upload, itemKind: undefined }, index: 0, style: {}, onPlay: play, onAddToQueue: queue })));
            expect(host.querySelector('a')).toBeNull();
            act(() => host.querySelector<HTMLElement>('.cursor-pointer')!.click());
            expect(play).toHaveBeenCalledOnce();
        } finally {
            act(() => root.unmount());
        }
    });
});
