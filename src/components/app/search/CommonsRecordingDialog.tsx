import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createCommonsRecordingResolver, type CommonsRecording } from '../../../services/onlineMusic/web/commonsRecordings';
import ThemedDialog from '../../shared/ThemedDialog';

const resolveRecording = createCommonsRecordingResolver();

type Props = { recording: CommonsRecording; isDaylight: boolean; onClose(): void; onPlay?(): void };

/** Credit and license are always present alongside the only player for this source. */
export default function CommonsRecordingDialog({ recording, isDaylight, onClose, onPlay }: Props) {
    const { t } = useTranslation();
    const [audioUrl, setAudioUrl] = useState<string | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        const abort = new AbortController();
        resolveRecording(recording.id, abort.signal).then(result => {
            if (abort.signal.aborted) return;
            if (result) setAudioUrl(result.audioUrl);
            else setFailed(true);
        }, () => {
            if (!abort.signal.aborted) setFailed(true);
        });
        return () => abort.abort();
    }, [recording.id]);

    return (
        <ThemedDialog isOpen isDaylight={isDaylight} size="m" onClose={onClose}
            title={recording.title} description={t('search.commonsPlayerNote')}>
            <p className="text-sm">{recording.credit}</p>
            <div className="my-3 flex flex-wrap gap-3 text-sm">
                <a className="underline" href={recording.licenseUrl} target="_blank" rel="noopener noreferrer">{recording.license}</a>
                <a className="underline" href={recording.pageUrl} target="_blank" rel="noopener noreferrer">{t('search.openCommonsPage')}</a>
            </div>
            {failed ? <p role="status" className="text-sm">{t('search.commonsUnavailable')}</p> :
                audioUrl ? <audio className="w-full" aria-label={recording.title} controls crossOrigin="anonymous"
                    preload="none" src={audioUrl} onPlay={onPlay} onError={() => setFailed(true)} /> :
                    <p role="status" className="text-sm">{t('search.commonsLoading')}</p>}
        </ThemedDialog>
    );
}
