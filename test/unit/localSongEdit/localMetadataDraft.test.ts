// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, expect, it } from 'vitest';
import { LocalMetadataDraft } from '@/components/modal/local-metadata/LocalMetadataDraft';

beforeAll(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

describe('local metadata draft', () => {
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
            edit(3, '2.5');
            expect(host.querySelector('dl')?.textContent).toContain('曲名: 新曲名');
            expect(host.querySelector('[role="status"]')?.textContent).toContain('整數');
            expect(host.querySelectorAll('input')[3].getAttribute('aria-invalid')).toBe('true');
            edit(3, '12');
            expect(host.querySelector('[role="status"]')).toBeNull();
            expect(host.querySelector('dl')?.textContent).toContain('曲序: 12');
            expect(current.title).toBe('Original');
            expect(current.track).toBe('2');
            act(() => host.querySelector('button')!.click());
            expect(host.querySelector('dl')?.textContent).not.toContain('新曲名');
            expect(host.querySelector('button')?.disabled).toBe(true);
        } finally {
            act(() => root.unmount());
        }
    });
});
