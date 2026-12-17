// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { buildLibraryDraftPatch, LocalMetadataDraft } from '@/components/modal/local-metadata/LocalMetadataDraft';

beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

describe('local metadata draft', () => {
    it('imports the selected recording and sends only changed fields, with manual edits taking precedence', async () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        const current = { title: 'Old', artist: 'Old Artist', album: 'Old Album', track: '', disc: '' };
        const apply = vi.fn(async () => {});
        try {
            act(() => root.render(React.createElement(LocalMetadataDraft, { language: 'en', current,
                candidate: { source: 'MusicBrainz', fields: { title: 'Online', artist: 'AC/DC\n김', track: '2' } }, onApply: apply })));
            act(() => [...host.querySelectorAll('button')].find(x => x.textContent?.includes('Import selected'))!.click());
            const title = host.querySelector('input')!;
            act(() => {
                Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(title, 'Manual title');
                title.dispatchEvent(new Event('input', { bubbles: true }));
            });
            await act(async () => [...host.querySelectorAll('button')].find(x => x.textContent === 'Apply to Folia library')!.click());
            expect(apply).toHaveBeenCalledExactlyOnceWith({ title: 'Manual title', artists: ['AC/DC', '김'], trackNumber: 2 });
            expect(buildLibraryDraftPatch(current, {}, { disc: '' })).toEqual({});
        } finally { act(() => root.unmount()); }
    });

    it('explains the desktop ID3 boundary while keeping the Web library editor available', () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        try {
            act(() => root.render(React.createElement(LocalMetadataDraft, {
                language: 'zh-TW',
                current: { title: '曲名', artist: '歌手', album: '專輯', track: '', disc: '' },
                onApply: async () => {},
            })));
            act(() => host.querySelector('button')!.click());
            expect(host.textContent).toContain('套用到 Folia 曲庫');
            expect(host.textContent).toContain('將 ID3 標籤寫回原始 MP3，請使用 Folia 桌面版');
            expect(host.textContent).not.toContain('選擇 MP3 並預覽檔案標籤');
        } finally { act(() => root.unmount()); }
    });

    it('previews valid edits, rejects invalid numbering and resets without mutating library values', async () => {
        const host = document.createElement('div');
        const root = createRoot(host);
        const current = Object.freeze({ title: 'Original', artist: 'Artist', album: 'Album', track: '2', disc: '' });
        const draw = () => act(() => root.render(React.createElement(LocalMetadataDraft, { language: 'zh-TW', current })));
        const edit = (index: number, value: string) => {
            const input = host.querySelectorAll('input')[index];
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
            act(() => input.dispatchEvent(new Event('input', { bubbles: true })));
        };
        try {
            draw();
            expect(host.textContent).toContain('不會儲存到曲庫或寫回音訊檔');
            edit(0, '新曲名');
            edit(2, '2.5');
            expect(host.querySelector('dl')?.textContent).toContain('曲名: 新曲名');
            expect(host.querySelector('[role="status"]')?.textContent).toContain('整數');
            expect(host.querySelectorAll('input')[2].getAttribute('aria-invalid')).toBe('true');
            edit(2, '12');
            expect(host.querySelector('[role="status"]')).toBeNull();
            expect(host.querySelector('dl')?.textContent).toContain('曲序: 12');
            expect(current.title).toBe('Original');
            expect(current.track).toBe('2');
            act(() => host.querySelectorAll('button')[1]!.click());
            expect(host.querySelector('dl')?.textContent).not.toContain('新曲名');
            expect(host.querySelectorAll('button')[1]?.disabled).toBe(true);
        } finally {
            act(() => root.unmount());
        }
    });
});
