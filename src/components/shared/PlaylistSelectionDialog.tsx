import React from 'react';
import { Check, Heart, ListMusic, Loader2, Music2, Plus, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import ThemedDialog from './ThemedDialog';
import { SheetButton } from './Sheet';

// src/components/shared/PlaylistSelectionDialog.tsx
// 「收藏到歌單」的選擇器（播放頁星標、速記簿、資料庫卡片上的懸浮按鈕共用；網格的 Navidrome 集合也用它）。
// 從上到下：要放進去的歌（封面疊放 + 標題 / 歌手或首數），歌單多時的搜尋框，一張列表卡——「我喜歡」排在最前
// （紅心圖示，已經喜歡時寫一句），其餘歌單帶封面縮圖與首數，點了就放、這一行轉圈、放好關掉；列表下面是新建歌單：
// 給了 onCreateNamed 就在這裡展開輸入框直接建，只給 onCreate 時交給呼叫方自己的對話方塊。
// 給了兩欄（panes，播放頁與速記簿的收藏框：Folia | 歌所屬的來源）時，歌的下面多一排切換；列表、搜尋、新建都是
// 當前那一欄的，由呼叫方按 activePane 給。上次選過的那張歌單（recent）行尾寫一句，開啟時滾到它。

export interface PlaylistSelectionDialogItem {
    id: string | number;
    name: string;
    description?: string;
    /** 歌單封面（縮圖）；沒有就畫佔位圖示。 */
    coverUrl?: string;
    /** 「我喜歡」：紅心圖示、排在最前、不參與搜尋。 */
    kind?: 'liked';
    /** 行尾的一句狀態（「我喜歡」已經喜歡時）。 */
    note?: string;
    /** 上次選的就是這張：行尾寫「上次用的」，開啟時滾到它。 */
    recent?: boolean;
}

/** 選擇器的一欄（Folia、歌所屬的來源）。 */
export interface PlaylistSelectionPane {
    id: string;
    label: string;
}

/** 要放進歌單的歌：標題、副標題（歌手 · 來源，或首數）與最多三張封面。 */
export interface PlaylistSelectionSubject {
    title: string;
    subtitle?: string;
    coverUrls?: readonly string[];
}

interface PlaylistSelectionDialogProps {
    isOpen: boolean;
    title: string;
    description?: string;
    subject?: PlaylistSelectionSubject;
    playlists: readonly PlaylistSelectionDialogItem[];
    isDaylight?: boolean;
    onClose: () => void;
    onSelect: (playlistId: string | number) => Promise<void> | void;
    /** 呼叫方自己的「新建歌單」對話方塊。 */
    onCreate?: () => void;
    /** 就地新建：輸入名字後建好並放進去；給了它就不用 onCreate。 */
    onCreateNamed?: (name: string) => Promise<void>;
    createLabel?: string;
    /** 兩欄：不到兩欄時不畫切換。 */
    panes?: readonly PlaylistSelectionPane[];
    activePane?: string;
    onPaneChange?: (paneId: string) => void;
}

/** 歌單超過這麼多個才出搜尋框。 */
const SEARCH_THRESHOLD = 6;

const Thumb: React.FC<{ url?: string; className: string; fallback: React.ReactNode }> = ({ url, className, fallback }) => {
    const [failed, setFailed] = React.useState(false);
    return (
        <span className={`${className} grid shrink-0 place-items-center overflow-hidden bg-[var(--st-fill2)] text-[color:var(--st-t3)]`}>
            {url && !failed
                ? <img src={url} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" onError={() => setFailed(true)} />
                : fallback}
        </span>
    );
};

const PlaylistSelectionDialog: React.FC<PlaylistSelectionDialogProps> = ({
    isOpen,
    title,
    description,
    subject,
    playlists,
    isDaylight = false,
    onClose,
    onSelect,
    onCreate,
    onCreateNamed,
    createLabel,
    panes,
    activePane,
    onPaneChange,
}) => {
    const { t } = useTranslation();
    const [submittingId, setSubmittingId] = React.useState<string | number | null>(null);
    const [query, setQuery] = React.useState('');
    // 就地新建：null 是收著；字串是正在輸入的名字。
    const [draftName, setDraftName] = React.useState<string | null>(null);
    const [isCreating, setIsCreating] = React.useState(false);
    // 每次開啟記一代：一個慢請求結束時只關它自己那一次開啟的選擇器，不關之後又開啟的那個。
    const openRunRef = React.useRef(0);
    if (isOpen && openRunRef.current % 2 === 0) openRunRef.current += 1;
    if (!isOpen && openRunRef.current % 2 === 1) openRunRef.current += 1;

    React.useEffect(() => {
        if (!isOpen) {
            setSubmittingId(null);
            setQuery('');
            setDraftName(null);
            setIsCreating(false);
        }
    }, [isOpen]);

    const liked = playlists.filter(item => item.kind === 'liked');
    const regular = playlists.filter(item => item.kind !== 'liked');
    const needle = query.trim().toLocaleLowerCase();
    const shownRegular = needle ? regular.filter(item => item.name.toLocaleLowerCase().includes(needle)) : regular;
    const shown = needle ? shownRegular : [...liked, ...shownRegular];
    const busy = submittingId !== null || isCreating;
    const canCreate = Boolean(onCreateNamed || onCreate);
    const label = createLabel || t('localMusic.createPlaylist');

    const pick = async (id: string | number) => {
        const run = openRunRef.current;
        try {
            setSubmittingId(id);
            await onSelect(id);
            if (openRunRef.current === run) onClose();
        } finally {
            setSubmittingId(null);
        }
    };

    const confirmCreate = async () => {
        const name = draftName?.trim();
        if (!onCreateNamed || !name || busy) return;
        const run = openRunRef.current;
        try {
            setIsCreating(true);
            await onCreateNamed(name);
            if (openRunRef.current === run) onClose();
        } finally {
            setIsCreating(false);
        }
    };

    // 換欄：搜尋詞和沒建完的名字是上一欄的，丟掉。
    React.useEffect(() => {
        setQuery('');
        setDraftName(null);
    }, [activePane]);

    // 上次選的那張在長列表裡可能在下面：開啟或換欄時滾到它。
    const recentRef = React.useRef<HTMLButtonElement | null>(null);
    React.useEffect(() => {
        if (isOpen) recentRef.current?.scrollIntoView({ block: 'nearest' });
    }, [activePane, isOpen]);

    const covers = subject?.coverUrls?.slice(0, 3) ?? [];
    const showPanes = Boolean(panes && panes.length > 1);

    return (
        <ThemedDialog
            isOpen={isOpen}
            onClose={onClose}
            isDaylight={isDaylight}
            title={title}
            description={subject ? undefined : description}
            size="m"
            fill
            // 放進去的請求還在走（一組逐首點紅心可能要好幾秒）：先不讓關，關了也停不下它。
            closeDisabled={busy}
            closeDisabledTitle={t('playlist.saving')}
        >
            {subject && (
                <div className="mb-3.5 flex shrink-0 items-center gap-3" data-playlist-picker-subject="">
                    <span className="relative h-12 shrink-0" style={{ width: 48 + Math.max(0, covers.length - 1) * 10 }}>
                        {(covers.length > 0 ? covers : [undefined]).map((url, index, all) => (
                            <span
                                key={index}
                                className="absolute top-0 h-12 w-12 overflow-hidden rounded-lg shadow-[0_0_0_1px_var(--st-line),0_2px_8px_rgb(0_0_0/18%)]"
                                style={{ left: index * 10, zIndex: all.length - index }}
                            >
                                <Thumb url={url} className="h-full w-full" fallback={<Music2 size={18} />} />
                            </span>
                        ))}
                    </span>
                    <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold leading-5 text-[color:var(--st-t1)]">{subject.title}</span>
                        {subject.subtitle && (
                            <span className="block truncate text-xs leading-[18px] text-[color:var(--st-t2)]">{subject.subtitle}</span>
                        )}
                    </span>
                </div>
            )}

            {showPanes && (
                <div role="tablist" aria-label={title} className="mb-3 flex shrink-0 gap-1 rounded-lg bg-[var(--st-fill)] p-1" data-playlist-picker-panes="">
                    {panes?.map(pane => {
                        const selected = pane.id === activePane;
                        return (
                            <button
                                key={pane.id}
                                type="button"
                                role="tab"
                                aria-selected={selected}
                                data-playlist-picker-pane={pane.id}
                                disabled={busy}
                                onClick={() => { if (!selected) onPaneChange?.(pane.id); }}
                                className={`st-focus-inside st-t-fast h-8 min-w-0 flex-1 truncate rounded-md px-3 text-[13px] transition-colors disabled:cursor-not-allowed ${selected
                                    ? 'bg-[var(--st-card)] font-semibold text-[color:var(--st-t1)] shadow-[0_0_0_1px_var(--st-line)]'
                                    : 'text-[color:var(--st-t2)] enabled:hover:text-[color:var(--st-t1)]'}`}
                            >
                                {pane.label}
                            </button>
                        );
                    })}
                </div>
            )}

            {regular.length > SEARCH_THRESHOLD && (
                <label className="st-t-fast mb-2.5 flex h-9 shrink-0 items-center gap-2 rounded-lg border border-transparent bg-[var(--st-fill)] px-3 transition-colors focus-within:border-[var(--st-accent)]">
                    <Search size={14} className="shrink-0 text-[color:var(--st-t3)]" />
                    <input
                        data-autofocus
                        type="search"
                        value={query}
                        onChange={(event) => setQuery(event.target.value)}
                        placeholder={t('playlist.searchPlaylists')}
                        aria-label={t('playlist.searchPlaylists')}
                        className="h-full min-w-0 flex-1 bg-transparent text-[13px] text-[color:var(--st-t1)] outline-none placeholder:text-[color:var(--st-t3)]"
                    />
                </label>
            )}

            {shown.length > 0 ? (
                // The list scrolls; the lines above and below it stay.
                <div className="st-card st-scroll min-h-0 overflow-y-auto rounded-xl bg-[var(--st-card)] shadow-[0_0_0_1px_var(--st-line)]" role="list">
                    {shown.map((playlist) => {
                        const isLiked = playlist.kind === 'liked';
                        const isSubmitting = submittingId === playlist.id;
                        const note = playlist.note ?? (playlist.recent ? t('playlist.lastUsed') : undefined);
                        return (
                            <button
                                key={`${playlist.kind ?? 'playlist'}:${playlist.id}`}
                                type="button"
                                role="listitem"
                                data-playlist-picker-item={isLiked ? 'liked' : 'playlist'}
                                data-playlist-picker-recent={playlist.recent ? '' : undefined}
                                ref={playlist.recent ? recentRef : undefined}
                                onClick={() => void pick(playlist.id)}
                                disabled={busy}
                                className="group st-row st-focus-inside st-t-fast relative flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors enabled:hover:bg-[var(--st-fill)] disabled:cursor-not-allowed disabled:opacity-60"
                            >
                                {isLiked ? (
                                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[color-mix(in_srgb,var(--st-accent)_18%,transparent)] text-[color:var(--st-accent)]">
                                        <Heart size={18} fill="currentColor" />
                                    </span>
                                ) : (
                                    <Thumb url={playlist.coverUrl} className="h-10 w-10 rounded-lg" fallback={<ListMusic size={18} />} />
                                )}
                                <span className="min-w-0 flex-1">
                                    <span className={`block truncate text-sm leading-5 ${isLiked ? 'font-semibold' : ''}`}>{playlist.name}</span>
                                    {playlist.description && (
                                        <span className="block truncate text-xs leading-[18px] text-[color:var(--st-t2)]">{playlist.description}</span>
                                    )}
                                </span>
                                {note && !isSubmitting && (
                                    <span className="flex shrink-0 items-center gap-1 text-xs text-[color:var(--st-t2)]">
                                        {playlist.note && <Check size={13} />}
                                        {note}
                                    </span>
                                )}
                                {isSubmitting
                                    ? <Loader2 size={16} className="shrink-0 animate-spin text-[color:var(--st-t2)]" />
                                    : !note && (
                                        <Plus size={16} className="shrink-0 text-[color:var(--st-t3)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" />
                                    )}
                            </button>
                        );
                    })}
                </div>
            ) : (
                <div className="py-8 text-center text-[13px] text-[color:var(--st-t3)]">
                    {needle ? t('playlist.noMatchingPlaylists') : (t('localMusic.noPlaylistsFound') || 'No playlists yet')}
                </div>
            )}

            {canCreate && (
                draftName !== null && onCreateNamed ? (
                    <div className="mt-3 flex shrink-0 items-center gap-2" data-playlist-picker-create="">
                        <input
                            autoFocus
                            type="text"
                            value={draftName}
                            onChange={(event) => setDraftName(event.target.value)}
                            onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                    event.preventDefault();
                                    void confirmCreate();
                                } else if (event.key === 'Escape') {
                                    // 只收起輸入框，不關整個選擇器（Sheet 認 defaultPrevented 為「已經有人處理了」）。
                                    event.preventDefault();
                                    setDraftName(null);
                                }
                            }}
                            placeholder={t('localMusic.enterPlaylistName')}
                            aria-label={t('localMusic.enterPlaylistName')}
                            disabled={isCreating}
                            className="st-t-fast h-9 min-w-0 flex-1 rounded-lg border border-transparent bg-[var(--st-fill)] px-3 text-[13px] text-[color:var(--st-t1)] outline-none transition-colors placeholder:text-[color:var(--st-t3)] focus:border-[var(--st-accent)]"
                        />
                        <SheetButton variant="primary" onClick={() => void confirmCreate()} disabled={isCreating || !draftName.trim()}>
                            {isCreating ? <Loader2 size={14} className="animate-spin" /> : t('playlist.createAndAdd')}
                        </SheetButton>
                    </div>
                ) : (
                    <button
                        type="button"
                        onClick={() => (onCreateNamed ? setDraftName('') : onCreate?.())}
                        disabled={busy}
                        data-playlist-picker-create=""
                        className="st-t-fast mt-3 flex h-10 w-full shrink-0 items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--st-line)] text-[13px] text-[color:var(--st-t2)] transition-colors enabled:hover:bg-[var(--st-fill)] enabled:hover:text-[color:var(--st-t1)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <Plus size={16} />
                        {label}
                    </button>
                )
            )}
        </ThemedDialog>
    );
};

export default PlaylistSelectionDialog;
