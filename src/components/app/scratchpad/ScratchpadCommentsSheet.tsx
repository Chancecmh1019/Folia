import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ListPlus, MessageSquareQuote, NotebookPen, Play, Search, Star, Tag, Tags, X } from 'lucide-react';
import type { SongResult } from '../../../types';
import { collectToScratchpad } from '../../../stores/useScratchpadStore';
import { canOpenPlaylistPickerFor, openAddSongsToPlaylist } from '../../../stores/useAddToPlaylistStore';
import { PRIMARY_MODIFIER_LABEL } from '../../../utils/platform';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { useAllSongNotes, useSongNotesStore } from '../../song-notes/useSongNotesStore';
import { searchSongNoteKeys } from '../../song-notes/songNotesService';
import { untagSongsReported } from '../../song-notes/songNoteActions';
import type { SongNoteTag } from '../../song-notes/songNotesModel';
import type { CanvasEntry } from './ScratchpadCard';
import ScratchpadCanvas, { type CanvasGroup, type CanvasSide } from './ScratchpadCanvas';
import { ScratchpadBandActions } from './ScratchpadSheet';
import { CATALOG_SPACING } from './canvasLayout';
import { buildSongNoteTagGroups, catalogCardFields } from './commentCards';
import { scratchpadTips, type ScratchpadAction } from './scratchpadModel';
import { SCRATCHPAD_TILT_DEG } from './scratchpadTilt';
import { openBatchTagger, openTagEditor } from './songNoteTagPopoverStore';
import type { ScratchpadPlayback } from './ScratchpadHost';

// src/components/app/scratchpad/ScratchpadCommentsSheet.tsx
// 「時刻」頁的展開整頁（第二階段）：按標籤分組的圖書館目錄卡（紅頂線、橫格、編號，設計稿 G 組），一個標籤一組，按標籤的先後；
// 組裡的歌按打上這個標籤的先後（使用者定，不能手動排）；一首歌有幾個標籤就出現在幾組裡，沒打標籤的在最後一組「未加標籤」。
// 畫布與另外三頁共用（ScratchpadCanvas）：框選、Ctrl 單擊多選；單擊一張卡是在面板裡看這一首（onActivate），卡上的播放鈕插進佇列播放。
// 組頭：播放這一組（換掉佇列）、加入佇列、收進速記簿、加入歌單，標籤組再多一顆「整理標籤」（改名 / 合併、挪先後、刪除，ScratchpadTagPopovers）。
// 多選的浮動選單：入隊、加入歌單、收進速記簿、打標籤（批次）、移出這個標籤。
// 資訊條右端是搜尋框（使用者定：「不做過濾」的例外，只這一頁有）：搜歌名、歌手、專輯、標籤、評論的字，打字停下來才搜。
// 命令 #標籤、首頁的標籤卡經 useSongNotesStore 的 tagFocus 要滾到某一組：整頁接過這個要求就把它清掉（只滾這一次，以後再展開
// 不會又滾回去），清空搜尋（免得那一組正被搜尋藏著），畫布重掛一次，focusKey 落在那組第一張。

/** 打字停這麼久才搜。 */
const SEARCH_DELAY_MS = 220;
/** 搜尋框裡歸它自己的鍵（同抽屜攔下的那幾個，ScratchpadHost 的 DRAWER_KEYS，加上 Tab：在框裡不換頁）。 */
const TEXT_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter', ' ', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'Backspace', 'Tab']);

type CommentEntry = CanvasEntry & { songKey: string; tagKey: string | null };

type ScratchpadCommentsSheetProps = {
    playback: ScratchpadPlayback;
    tagNames: ReadonlyMap<string, SongNoteTag>;
    playingKey: string | null;
    /** 單擊一張卡：收回面板、看這一首。 */
    onOpen: (song: SongResult) => void;
    /** 沒有選擇時按 Esc：收回面板。 */
    onEscape: () => void;
};

const songsOf = (entries: readonly CommentEntry[]): SongResult[] => {
    const seen = new Set<string>();
    return entries.flatMap(entry => {
        if (seen.has(entry.songKey)) return [];
        seen.add(entry.songKey);
        return [entry.song];
    });
};

