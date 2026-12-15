// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import type { LocalSong } from '@/types';
import { LocalLyricDraft } from '@/components/modal/local-metadata/LocalLyricDraft';
import { applyLocalLyricDraft, undoLocalLyricDraft } from '@/services/localLibraryLyricDraft';

vi.mock('@/services/localLibraryLyricDraft', async importOriginal => {
    const actual = await importOriginal<typeof import('@/services/localLibraryLyricDraft')>();
    return { ...actual, applyLocalLyricDraft: vi.fn(async (id: string, value: string) => ({
        id, before: {}, after: { localLyricsContent: value, lyricsSource: 'local' },
    })), undoLocalLyricDraft: vi.fn(async () => {}) };
});

it('copies timed embedded original as an editable draft and requires a separate apply action', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.append(host);
    const root = createRoot(host);
    const song = {
        id: 'lyric', hasEmbeddedLyrics: true, embeddedLyricsContent: '[00:01.250]原文',
        hasEmbeddedTranslationLyrics: true, embeddedTranslationLyricsContent: '[00:01.250]Translation',
    } as LocalSong;
    const onChanged = vi.fn(async () => {});
    const click = async (label: string) => act(async () => {
        [...host.querySelectorAll('button')].find(el => el.textContent === label)!.click();
    });
    try {
        act(() => root.render(React.createElement(LocalLyricDraft, { song, language: 'zh-TW', onChanged })));
        expect(host.textContent).toContain('Translation');
        await click('複製到逐行歌詞草稿');
        expect(host.querySelector('textarea')?.value).toBe('[00:01.250]原文');
        expect(applyLocalLyricDraft).not.toHaveBeenCalled();
        const input = host.querySelector('textarea')!;
        act(() => {
            Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, '[00:01.250]修改');
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await click('在 Folia 使用這份 LRC');
        expect(applyLocalLyricDraft).toHaveBeenCalledWith('lyric', '[00:01.250]修改', expect.any(Object));
        await click('復原歌詞編輯');
        expect(undoLocalLyricDraft).toHaveBeenCalledOnce();
        expect(onChanged).toHaveBeenCalledTimes(2);
    } finally { act(() => root.unmount()); host.remove(); }
});
