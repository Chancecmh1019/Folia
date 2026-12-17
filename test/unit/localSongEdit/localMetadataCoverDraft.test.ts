// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { LocalMetadataDraft } from '@/components/modal/local-metadata/LocalMetadataDraft';

vi.mock('@/services/localSongCoverSelection', () => ({ validateLocalSongCover: vi.fn() }));
import { validateLocalSongCover } from '@/services/localSongCoverSelection';

it('keeps the latest selected local cover in the draft until Apply, and releases its preview on unmount', async () => {
    (globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const root = createRoot(host);
    const onApply = vi.fn(async () => {});
    const createUrl = vi.fn(() => 'blob:folia-cover-test');
    const revokeUrl = vi.fn();
    const previousCreate = URL.createObjectURL, previousRevoke = URL.revokeObjectURL;
    Object.assign(URL, { createObjectURL: createUrl, revokeObjectURL: revokeUrl });
    const coverA = new File(['A'], 'a.png', { type: 'image/png' });
    const coverB = new File(['B'], 'b.jpg', { type: 'image/jpeg' });
    let prior: (value: Blob) => void = () => {};
    vi.mocked(validateLocalSongCover).mockImplementationOnce(() => new Promise<Blob>(resolve => { prior = resolve; }))
        .mockResolvedValueOnce(coverB);
    const click = async (label: string) => act(async () => {
        [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === label)!.click();
    });
    const choose = async (file: File) => act(async () => {
        const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
        Object.defineProperty(input, 'files', { value: [file], configurable: true });
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    try {
        act(() => root.render(React.createElement(LocalMetadataDraft, {
            current: { title: '曲名', artist: '歌手', album: '專輯', disc: '', track: '' },
            language: 'zh-TW', currentCover: '/existing.png', onApply,
        })));
        await click('編輯曲目資料草稿');
        await choose(coverA);
        await choose(coverB);
        await act(async () => prior(coverA));
        expect(onApply).not.toHaveBeenCalled();
        expect(createUrl).toHaveBeenCalledExactlyOnceWith(coverB);
        expect(host.querySelector('img[alt="裝置上的圖片"]')?.getAttribute('src')).toBe('blob:folia-cover-test');
        expect(host.querySelector('img[src="/existing.png"]')).not.toBeNull();
        await click('套用到 Folia 曲庫');
        expect(onApply).toHaveBeenCalledExactlyOnceWith({ libraryCover: { source: 'local-image', image: coverB } });
    } finally {
        act(() => root.unmount());
        host.remove();
        Object.assign(URL, { createObjectURL: previousCreate, revokeObjectURL: previousRevoke });
    }
    expect(revokeUrl).toHaveBeenCalledExactlyOnceWith('blob:folia-cover-test');
});
