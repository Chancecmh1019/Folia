// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

// test/unit/player-panel/playerPanelLikedState.test.ts
// 播放器面板紅心的響應性。App 把 isFoliaSongLiked 經 useStableActionSurface 交給面板，
// 身份永久不變，所以任何以它為依賴的 memo 都會永遠停在第一幀的答案。

vi.hoisted(() => {
    // jsdom 環境下 node 自帶的 localStorage 佔位沒有 getItem，i18n 初始化會直接拋。
    const entries = new Map<string, string>();
    Object.defineProperty(globalThis, 'localStorage', {
        value: {
            getItem: (key: string) => (entries.has(key) ? entries.get(key)! : null),
            setItem: (key: string, value: string) => { entries.set(key, String(value)); },
            removeItem: (key: string) => { entries.delete(key); },
            clear: () => { entries.clear(); },
            key: (index: number) => Array.from(entries.keys())[index] ?? null,
            get length() { return entries.size; },
        },
        configurable: true,
        writable: true,
    });
});

import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { usePlayerPanelModel } from '@/components/app/player-panel/usePlayerPanelModel';
import { useStableActionSurface } from '@/hooks/useStableCallbacks';
import { omni } from '@/services/onlineMusic/omni';
import { registerOnlineMusicProvider, unregisterOnlineMusicProvider } from '@/services/onlineMusic/providerRegistry';
import { useOnlineProviderAccountStore } from '@/stores/useOnlineProviderAccountStore';
import { usePlaybackStore } from '@/stores/usePlaybackStore';
import type { SongResult } from '@/types';

// 必須是常量：App 傳進來的是穩定的 Set，每幀新建會讓 memo 無條件重算，掩蓋問題。
const emptyLocalLibraryCatalog = { entities: [], assignments: [] };

const localSong = {
    id: 'local-song-1',
    name: 'Song 1',
    isLocal: true,
    localRef: { songId: 'local-song-1' },
    artists: [],
} as unknown as SongResult;

describe('player panel liked state', () => {
    it('follows the local favorite set even though isFoliaSongLiked keeps one identity', async () => {
        (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        usePlaybackStore.setState({ currentSong: localSong } as never);

        const likedStates: boolean[] = [];
        const likedCheckers = new Set<unknown>();
        let setFavoriteSongIds: (songIds: string[]) => void = () => {};

        const Probe: React.FC = () => {
            const [favoriteSongIds, setSongIds] = useState<string[]>([]);
            setFavoriteSongIds = setSongIds;
            // App 的真實形態：收藏資料每次變化都會換新閉包，但交出去的函式身份是永久的。
            const surface = useStableActionSurface({
                isFoliaSongLiked: (song: SongResult | null) => Boolean(
                    song && favoriteSongIds.includes((song as { localRef?: { songId?: string } }).localRef?.songId || ''),
                ),
            });
            likedCheckers.add(surface.isFoliaSongLiked);
            const model = usePlayerPanelModel({
                isFoliaSongLiked: surface.isFoliaSongLiked,
                shouldHidePlayerRightPanelButton: false,
                localSongs: [],
                localLibraryCatalog: emptyLocalLibraryCatalog,
                navigateToCollection: () => {},
                currentSong: localSong,
                playQueue: [],
            } as never);
            likedStates.push(model.panelProps.playback.isLiked);
            return null;
        };

        const root = createRoot(document.createElement('div'));
        await act(async () => { root.render(React.createElement(Probe)); });
        expect(likedStates.at(-1)).toBe(false);

        await act(async () => { setFavoriteSongIds(['local-song-1']); });

        expect(likedCheckers.size).toBe(1);
        expect(likedStates.at(-1)).toBe(true);
        await act(async () => { root.unmount(); });
    });

    it('follows a press on an online song at once, and goes back when its request fails', async () => {
        (globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
        vi.spyOn(console, 'log').mockImplementation(() => {});
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        const providerId = 'panel-like-press-test';
        const onlineSong = {
            id: 'song-1',
            name: 'Song 1',
            artists: [],
            album: { id: '', name: '' },
            durationMs: 1,
            sourceRef: { kind: 'online', providerId, mediaId: 'song-1' },
        } as unknown as SongResult;
        // The provider answers when the test says so.
        let refuse: (error: unknown) => void = () => {};
        registerOnlineMusicProvider({
            id: providerId,
            displayName: providerId,
            capabilities: { mutations: true, likes: true },
            normalizeSong: () => onlineSong,
            mutations: { likeSong: () => new Promise<void>((_take, reject) => { refuse = reject; }) },
        } as never);
        // The account is there before the press, so the press changes nothing but what is wanted.
        useOnlineProviderAccountStore.getState().updateAccount(providerId, { likedSongIds: [] });
        usePlaybackStore.setState({ currentSong: onlineSong } as never);

        const likedStates: boolean[] = [];
        const Probe: React.FC = () => {
            const model = usePlayerPanelModel({
                isFoliaSongLiked: () => false,
                shouldHidePlayerRightPanelButton: false,
                localSongs: [],
                localLibraryCatalog: emptyLocalLibraryCatalog,
                navigateToCollection: () => {},
                currentSong: onlineSong,
                playQueue: [],
            } as never);
            likedStates.push(model.panelProps.playback.isLiked);
            return null;
        };

        const root = createRoot(document.createElement('div'));
        await act(async () => { root.render(React.createElement(Probe)); });
        expect(likedStates.at(-1)).toBe(false);

        let settled: Promise<unknown> = Promise.resolve();
        await act(async () => { settled = omni.pressSongLike(onlineSong).settled; });
        // The provider has not answered yet.
        expect(likedStates.at(-1)).toBe(true);

        await act(async () => {
            refuse(new Error('offline'));
            await settled;
        });
        expect(likedStates.at(-1)).toBe(false);

        await act(async () => { root.unmount(); });
        unregisterOnlineMusicProvider(providerId);
    });
});
