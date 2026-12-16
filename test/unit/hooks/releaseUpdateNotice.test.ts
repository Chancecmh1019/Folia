// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';
import { useReleaseUpdateNotice } from '../../../src/hooks/useReleaseUpdateNotice';
import { dismissStatusChannel, useStatusMessageStore } from '../../../src/stores/useStatusMessageStore';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const Notice = () => { useReleaseUpdateNotice(true); return null; };

const status = {
    status: 'available',
    updateCheckEnabled: true,
    checkedVia: 'github',
    availableVersion: '0.0.2',
    updateSeen: false,
    autoUpdateSupported: false,
} as const;

describe('startup release notification', () => {
    it.each([false, true])('starts only after a click, with in-app update support %s', async (supported) => {
        const versions = { ...status, autoUpdateSupported: supported };
        const openUpdateReleasePage = vi.fn().mockResolvedValue(true);
        const downloadUpdate = vi.fn().mockResolvedValue(versions);
        const markUpdateSeen = vi.fn().mockResolvedValue(versions);
        const root = createRoot(document.createElement('div'));
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
        vi.stubGlobal('electron', { getUpdateStatus: vi.fn().mockResolvedValue(versions), onUpdateStatusChanged: () => () => {},
            openUpdateReleasePage, downloadUpdate, markUpdateSeen });
        try {
            await act(async () => { root.render(createElement(Notice)); });
            const toast = useStatusMessageStore.getState().entries.find(({ message }) => message.channel === 'release-update');
            expect(toast?.message.actionLabel).toBe(supported ? 'options.downloadUpdate' : 'options.fullInstallerGithub');
            expect(openUpdateReleasePage).not.toHaveBeenCalled();
            expect(downloadUpdate).not.toHaveBeenCalled();
            await act(async () => { toast?.message.onAction?.(); });
            if (supported) {
                expect(downloadUpdate).toHaveBeenCalledOnce();
                expect(openUpdateReleasePage).not.toHaveBeenCalled();
            } else {
                expect(openUpdateReleasePage).toHaveBeenCalledWith('0.0.2');
                expect(downloadUpdate).not.toHaveBeenCalled();
            }
            expect(markUpdateSeen).toHaveBeenCalledWith('0.0.2');
        } finally {
            await act(async () => { root.unmount(); });
            dismissStatusChannel('release-update');
            vi.unstubAllGlobals();
        }
    });
});
