import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { TFunction } from 'i18next';
import { openUploadPlayer } from '../../services/onlineMusic/ytmUploadPage';
import { opensThroughDesktopApp } from '../../utils/system/outsideLink';

export function YtmUploadPageAction({ url, t }: { url: string; t: TFunction }) {
    const [failed, setFailed] = React.useState(false);
    return (
        <span className="flex shrink-0 flex-col items-end gap-1">
            <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                title={t('status.openYtmUpload')}
                aria-label={t('status.openYtmUpload')}
                onKeyDown={event => event.stopPropagation()}
                onClick={event => {
                    event.stopPropagation();
                    if (!opensThroughDesktopApp()) return;
                    event.preventDefault();
                    setFailed(false);
                    void openUploadPlayer(url).catch(() => setFailed(true));
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded px-1 py-1 text-xs underline focus-visible:outline"
            >
                <ExternalLink size={13} aria-hidden="true" />
                <span>YouTube Music</span>
            </a>
            {failed && <span role="status" className="text-xs">{t('status.openYtmUploadFailed')}</span>}
        </span>
    );
}
