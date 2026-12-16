// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { DevReleaseRow } from '../../../src/components/modal/settings/pages/DevReleaseRow';
import { option } from '../../../src/components/modal/settings/kit';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string, params?: { version: string }) => params ? `${key}:${params.version}` : key }),
}));

it('does not query or open a test build until each corresponding button is clicked', async () => {
    const checkForDevRelease = vi.fn().mockResolvedValue({ status: 'available', version: '0.0.1-dev.1' });
    const openDevRelease = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('electron', { checkForDevRelease, openDevRelease });
    const host = document.createElement('div');
    const root = createRoot(host);
    const def = option({ id: 'updateCheck', titleKey: 'options.updateCheck' }, 'devRelease', 'options.devRelease');
    const button = (text: string) => Array.from(host.querySelectorAll('button')).find(b => b.textContent === text);
    try {
        await act(async () => { root.render(createElement(DevReleaseRow, { option: def })); });
        expect(checkForDevRelease).not.toHaveBeenCalled();
        expect(button('options.devReleaseDownload')).toBeUndefined();
        await act(async () => { button('options.devReleaseCheck')?.click(); });
        expect(checkForDevRelease).toHaveBeenCalledOnce();
        expect(openDevRelease).not.toHaveBeenCalled();
        expect(host.textContent).toContain('options.devReleaseFound:0.0.1-dev.1');
        await act(async () => { button('options.devReleaseDownload')?.click(); });
        expect(openDevRelease).toHaveBeenCalledOnce();
        expect(openDevRelease).toHaveBeenCalledWith('0.0.1-dev.1');
    } finally {
        await act(async () => { root.unmount(); });
        vi.unstubAllGlobals();
    }
});
