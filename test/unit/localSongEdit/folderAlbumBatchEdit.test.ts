// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FolderAlbumBatchEdit } from '@/components/local-library-entity/FolderAlbumBatchEdit';
import { applyAlbumBatch, previewAlbumBatch, undoAlbumBatch } from '@/services/localLibraryAlbumBatch';

import { applyArtistBatch, previewArtistBatch, undoArtistBatch } from '@/services/localLibraryArtistBatch';

vi.mock('@/services/localLibraryArtistBatch', () => ({
    applyArtistBatch: vi.fn(async () => ({ before: [], after: [] })),
    undoArtistBatch: vi.fn(async () => {}),
    previewArtistBatch: vi.fn(async (id: string[], credits: string[]) => ({
        credits, rows: id.map(songId => ({ title: songId, credits: ['原歌手'], before: { songId } })),
    })),
}));

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'zh-TW' } }) }));
vi.mock('@/services/localLibraryAlbumBatch', () => ({
    MAX_ALBUM_BATCH: 100,
    applyAlbumBatch: vi.fn(async () => ({ before: [], after: [] })),
    undoAlbumBatch: vi.fn(async () => {}),
    previewAlbumBatch: vi.fn(async (id: string[], album: string) => ({
        album, rows: id.map(songId => ({ title: songId, album: '原本的專輯', before: { songId } })),
    })),
}));

it('requires a fresh selection preview and supports applying then undoing the reviewed batch', async () => {
    const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    globals.IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChanged = vi.fn(async () => {});
    const onBusy = vi.fn();
    const render = (selectedIds: string[]) => act(() => root.render(React.createElement(FolderAlbumBatchEdit, {
        selectedIds, locked: false, onBusy, onChanged,
    })));
    const button = (prefix: string) => [...host.querySelectorAll('button')].find(x => x.textContent?.startsWith(prefix));
    const click = async (prefix: string) => act(async () => button(prefix)!.click());
    try {
        render(['第一首', '第二首']);
        await click('批次編輯中繼資料');
        const input = host.querySelector('input')!;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, '收藏專輯');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click('檢視變更');
        expect(host.textContent).toContain('第二首: 原本的專輯 → 收藏專輯');
        expect(applyAlbumBatch).not.toHaveBeenCalled();
        render(['第一首']);
        expect(button('套用到 Folia 曲庫')).toBeUndefined();
        await click('檢視變更');
        expect(previewAlbumBatch).toHaveBeenLastCalledWith(['第一首'], '收藏專輯');
        await click('套用到 Folia 曲庫');
        expect(applyAlbumBatch).toHaveBeenCalledOnce();
        await click('復原上次批次編輯');
        expect(undoAlbumBatch).toHaveBeenCalledOnce();
        expect(onChanged).toHaveBeenCalledTimes(2);
    } finally { act(() => root.unmount()); host.remove(); }
});

it('reviews ordered artist credits, invalidates an edited preview, and undoes the matching write', async () => {
    const globals = globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean };
    globals.IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onChanged = vi.fn(async () => {});
    const button = (prefix: string) => [...host.querySelectorAll('button')].find(x => x.textContent?.startsWith(prefix));
    const click = async (prefix: string) => act(async () => button(prefix)!.click());
    const fill = (index: number, text: string) => act(() => {
        const input = host.querySelectorAll('input')[index];
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, text);
        input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    try {
        act(() => root.render(React.createElement(FolderAlbumBatchEdit, {
            selectedIds: ['第一首', '第二首'], locked: false, onBusy: vi.fn(), onChanged,
        })));
        await click('批次編輯中繼資料');
        act(() => {
            const select = host.querySelector('select')!;
            select.value = 'artist';
            select.dispatchEvent(new Event('change', { bubbles: true }));
        });
        fill(0, '日本語、合作');
        await click('新增署名');
        fill(1, '한국어, Ensemble');
        await click('檢視變更');
        expect(host.textContent).toContain('第二首: 原歌手 → 日本語、合作 · 한국어, Ensemble');
        expect(previewArtistBatch).toHaveBeenLastCalledWith(['第一首', '第二首'], ['日本語、合作', '한국어, Ensemble']);
        expect(applyArtistBatch).not.toHaveBeenCalled();
        fill(1, '另名');
        expect(button('套用到 Folia 曲庫')).toBeUndefined();
        await click('檢視變更');
        await click('套用到 Folia 曲庫');
        expect(applyArtistBatch).toHaveBeenCalledOnce();
        await click('復原上次批次編輯');
        expect(undoArtistBatch).toHaveBeenCalledOnce();
        expect(onChanged).toHaveBeenCalledTimes(2);
    } finally { act(() => root.unmount()); host.remove(); }
});
