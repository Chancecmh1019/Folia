// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FolderAlbumBatchEdit } from '@/components/local-library-entity/FolderAlbumBatchEdit';
import { appDatabase } from '@/services/appDatabase';
import type { LocalSong } from '@/types';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'zh-TW' } }) }));

const song = (id: string, trackNumber: number, discNumber = 1): LocalSong => ({
    id, title: id, titleOrigin: 'import', fileName: id + '.mp3', filePath: id + '.mp3',
    addedAt: 1, duration: 2000, fileSize: 10, mimeType: 'audio/mpeg', trackNumber, discNumber,
    importedMetadata: { title: id, titleSource: 'filename', artistNames: [], albumName: 'Album' },
});

it('renumbers displayed same-disc tracks only after reviewing, then restores their values', async () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChanged = vi.fn(async () => {});
    const render = (selectedIds: string[]) => act(() => root.render(React.createElement(FolderAlbumBatchEdit, {
        selectedIds, locked: false, onBusy: vi.fn(), onChanged,
    })));
    const button = (prefix: string) => [...host.querySelectorAll('button')].find(node => node.textContent?.startsWith(prefix));
    const click = async (prefix: string) => {
        await act(async () => button(prefix)!.click());
        for (let attempt = 0; button('檢視變更')?.disabled && attempt < 50; attempt++) {
            await act(async () => new Promise(resolve => setTimeout(resolve, 5)));
        }
    };
    const read = async () => (await appDatabase.local_music.toArray()).map(track => track.trackNumber);
    const fill = (value: string) => act(() => {
        const input = host.querySelector('input')!;
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    try {
        await appDatabase.local_music.bulkAdd([song('a', 8), song('b', 11), song('c', 4, 2)]);
        render(['b', 'c']);
        await click('批次編輯中繼資料');
        act(() => {
            const select = host.querySelector('select')!;
            select.value = 'number';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        await click('檢視變更');
        expect(host.querySelector('[role="alert"]')?.textContent).toContain('同一張碟');
        expect(button('套用到 Folia 曲庫')).toBeUndefined();
        render(['b', 'a']);
        fill('5');
        await click('檢視變更');
        expect(host.textContent).toContain('b: 11 → 5');
        expect(host.textContent).toContain('a: 8 → 6');
        expect(await read()).toEqual([8, 11, 4]);
        fill('6');
        expect(button('套用到 Folia 曲庫')).toBeUndefined();
        await click('檢視變更');
        await click('套用到 Folia 曲庫');
        expect(await read()).toEqual([7, 6, 4]);
        await click('檢視變更');
        expect(button('套用到 Folia 曲庫')).toBeUndefined();
        await click('復原上次批次編輯');
        expect(await read()).toEqual([8, 11, 4]);
        expect(onChanged).toHaveBeenCalledTimes(2);
    } finally { act(() => root.unmount()); host.remove(); await appDatabase.delete(); }
});