const ScratchpadCommentsSheet: React.FC<ScratchpadCommentsSheetProps> = ({ playback, tagNames, playingKey, onOpen, onEscape }) => {
    const { t } = useTranslation();
    const { rows, tags, loaded } = useAllSongNotes();
    const requestedFocus = useSongNotesStore(state => state.tagFocus);
    const [tagFocus, setTagFocus] = useState<{ key: string; nonce: number } | null>(null);
    const tilt = useReducedMotionFor('uiMicroMotion') ? 0 : SCRATCHPAD_TILT_DEG;

    // 搜尋：打字停下來才搜；庫裡變了（rows 換了）也重搜一遍。搜到的是歌的 key，null 是沒在搜。
    const [query, setQuery] = useState('');
    const [matches, setMatches] = useState<ReadonlySet<string> | null>(null);
    useEffect(() => {
        if (!requestedFocus) return;
        setTagFocus(requestedFocus);
        setQuery('');
        useSongNotesStore.getState().clearTagFocus();
    }, [requestedFocus]);
    useEffect(() => {
        const text = query.trim();
        if (!text) {
            setMatches(null);
            return;
        }
        let alive = true;
        const timer = window.setTimeout(() => {
            void searchSongNoteKeys(text).then(found => {
                if (alive) setMatches(found);
            });
        }, SEARCH_DELAY_MS);
        return () => {
            alive = false;
            window.clearTimeout(timer);
        };
    }, [query, rows]);

    const latest = useRef({ playback, t, onOpen });
    latest.current = { playback, t, onOpen };

    const groups = useMemo(
        () => buildSongNoteTagGroups(rows, tags, matches, t('songNotes.untagged')),
        [matches, rows, t, tags],
    );
    const canvasGroups = useMemo<CanvasGroup<CommentEntry>[]>(() => groups.map(group => {
        const entries: CommentEntry[] = group.rows.map((row, index) => ({
            // 一首歌可以在好幾組裡：條目的 key 帶上組。
            key: `${group.key}\u0001${row.key}`,
            songKey: row.key,
            tagKey: group.tagKey,
            song: row.song,
            ...catalogCardFields(row, tagNames, t),
            catalogNumber: t('songNotes.catalogNumber', { number: String(index + 1).padStart(2, '0') }),
            isCurrent: row.key === playingKey,
        }));
        const songs = group.rows.map(row => row.song);
        const name = group.tagKey ? `#${group.name}` : group.name;
        const buttons: ScratchpadAction[] = [
            { id: 'play-group', label: t('songNotes.playGroup'), icon: Play, run: () => latest.current.playback.replaceQueue(songs) },
            { id: 'enqueue-group', label: t('scratchpad.enqueueGroup'), icon: ListPlus, run: () => latest.current.playback.enqueueAll(songs) },
            { id: 'collect-group', label: t('songNotes.collectGroup'), icon: NotebookPen, run: () => collectToScratchpad(songs, { label: name }) },
            {
                id: 'save-group',
                label: t('scratchpad.addToPlaylist'),
                icon: Star,
                run: () => openAddSongsToPlaylist(songs),
                disabled: !songs.every(canOpenPlaylistPickerFor),
            },
            ...(group.tagKey ? [{
                id: 'manage-tag',
                label: t('songNotes.manageTag'),
                icon: Tags,
                run: () => openTagEditor(group.tagKey as string, group.key),
            }] : []),
        ];
        return { key: group.key, label: name, jumpLabel: name, mark: 'bracket', entries, buttons };
    }), [groups, playingKey, t, tagNames]);

    // 要滾到的那一組：它的第一張卡。畫布按 nonce 重掛，同一個標籤再點一次也滾過去。
    const focusKey = useMemo(() => {
        if (!tagFocus) return undefined;
        return canvasGroups.find(group => group.key === tagFocus.key)?.entries[0]?.key;
    }, [canvasGroups, tagFocus]);

    const side = useMemo<CanvasSide>(() => ({
        jumpLabel: t('scratchpad.jumpTo'),
        tipsLabel: t('scratchpad.tipsTitle'),
        mark: 'bracket',
        tips: scratchpadTips('comments', t, PRIMARY_MODIFIER_LABEL),
    }), [t]);

    const play = useCallback((entry: CommentEntry) => latest.current.playback.playNow(entry.song), []);
    const activate = useCallback((entry: CommentEntry) => latest.current.onOpen(entry.song), []);
    const selectionActions = useCallback((selected: CommentEntry[]): ScratchpadAction[] => {
        const { playback: port, t: translate } = latest.current;
        const songs = songsOf(selected);
        // 選中的卡在哪幾個標籤組裡：「移出這個標籤」按組去掉各自那個標籤（未加標籤組裡的不算）。
        const byTag = new Map<string, string[]>();
        for (const entry of selected) {
            if (!entry.tagKey) continue;
            const list = byTag.get(entry.tagKey);
            if (list) list.push(entry.songKey);
            else byTag.set(entry.tagKey, [entry.songKey]);
        }
        return [
            { id: 'enqueue', label: translate('scratchpad.enqueue'), icon: ListPlus, run: () => port.enqueueAll(songs) },
            {
                id: 'add-to-playlist',
                label: translate('scratchpad.addToPlaylist'),
                icon: Star,
                run: () => openAddSongsToPlaylist(songs),
                disabled: !songs.every(canOpenPlaylistPickerFor),
            },
            { id: 'collect', label: translate('scratchpad.collect'), icon: NotebookPen, run: () => collectToScratchpad(songs) },
            { id: 'tag', label: translate('songNotes.batchTag'), icon: Tag, run: () => openBatchTagger(songs) },
            ...(byTag.size > 0 ? [{
                id: 'untag',
                label: translate('songNotes.removeFromTag'),
                icon: X,
                run: () => {
                    for (const [tagKey, keys] of byTag) void untagSongsReported(keys, tagKey, tagNames.get(tagKey)?.name ?? tagKey);
                },
            }] : []),
        ];
    }, [tagNames]);

    const search = (
        <ScratchpadBandActions>
            <label className="scratchpad-comments-search">
                <Search aria-hidden="true" />
                <input
                    type="search"
                    value={query}
                    placeholder={t('songNotes.searchPlaceholder')}
                    aria-label={t('songNotes.searchPlaceholder')}
                    data-testid="scratchpad-comments-search"
                    onChange={event => setQuery(event.target.value)}
                    // 搜尋框裡移動游標、刪字的鍵是它自己的（不讓抽屜、牆接走）；有字時 Esc 先清空，空的時候 Esc 照常收回整頁。
                    // 帶修飾鍵的快捷鍵（Ctrl / ⌘ + J 等）照常冒出去。
                    onKeyDown={event => {
                        if (event.key === 'Escape') {
                            if (!query) return;
                            event.preventDefault();
                            event.stopPropagation();
                            setQuery('');
                            return;
                        }
                        if (TEXT_KEYS.has(event.key) && !event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
                    }}
                />
                {matches && <span className="scratchpad-comments-search-count">{t('scratchpad.count', { count: matches.size })}</span>}
            </label>
        </ScratchpadBandActions>
    );

    // 還沒讀到（冷啟動第一次讀庫）：先什麼都不畫，不閃一下「還沒有評論」。
    if (!loaded) return search;
    if (rows.length === 0) {
        return (
            <div className="scratchpad-empty">
                <MessageSquareQuote aria-hidden="true" />
                <p>{t('songNotes.empty')}</p>
            </div>
        );
    }
    return (
        <>
            {search}
            {canvasGroups.length === 0 ? (
                <div className="scratchpad-empty">
                    <Search aria-hidden="true" />
                    <p>{t('songNotes.searchEmpty')}</p>
                </div>
            ) : (
                <ScratchpadCanvas<CommentEntry>
                    key={`focus-${tagFocus?.nonce ?? 0}`}
                    groups={canvasGroups}
                    variant="catalog"
                    spacing={CATALOG_SPACING}
                    tilt={tilt}
                    side={side}
                    focusKey={focusKey}
                    ariaLabel={t('songNotes.title')}
                    testId="scratchpad-comments-sheet"
                    playLabel={t('scratchpad.play')}
                    currentLabel={t('scratchpad.nowPlaying')}
                    onPlay={play}
                    onActivate={activate}
                    selectionActions={selectionActions}
                    onEscape={onEscape}
                />
            )}
        </>
    );
};

export default ScratchpadCommentsSheet;
