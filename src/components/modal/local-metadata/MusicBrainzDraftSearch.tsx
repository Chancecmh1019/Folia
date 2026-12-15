import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    loadCoverArtArchivePreview, loadMusicBrainzEdition, searchMusicBrainzMetadata, type MusicBrainzDraftCandidate, type CoverArtArchiveSelection,
} from '../../../services/musicBrainzMetadataSearch';

const COPY = {
    en: { front: 'Preview front cover', missing: 'No front cover for this edition.', file: 'Current cover', new: 'Cover Art Archive preview', choose: 'Choose this edition', more: 'Release details unavailable; only known fields were loaded.' },
    ja: { front: '表紙をプレビュー', missing: 'この版には表紙がありません。', file: '現在の表紙', new: 'Cover Art Archive の表紙', choose: 'この版を選択', more: 'リリースの詳細を取得できなかったため、確認済みの項目のみ表示します。' },
    ko: { front: '앞표지 미리 보기', missing: '이 판본에는 앞표지가 없습니다.', file: '현재 표지', new: 'Cover Art Archive 표지', choose: '이 판본 선택', more: '발매 상세 정보를 불러오지 못해 확인된 항목만 표시합니다.' },
    tw: { front: '預覽專輯封面', missing: '此發行版本沒有封面。', file: '目前封面', new: 'Cover Art Archive 封面預覽', choose: '選擇此發行版本', more: '無法取得完整發行資訊，僅載入已知欄位。' },
    cn: { front: '预览专辑封面', missing: '此发行版本没有封面。', file: '当前封面', new: 'Cover Art Archive 封面预览', choose: '选择此发行版本', more: '无法获取完整发行信息，仅载入已知字段。' },
};

export function MusicBrainzDraftSearch({ query, onQuery, currentCover, onPick, onCoverPreview }: {
    query: string; onQuery: (next: string) => void; currentCover?: string | null; onPick: (candidate: MusicBrainzDraftCandidate | null) => void;
    onCoverPreview: (cover: CoverArtArchiveSelection | null) => void;
}) {
    const { t, i18n } = useTranslation();
    const lang = i18n?.resolvedLanguage ?? i18n?.language;
    const copy = COPY[lang === 'zh-TW' ? 'tw' : lang === 'zh-CN' ? 'cn' : lang === 'ja' || lang === 'ko' ? lang : 'en'];
    const [results, setResults] = useState<MusicBrainzDraftCandidate[]>([]);
    const [state, setState] = useState<'idle' | 'loading' | 'done' | 'failed'>('idle');
    const [selected, setSelected] = useState<MusicBrainzDraftCandidate | null>(null);
    const [editionStatus, setEditionStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
    const [cover, setCover] = useState<string | null | undefined>(undefined);
    const [coverStatus, setCoverStatus] = useState<'idle' | 'loading' | 'failed'>('idle');
    const active = useRef<AbortController | null>(null);
    const begin = () => {
        active.current?.abort();
        const controller = new AbortController();
        active.current = controller;
        return controller;
    };
    useEffect(() => () => active.current?.abort(), []);

    const search = async () => {
        const controller = begin();
        onCoverPreview(null); setResults([]); setSelected(null); setCover(undefined); setCoverStatus('idle'); setEditionStatus('idle'); onPick(null);
        setState('loading');
        try {
            const next = await searchMusicBrainzMetadata(query, controller.signal);
            if (!controller.signal.aborted) { setResults(next); setState('done'); }
        } catch { if (!controller.signal.aborted) setState('failed'); }
    };
    const pick = async (candidate: MusicBrainzDraftCandidate) => {
        const controller = begin();
        onCoverPreview(null); setSelected(candidate); setCover(undefined); setCoverStatus('idle'); onPick(null); setEditionStatus('loading');
        try {
            const result = await loadMusicBrainzEdition(candidate, controller.signal);
            if (!controller.signal.aborted) { onPick(result); setEditionStatus('idle'); }
        } catch {
            if (!controller.signal.aborted) { onPick(candidate); setEditionStatus('failed'); }
        }
    };
    const previewCover = async () => {
        if (!selected?.releaseId) return;
        const { releaseId } = selected;
        const controller = begin();
        setCoverStatus('loading');
        try {
            const result = await loadCoverArtArchivePreview(releaseId, controller.signal);
            if (!controller.signal.aborted) { setCover(result); onCoverPreview(result ? { releaseId, url: result } : null); setCoverStatus('idle'); }
        } catch { if (!controller.signal.aborted) setCoverStatus('failed'); }
    };
    return (
        <section aria-label="MusicBrainz" className="space-y-2">
            <form className="flex gap-2" onSubmit={event => { event.preventDefault(); if (query.trim() && state !== 'loading') void search(); }}>
                <input type="search" value={query} onChange={event => onQuery(event.target.value)} aria-label="MusicBrainz"
                    className="min-w-0 flex-1 rounded-xl border border-current/10 bg-transparent px-3 py-2 text-sm" />
                <button type="submit" className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"
                    disabled={!query.trim() || state === 'loading'}>{t('localMusic.search')} · MusicBrainz</button>
            </form>
            {state === 'loading' && <p role="status">MusicBrainz…</p>}
            {state === 'failed' && <p role="alert">{t('search.error')}</p>}
            {state === 'done' && !results.length && <p role="status">{t('localMusic.noResults')}</p>}
            {results.map(candidate => (
                <button key={candidate.key} type="button" aria-pressed={selected?.key === candidate.key} onClick={() => void pick(candidate)}
                    className="block w-full rounded-xl border border-current/15 p-3 text-left text-sm aria-pressed:border-blue-500">
                    <span className="block font-semibold">{candidate.fields.title}</span>
                    <span className="block whitespace-pre-line text-xs opacity-65">{candidate.fields.artist}</span>
                    <span className="block text-xs">{[candidate.fields.album, candidate.date, candidate.edition,
                        candidate.durationMs == null ? undefined : `${Math.round(candidate.durationMs / 1000)} s`, 'MusicBrainz'].filter(Boolean).join(' · ')}</span>
                    <span className="block text-xs opacity-65">{copy.choose}</span>
                </button>
            ))}
            {editionStatus === 'failed' && <p role="status" className="text-xs">{copy.more}</p>}
            {selected?.releaseId && editionStatus !== 'loading' && (
                <button type="button" className="rounded border border-current/20 px-3 py-1.5 text-sm"
                    disabled={coverStatus === 'loading'} onClick={() => void previewCover()}>{copy.front} · Cover Art Archive</button>
            )}
            {coverStatus === 'failed' && <p role="alert">{t('search.error')}</p>}
            {cover === null && <p role="status">{copy.missing}</p>}
            {cover && <div className="flex flex-wrap gap-3 text-xs">
                {currentCover && <figure><img className="h-24 w-24 rounded object-contain" src={currentCover} alt={copy.file} /><figcaption>{copy.file}</figcaption></figure>}
                <figure><img className="h-24 w-24 rounded object-contain" src={cover} alt={copy.new} /><figcaption>{copy.new}</figcaption></figure>
            </div>}
        </section>
    );
}
