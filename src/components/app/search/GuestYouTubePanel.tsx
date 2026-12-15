import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { guestYouTubeEmbed, readGuestYouTubeId } from './guestYouTubeLinks';

type Track = { id: string; title: string; channel: string; duration: string; artwork?: string };
const locale = {
    en: ['Public YouTube music', 'Search or paste a public YouTube link', 'Find music', 'No embeddable results.',
        'Search is unavailable. You can still paste a public YouTube link.', 'Open on YouTube', 'Close public player',
        'Plays in the official YouTube player. Availability and quality depend on YouTube.',
        'Loading the player shares data with YouTube.', 'Video link', 'Channel', 'Searching…'],
    'zh-TW': ['YouTube 公開音樂', '搜尋或貼上 YouTube 公開連結', '搜尋音樂', '沒有找到可嵌入的結果。',
        '搜尋目前無法使用，仍可貼上 YouTube 公開連結。', '在 YouTube 開啟', '關閉公開播放器',
        '由 YouTube 官方播放器播放，可用性與畫質依 YouTube 為準。',
        '載入播放器會與 YouTube 分享資料。', '影片連結', '頻道', '搜尋中…'],
    'zh-CN': ['YouTube 公开音乐', '搜索或粘贴 YouTube 公开链接', '搜索音乐', '未找到可嵌入的结果。',
        '搜索暂不可用，仍可粘贴 YouTube 公开链接。', '在 YouTube 打开', '关闭公开播放器',
        '由 YouTube 官方播放器播放，可用性与画质以 YouTube 为准。',
        '加载播放器会与 YouTube 分享数据。', '视频链接', '频道', '搜索中…'],
    ja: ['YouTube 公開音楽', '検索または YouTube の公開リンクを貼り付け', '音楽を検索', '埋め込み可能な結果がありません。',
        '検索は利用できません。YouTube の公開リンクは貼り付けられます。', 'YouTube で開く', '公開プレーヤーを閉じる',
        'YouTube 公式プレーヤーを使用します。再生の可否と画質は YouTube によって決まります。',
        'プレーヤーの読み込み時に YouTube とデータが共有されます。', '動画リンク', 'チャンネル', '検索中…'],
    ko: ['YouTube 공개 음악', '검색하거나 YouTube 공개 링크 붙여넣기', '음악 검색', '퍼갈 수 있는 결과가 없습니다.',
        '검색할 수 없습니다. YouTube 공개 링크는 붙여넣을 수 있습니다.', 'YouTube에서 열기', '공개 플레이어 닫기',
        'YouTube 공식 플레이어에서 재생합니다. 재생 가능 여부와 화질은 YouTube에서 결정합니다.',
        '플레이어를 불러올 때 YouTube와 데이터가 공유됩니다.', '동영상 링크', '채널', '검색 중…'],
} as const;

export function useGuestYouTubeLabel() {
    const { i18n } = useTranslation();
    return guestStrings(i18n.resolvedLanguage ?? i18n.language)[0];
}

function guestStrings(language: string) {
    const keys = language.replace('_', '-');
    if (/^zh-(?:tw|hk|hant)/i.test(keys)) return locale['zh-TW'];
    if (/^zh/i.test(keys)) return locale['zh-CN'];
    const primary = keys.split('-')[0] as keyof typeof locale;
    return locale[primary] ?? locale.en;
}

export function isGuestYouTubeEnabled() {
    // A file:// Electron renderer cannot supply a normal embed referrer. Leave the existing source intact.
    return import.meta.env.VITE_FOLIA_GUEST_YOUTUBE === '1' && /^https?:$/.test(location.protocol)
        && !window.electron;
}

export function GuestYouTubePanel({ onClose }: { onClose: () => void }) {
    const { i18n } = useTranslation();
    const [title, placeholder, find, empty, unavailable, open, close, note, data, link, channel, loading]
        = guestStrings(i18n.resolvedLanguage ?? i18n.language);
    const [query, setQuery] = useState('');
    const [rows, setRows] = useState<Track[]>([]);
    const [selected, setSelected] = useState<Pick<Track, 'id' | 'title'> | null>(null);
    const [message, setMessage] = useState<'none' | 'empty' | 'error' | 'loading'>('none');
    const pending = useRef<AbortController | null>(null);
    useEffect(() => {
        const hide = () => { if (document.hidden) setSelected(null); };
        document.addEventListener('visibilitychange', hide);
        return () => {
            pending.current?.abort();
            document.removeEventListener('visibilitychange', hide);
        };
    }, []);

    async function submit(event: React.FormEvent) {
        event.preventDefault();
        const text = query.trim();
        if (!text) return;
        pending.current?.abort();
        setSelected(null);
        setRows([]);
        const id = readGuestYouTubeId(text);
        if (id) {
            setSelected({ id, title: link });
            setMessage('none');
            return;
        }
        const request = new AbortController();
        pending.current = request;
        setMessage('loading');
        try {
            const response = await fetch(`/api/youtube-guest?q=${encodeURIComponent(text)}`, {
                signal: request.signal, credentials: 'omit',
            });
            if (!response.ok) throw new Error('catalog unavailable');
            const result = await response.json() as { items: Track[] };
            if (request.signal.aborted) return;
            const valid = result.items.filter(track => guestYouTubeEmbed(track.id) && typeof track.title === 'string');
            setRows(valid);
            setMessage(valid.length ? 'none' : 'empty');
        } catch {
            if (!request.signal.aborted) setMessage('error');
        }
    }

    const embed = selected && guestYouTubeEmbed(selected.id);
    return (
        <section aria-label={title} className="search-plane mx-auto mt-3 min-h-0 w-full max-w-5xl flex-1 overflow-y-auto">
            <div className="mx-auto flex max-w-3xl flex-col gap-4 p-4">
                <header className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-lg font-semibold">{title}</h2>
                    <button type="button" className="search-flat-button" onClick={onClose}>{close}</button>
                </header>
                <p className="text-sm">{note} {data} <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer" className="underline">Google Privacy</a> · <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer" className="underline">YouTube Terms</a></p>
                <form className="flex flex-wrap gap-2" onSubmit={submit}>
                    <input className="min-w-48 flex-1 rounded border border-current bg-transparent p-2"
                        aria-label={placeholder} placeholder={placeholder} value={query} onChange={e => setQuery(e.target.value)} maxLength={160} />
                    <button type="submit" className="search-flat-button" disabled={!query.trim()}>{find}</button>
                </form>
                {message !== 'none' && <p role="status">{message === 'loading' ? loading : message === 'empty' ? empty : unavailable}</p>}
                {selected && embed && (
                    <div className="flex flex-col gap-2">
                        <iframe key={selected.id} src={embed} title={selected.title} allowFullScreen
                            referrerPolicy="strict-origin-when-cross-origin"
                            className="aspect-video min-h-[200px] min-w-[200px] w-full border-0" />
                        <a className="underline" href={`https://www.youtube.com/watch?v=${selected.id}`}
                            target="_blank" rel="noopener noreferrer">{open}</a>
                    </div>
                )}
                <ul className="space-y-2">
                    {rows.map(track => (
                        <li key={track.id}>
                            <button type="button" onClick={() => setSelected(track)}
                                className="flex w-full items-center gap-3 rounded border border-current p-2 text-left">
                                {track.artwork && <img src={track.artwork} alt="" width="96" height="54" loading="lazy" />}
                                <span><strong>{track.title}</strong><br />{channel}: {track.channel} · {track.duration}</span>
                            </button>
                        </li>
                    ))}
                </ul>
            </div>
        </section>
    );
}
