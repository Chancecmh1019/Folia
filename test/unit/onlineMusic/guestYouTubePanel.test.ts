// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GuestYouTubePanel } from '@/components/app/search/GuestYouTubePanel';
import { guestYouTubeEmbed, readGuestYouTubeId } from '@/components/app/search/guestYouTubeLinks';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { resolvedLanguage: 'en' } }) }));
const id = 'A1234567890';
const mount = async () => {
    const root = document.createElement('div');
    document.body.append(root);
    const app = createRoot(root);
    await act(async () => app.render(createElement(GuestYouTubePanel, { onClose: () => {} })));
    const submit = async (value: string) => {
        const input = root.querySelector('input')!;
        await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
            input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await act(async () => {
            root.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
        });
    };
    return { root, submit, unmount: async () => { await act(async () => app.unmount()); root.remove(); } };
};
afterEach(() => vi.unstubAllGlobals());

describe('public music panel', () => {
    it('only builds an official frame from a single exact video ID', () => {
        for (const url of [
            `https://music.youtube.com/watch?v=${id}`, `https://youtu.be/${id}`, `https://www.youtube.com/watch?v=${id}&feature=share`,
        ]) expect(readGuestYouTubeId(url)).toBe(id);
        for (const url of [
            `http://youtube.com/watch?v=${id}`, `https://youtube.com.example/watch?v=${id}`,
            `https://youtube.com:8080/watch?v=${id}`, `https://youtube.com/watch?v=${id}&v=${id}`,
            `https://youtu.be/${id}/evil`, `https://test@youtube.com/watch?v=${id}`,
        ]) expect(readGuestYouTubeId(url)).toBeNull();
        expect(guestYouTubeEmbed(id)).toEqual(`https://www.youtube-nocookie.com/embed/${id}`);
    });

    it('searches without user credentials, embeds only when selected, and removes the frame when hidden', async () => {
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        const fetchMock = vi.fn(async () => Response.json({
            items: [{ id, title: 'Public song fixture', channel: 'Uploader', duration: '3:21' }],
        }));
        vi.stubGlobal('fetch', fetchMock);
        const panel = await mount();
        try {
            expect(fetchMock).not.toHaveBeenCalled();
            expect(panel.root.querySelector('iframe')).toBeNull();
            await panel.submit('public music');
            expect(fetchMock).toHaveBeenCalledWith('/api/youtube-guest?q=public%20music', expect.objectContaining({ credentials: 'omit' }));
            expect(panel.root.querySelector('iframe')).toBeNull();
            const row = [...panel.root.querySelectorAll('button')].find(x => x.textContent?.includes('Public song fixture'))!;
            await act(async () => row.click());
            expect(panel.root.querySelector('iframe')?.getAttribute('src')).toBe(guestYouTubeEmbed(id));
            Object.defineProperty(document, 'hidden', { configurable: true, value: true });
            await act(async () => document.dispatchEvent(new Event('visibilitychange')));
            expect(panel.root.querySelector('iframe')).toBeNull();
            Reflect.deleteProperty(document, 'hidden');
        } finally {
            await panel.unmount();
        }
    });
});
