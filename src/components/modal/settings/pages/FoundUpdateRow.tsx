import React from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Progress, Reveal, Row } from '../kit';
import { useSettingsPage } from './settingsPageContext';

// src/components/modal/settings/pages/FoundUpdateRow.tsx
// The row a found update gets, on the 通用 page and on the Help page: the new version, the list of
// places to download it from (pages outside the app, with notes under the list), and what the app
// itself can do with it: download it, show how far the download has come, restart to install. It
// unfolds once the update check has found a version.

type FoundUpdateRowProps = {
    /** Under the row above it: indented. */
    sub?: boolean;
};

export const FoundUpdateRow: React.FC<FoundUpdateRowProps> = ({ sub }) => {
    const { t } = useTranslation();
    const update = useSettingsPage().viewProps.desktop.model;
    const { electronSettings, updateStatus } = update;
    const version = updateStatus?.availableVersion;
    const autoUpdateSupported = Boolean(updateStatus?.autoUpdateSupported);
    const isDownloading = updateStatus?.status === 'downloading';
    const isDownloaded = updateStatus?.status === 'downloaded';
    // The updater gives no usable percent while it does not know the size.
    const reported = updateStatus?.downloadProgress?.percent;
    const percent = typeof reported === 'number' && Number.isFinite(reported) ? reported : 0;
    // The updater first tries only the changed blocks and, when that fails, starts over with the whole
    // installer: the label says which, so the second pass does not look like the first starting over.
    const downloadMode = updateStatus?.downloadProgress?.mode;
    const progressKey = updateStatus?.downloadProgress?.fallback
        ? 'options.downloadingFullFallbackProgress'
        : downloadMode === 'differential'
            ? 'options.downloadingDifferentialProgress'
            : 'options.downloadingProgress';

    return (
        <Reveal when={Boolean(version)}>
            <Row sub={sub} notice={t('options.newVersionFound', { version: version ?? '' })}>
                <Button onClick={() => void window.electron?.openUpdateReleasePage(version)}>
                    {t(autoUpdateSupported ? 'options.githubRelease' : 'options.fullInstallerGithub')}
                </Button>
                {autoUpdateSupported && isDownloading && (
                    <Progress value={percent / 100}>
                        {t(progressKey, { percent: Math.round(percent) })}
                    </Progress>
                )}
                {autoUpdateSupported && !electronSettings.ENABLE_AUTO_UPDATE && !isDownloading && !isDownloaded && (
                    <Button variant="primary" onClick={() => void update.onDownloadUpdate()} disabled={!update.canDownloadUpdate}>
                        {t('options.downloadUpdate')}
                    </Button>
                )}
                {autoUpdateSupported && isDownloaded && (
                    <Button variant="primary" onClick={() => void update.onInstallUpdate()}>{t('options.restartToInstallUpdate')}</Button>
                )}
            </Row>
        </Reveal>
    );
};

export default FoundUpdateRow;
