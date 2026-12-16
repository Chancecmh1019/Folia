import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { dismissStatusChannel, setStatusMessage } from '../stores/useStatusMessageStore';
import { useDesktopUpdateStatus } from './useUpdateIndicator';

export function useReleaseUpdateNotice(visible: boolean) {
    const { t } = useTranslation();
    const status = useDesktopUpdateStatus();
    const shownVersion = useRef<string | null>(null);

    useEffect(() => {
        const api = window.electron;
        const version = status?.availableVersion;
        if (!api || !visible || !status?.updateCheckEnabled || status.updateSeen || !version) {
            dismissStatusChannel('release-update');
            return;
        }
        if (status.status !== 'available' || shownVersion.current === version) return;
        shownVersion.current = version;
        const downloadInApp = status.autoUpdateSupported && status.checkedVia === 'github';
        const dismiss = () => {
            dismissStatusChannel('release-update');
            void api.markUpdateSeen(version).catch(() => {});
        };
        setStatusMessage({
            channel: 'release-update',
            type: 'info',
            text: t('options.newVersionFound', { version }),
            actionLabel: t(downloadInApp ? 'options.downloadUpdate' : 'options.fullInstallerGithub'),
            cancelLabel: t('ui.close'),
            onCancel: dismiss,
            onAction: () => {
                const action = downloadInApp ? api.downloadUpdate() : api.openUpdateReleasePage(version);
                void action.then(dismiss, () => {});
            },
            durationMs: 15000,
        });
    }, [status, t, visible]);
}
