import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createAppleMusicWebClient, type AppleMusicCatalogSong } from '../../../services/onlineMusic/web/appleMusicKit';
import ThemedDialog from '../../shared/ThemedDialog';

type Client = ReturnType<typeof createAppleMusicWebClient>;
type Props = { query: string; isDaylight: boolean; onClose(): void; onPlay?(): void };
const button = 'search-flat-button rounded px-3 py-2 text-sm disabled:opacity-50';
const format = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

/** Apple controls are isolated from cross-source queues, lyrics, audio extraction and visualizers. */
export default function AppleMusicSearchDialog({ query, isDaylight, onClose, onPlay }: Props) {
    const { t } = useTranslation();
    const [client] = useState<Client>(() => createAppleMusicWebClient({ version: __APP_VERSION__ }));
    const [term, setTerm] = useState(query);
    const [storefront, setStorefront] = useState('');
    const [connected, setConnected] = useState(false);
    const [ready, setReady] = useState(false);
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState('');
    const [rows, setRows] = useState<AppleMusicCatalogSong[]>([]);
    const [chosen, setChosen] = useState<AppleMusicCatalogSong | null>(null);
    const [status, setStatus] = useState<ReturnType<Client['playback']['status']>>(null);
    const search = useRef<AbortController | null>(null);
    const live = useRef(false);
    const operation = useRef(false);

    useEffect(() => {
        live.current = true;
        let active = true;
        void client.prepareAuthorization().then(() => {
            if (!active) return;
            setStorefront(client.storefront() ?? '');
            setConnected(client.isAuthorized());
            setReady(true);
        }, () => { if (active) setNotice('unavailable'); });
        return () => {
            active = false;
            live.current = false;
            search.current?.abort();
            void client.playback.stop().catch(() => {});
        };
    }, [client]);

    useEffect(() => {
        if (!chosen) return;
        const read = () => {
            const next = client.playback.status();
            if (next?.partial) {
                void client.playback.stop().catch(() => {});
                setChosen(null);
                setStatus(null);
                setNotice('unplayable');
                return;
            }
            setStatus(next);
        };
        read();
        const timer = window.setInterval(read, 400);
        return () => window.clearInterval(timer);
    }, [chosen, client]);

    const runSearch = async (region: string) => {
        if (!term.trim() || !region) return;
        search.current?.abort();
        const controller = new AbortController();
        search.current = controller;
        setRows([]);
        setNotice('searching');
        try {
            const results = await client.searchSongs(term, region, controller.signal);
            if (controller.signal.aborted) return;
            setRows(results);
            setNotice(results.length ? '' : 'empty');
        } catch {
            if (!controller.signal.aborted) setNotice('unavailable');
        }
    };
    const run = async (action: () => Promise<void>, error: string) => {
        if (operation.current) return;
        operation.current = true;
        setBusy(true);
        setNotice('');
        try { await action(); }
        catch { if (live.current) setNotice(error); }
        finally { operation.current = false; if (live.current) setBusy(false); }
    };

    const duration = status?.mediaId === chosen?.id ? (status?.durationMs ?? 0) : 0;
    const position = status?.positionMs ?? 0;
    const canSeek = duration > 0 && !status?.ended;
    return (
        <ThemedDialog isOpen isDaylight={isDaylight} size="m" onClose={onClose}
            title="Apple Music" description={t('search.appleMusicWeb.note')}>
            <div className="mb-3 flex flex-wrap items-center gap-2">
                {connected
                    ? <button className={button} disabled={busy} onClick={() => void run(async () => {
                        search.current?.abort();
                        await client.disconnect();
                        if (!live.current) return;
                        setConnected(false); setRows([]); setChosen(null); setStatus(null); setStorefront('');
                    }, 'unavailable')}>{t('search.appleMusicWeb.disconnect')}</button>
                    : <button className={button} disabled={!ready || busy} onClick={() => void run(async () => {
                        // Called synchronously from this click so the SDK retains the user gesture.
                        await client.authorizeFromUserGesture();
                        if (!live.current) return;
                        const region = client.storefront() ?? '';
                        setConnected(true); setStorefront(region);
                        if (region) void runSearch(region);
                    }, 'unavailable')}>{t('search.appleMusicWeb.connect')}</button>}
                {storefront && <span className="text-xs uppercase">{storefront}</span>}
            </div>
            <form className="mb-3 flex flex-wrap gap-2" onSubmit={event => {
                event.preventDefault();
                if (ready && connected) void runSearch(storefront);
            }}>
                <input className="min-w-0 flex-1 rounded border bg-transparent px-2 py-1" aria-label={t('search.appleMusicWeb.search')}
                    value={term} maxLength={160} onChange={event => {
                        search.current?.abort(); setNotice(''); setRows([]); setTerm(event.target.value);
                    }} />
                <button type="submit" className={button} disabled={!ready || !connected || !storefront || !term.trim()}>
                    {t('search.appleMusicWeb.search')}
                </button>
            </form>
            {notice && <p role="status" className="mb-3 text-sm">{t('search.appleMusicWeb.' + notice)}</p>}
            {chosen && <div role="group" aria-label={chosen.title} className="mb-3 rounded border p-3 text-sm">
                <p className="mb-1 font-semibold">{chosen.title} · {chosen.artist}</p>
                <p aria-live="off">{format(position)} / {duration ? format(duration) : '—'}</p>
                <div className="flex flex-wrap gap-2">
                    <button className={button} disabled={busy || !status || status.ended} onClick={() => void run(async () => {
                        if (status?.playing) await client.playback.pause(chosen.id);
                        else { onPlay?.(); await client.playback.resume(chosen.id); }
                    }, 'unplayable')}>{t(status?.playing ? 'search.appleMusicWeb.pause' : 'search.appleMusicWeb.play')}</button>
                    <button className={button} disabled={busy || !canSeek || position < 1000}
                        aria-label={t('search.appleMusicWeb.back')}
                        onClick={() => void run(() => client.playback.seek(chosen.id, Math.max(0, (position - 10000) / 1000)), 'unplayable')}>−10 s</button>
                    <button className={button} disabled={busy || !canSeek || position + 10000 >= duration}
                        aria-label={t('search.appleMusicWeb.forward')}
                        onClick={() => void run(() => client.playback.seek(chosen.id, (position + 10000) / 1000), 'unplayable')}>+10 s</button>
                </div>
            </div>}
            <ul className="space-y-2">
                {rows.map(row => <li key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
                    <div className="min-w-0 break-words text-sm"><strong>{row.title}</strong><p>{row.artist} · {row.album}</p></div>
                    <div className="flex flex-wrap items-center gap-2">
                        {row.canonicalUrl && <a className="text-sm underline" target="_blank" rel="noopener noreferrer"
                            href={row.canonicalUrl}>{t('search.appleMusicWeb.open')}</a>}
                        <button className={button} disabled={busy || !connected || !row.hasAuthorizedPlayback}
                            onClick={() => void run(async () => {
                                setStatus(null); setChosen(null); onPlay?.();
                                await client.playback.start(row);
                                if (live.current) setChosen(row);
                            }, 'unplayable')}>{t('search.appleMusicWeb.play')}</button>
                    </div>
                </li>)}
            </ul>
        </ThemedDialog>
    );
}
