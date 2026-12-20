import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2 } from 'lucide-react';
import type { FoliaPlaylistSummary, FoliaPlaylistOrigin } from '../../types/foliaPlaylist';
import type { FoliaPlayViaTarget } from '../../library/core/foliaPlaylist/foliaPlaylist.contract';
import { createFoliaPlaylistPort } from '../../library/app/createFoliaPlaylistPort';
import {
    collectionOfFoliaOrigin,
    describeFoliaOrigin,
    isAbortError,
    readFoliaOriginSongs,
    resolveFoliaOriginSourceState,
    type FoliaOriginReadProgress,
} from '../../library/app/foliaOriginSongs';
import { readTrackSourcesVersion, subscribeTrackSources } from '../../services/foliaPlaylist/trackSourceState';
import { setStatusMessage } from '../../stores/useStatusMessageStore';
import { FoliaNothingToSaveError, foliaOriginNeedsConfirmation } from '../../utils/foliaPlaylistTransfer';
import { SheetButton } from '../shared/Sheet';
import ThemedDialog from '../shared/ThemedDialog';
import type { FoliaTransferRequest } from './foliaPlaylistDialogStore';
import {
    describeFoliaNothingSavable,
    describeFoliaOriginUnreadable,
    describeFoliaProvenance,
    describeFoliaRefreshResult,
    describeFoliaSaveResult,
    describePlayViaUnavailable,
    getFoliaSourceLabel,
} from './foliaTransferText';

// src/components/folia-playlists/FoliaTransferDialog.tsx
// 轉存的對話方塊，兩種用法共用一個：
// - 把一張平臺歌單 / 專輯存成 Folia 歌單：歌單名（預設原名）、「改由……播放」的選擇；
// - 轉存來的歌單從原歌單更新：寫著出處，可以改「改由……播放」的選擇。
// 確認之後讀原歌單（一頁頁讀，報進度）、問目標音源（服務層分批問，有時限），這段時間對話方塊顯示進行中的狀態，
// 可以取消：取消就關掉，已經發出去的請求答回來也不再寫任何東西。結果用應用的狀態提示說。
// 「改由……播放」只列聲明瞭能替這個來源答「對應歌曲」的音源；沒配好的列出來但置灰並寫明原因；一個都沒有時不顯示這一項。

const port = createFoliaPlaylistPort();

type Props = {
    request: FoliaTransferRequest;
    /** 更新時用：這張歌單此刻的樣子（開啟對話方塊那一刻就不在了的話，對話方塊不畫）。 */
    playlists: readonly FoliaPlaylistSummary[];
    isDaylight: boolean;
    onClose: () => void;
};

type Phase =
    | { step: 'choose' }
    | { step: 'reading'; progress: FoliaOriginReadProgress | null }
    | { step: 'writing' };

/** 沒選目標音源（按原來的來源播放）在單選裡的值。 */
const KEEP_ORIGIN = '';

const usePlayViaTargets = (originSourceId: string): FoliaPlayViaTarget[] => {
    // 同步讀此刻的狀態；訂閱只是為了音源增減、開關、配置變了時重畫一遍、重讀一遍（列表很短，不值得快取）。
    useSyncExternalStore(subscribeTrackSources, readTrackSourcesVersion);
    return port.getPlayViaTargets(originSourceId);
};

const FoliaTransferDialog: React.FC<Props> = ({ request, playlists, isDaylight, onClose }) => {
    const { t, i18n } = useTranslation();
    // 開啟那一刻的歌單與出處：對話方塊開著的時候歌單被別處改了也不換（寫的時候服務層按歌單此刻的條目算）。
    const [playlist] = useState<FoliaPlaylistSummary | null>(() => (
        request.mode === 'refresh' ? playlists.find(item => item.id === request.playlistId) ?? null : null
    ));
    const [origin] = useState<Pick<FoliaPlaylistOrigin, 'sourceId' | 'collectionId' | 'name' | 'collectionType' | 'collectionData'> | null>(() => (
        request.mode === 'save' ? describeFoliaOrigin(request.collection) : playlist?.origin ?? null
    ));
    const originSourceId = origin?.sourceId ?? '';
    const targets = usePlayViaTargets(originSourceId);
    const rememberedPlayVia = playlist?.origin?.playVia ?? KEEP_ORIGIN;
    const [name, setName] = useState(() => (request.mode === 'save' ? request.collection.name : playlist?.name ?? ''));
    // 出處是讀入的檔案說的、還沒確認過：對話方塊裡寫明會向哪個音源讀哪張歌單，點「確認並更新」才記下確認並去讀。
    const needsOriginConfirmation = request.mode === 'refresh' && foliaOriginNeedsConfirmation(playlist?.origin);
    const [playVia, setPlayVia] = useState(rememberedPlayVia);
    const [phase, setPhase] = useState<Phase>({ step: 'choose' });
    const abortRef = useRef<AbortController | null>(null);
    // 關掉對話方塊（含取消）時讓進行中的那一趟停在動筆之前。
    useEffect(() => () => abortRef.current?.abort(), []);

    // 要更新的歌單已經不在了（或者它不是轉存來的）：沒有可畫的，把請求收掉。
    const isInvalid = !origin || (request.mode === 'refresh' && !playlist);
    useEffect(() => {
        if (isInvalid) onClose();
    }, [isInvalid, onClose]);

    if (!origin || isInvalid) return null;

    // 上次記著的目標音源現在已經不在可選的裡面（模組卸了、停用了）：仍然列出來，寫明現在問不了。
    const options: FoliaPlayViaTarget[] = rememberedPlayVia && !targets.some(target => target.sourceId === rememberedPlayVia)
        ? [...targets, { sourceId: rememberedPlayVia, unavailable: resolveFoliaOriginSourceState(rememberedPlayVia) === 'source-off' ? 'switched-off' : 'not-registered' }]
        : targets;
    const isBusy = phase.step !== 'choose';
    const chosenPlayVia = playVia || undefined;
    const trimmedName = name.trim();

    const run = async () => {
        if (isBusy) return;
        if (request.mode === 'save' && !trimmedName) return;
        const controller = new AbortController();
        abortRef.current = controller;
        const { signal } = controller;
        const onProgress = (progress: FoliaOriginReadProgress) => {
            if (!signal.aborted) setPhase({ step: 'reading', progress });
        };
        setPhase({ step: 'reading', progress: null });
        try {
            if (request.mode === 'save') {
                const songs = await readFoliaOriginSongs(request.collection, { signal, onProgress });
                if (signal.aborted) return;
                // 原歌單讀回來是空的：不建一張空歌單，說一聲，留在對話方塊裡。
                if (songs.length === 0) {
                    setStatusMessage({ type: 'error', text: t('foliaTransfer.savedNothing') });
                    setPhase({ step: 'choose' });
                    return;
                }
                setPhase({ step: 'writing' });
                const { playlist: saved, result } = await port.saveCollection({ name: trimmedName, songs, origin, playVia: chosenPlayVia, signal });
                // 寫成了就照實說，哪怕取消踩在動筆之後（那時已經攔不住了）。
                setStatusMessage(describeFoliaSaveResult(result, saved.name, chosenPlayVia, t));
            } else if (playlist) {
                if (needsOriginConfirmation && !(await port.confirmOrigin(playlist.id, origin))) {
                    setStatusMessage({ type: 'error', text: t('foliaTransfer.failed'), note: t('foliaTransfer.nothingWritten') });
                    onClose();
                    return;
                }
                const answer = await port.refreshFromOrigin(
                    playlist.id,
                    async stored => {
                        const songs = await readFoliaOriginSongs(collectionOfFoliaOrigin(stored), { signal, onProgress });
                        if (!signal.aborted) setPhase({ step: 'writing' });
                        return songs;
                    },
                    // 沒改選擇就不傳：服務層沿用歌單上記著的那個。
                    { signal, ...(playVia === rememberedPlayVia ? {} : { playVia: chosenPlayVia ?? null }) },
                );
                setStatusMessage(answer
                    ? describeFoliaRefreshResult(answer.result, answer.playlist.name, answer.playlist.origin?.playVia, t)
                    : { type: 'error', text: t('foliaTransfer.failed'), note: t('foliaTransfer.nothingWritten') });
            }
            // 取消的那一趟對話方塊早就關了；這時再關，關掉的可能是之後開啟的另一個。
            if (!signal.aborted) onClose();
        } catch (error) {
            // 取消的：對話方塊已經關了，什麼都沒寫，不用再說。
            if (signal.aborted || isAbortError(error)) return;
            // 一首都放不進歌單（全是舞臺歌）：服務層沒有建歌單，照實說，留在對話方塊裡。
            if (error instanceof FoliaNothingToSaveError) {
                setStatusMessage(describeFoliaNothingSavable(error, t));
                setPhase({ step: 'choose' });
                return;
            }
            console.warn('[FoliaPlaylist] The transfer failed', error);
            setStatusMessage(describeFoliaOriginUnreadable(error, originSourceId, t));
            setPhase({ step: 'choose' });
        }
    };

    const cancel = () => {
        abortRef.current?.abort();
        onClose();
    };

    const sourceLabel = getFoliaSourceLabel(originSourceId, t);
    const progressText = (() => {
        if (phase.step === 'reading') {
            if (!phase.progress) return t('foliaTransfer.reading', { source: sourceLabel });
            return typeof phase.progress.total === 'number' && phase.progress.total > 0
                ? t('foliaTransfer.readingProgress', { loaded: phase.progress.loaded, total: phase.progress.total })
                : t('foliaTransfer.readingCount', { loaded: phase.progress.loaded });
        }
        if (phase.step === 'writing') {
            return chosenPlayVia
                ? t('foliaTransfer.asking', { source: getFoliaSourceLabel(chosenPlayVia, t) })
                : t('foliaTransfer.writing');
        }
        return '';
    })();

    const provenance = request.mode === 'refresh' && playlist?.origin
        ? describeFoliaProvenance(playlist.origin, t, i18n.language)
        : origin.collectionType === 'album'
            ? t('foliaTransfer.fromAlbum', { source: sourceLabel, name: origin.name })
            : t('foliaTransfer.fromPlaylist', { source: sourceLabel, name: origin.name });

    // 單選組的鍵盤約定：焦點只落在選中的那一項上，上下左右在能選的項之間換。
    const selectableValues = [KEEP_ORIGIN, ...options.filter(target => !target.unavailable).map(target => target.sourceId)];
    const onRadioKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>) => {
        const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1
            : event.key === 'ArrowUp' || event.key === 'ArrowLeft' ? -1 : 0;
        if (step === 0 || isBusy) return;
        event.preventDefault();
        const at = Math.max(selectableValues.indexOf(playVia), 0);
        setPlayVia(selectableValues[(at + step + selectableValues.length) % selectableValues.length] ?? KEEP_ORIGIN);
        const group = event.currentTarget.parentElement;
        window.requestAnimationFrame(() => group?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus());
    };

    const optionRow = (value: string, label: string, note: string | undefined, disabled: boolean) => {
        const checked = playVia === value;
        // 記著的那個現在問不了時仍是選中的：能看見、能改選別的，但不能重新選回它。
        const blocked = isBusy || (disabled && !checked);
        return (
            <button
                key={value || 'keep'}
                type="button"
                role="radio"
                aria-checked={checked}
                // 置灰的項不用原生 disabled：讀屏和鍵盤還要能讀到它旁邊寫的原因。
                aria-disabled={blocked}
                tabIndex={checked ? 0 : -1}
                data-folia-play-via={value || 'keep'}
                onClick={() => {
                    if (!blocked) setPlayVia(value);
                }}
                onKeyDown={onRadioKeyDown}
                className="st-row st-focus-inside st-t-fast flex min-h-10 w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors aria-[disabled=false]:hover:bg-[var(--st-fill)] aria-disabled:cursor-not-allowed aria-disabled:opacity-60"
            >
                <span
                    aria-hidden
                    className={`grid h-4 w-4 shrink-0 place-items-center rounded-full border ${checked ? 'border-[var(--st-accent)]' : 'border-[var(--st-line2)]'}`}
                >
                    {checked && <span className="h-2 w-2 rounded-full bg-[var(--st-accent)]" />}
                </span>
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] leading-5">{label}</span>
                    {note && <span className="block text-xs leading-[18px] text-[color:var(--st-t2)]">{note}</span>}
                </span>
            </button>
        );
    };

    return (
        <ThemedDialog
            isOpen
            onClose={cancel}
            isDaylight={isDaylight}
            title={request.mode === 'save' ? t('foliaTransfer.saveTitle') : t('foliaTransfer.refreshTitle')}
            description={provenance}
            size="m"
            footerNote={isBusy ? (
                <span className="flex items-center gap-2" role="status" data-folia-transfer-progress={phase.step}>
                    <Loader2 size={14} className="shrink-0 animate-spin" />
                    <span className="min-w-0">{progressText}</span>
                </span>
            ) : undefined}
            footer={(
                <>
                    <SheetButton onClick={cancel} data-folia-transfer-action="cancel">
                        {t('localMusic.cancel')}
                    </SheetButton>
                    <SheetButton
                        variant="primary"
                        onClick={() => void run()}
                        disabled={isBusy || (request.mode === 'save' && !trimmedName)}
                        data-folia-transfer-action="confirm"
                        // 更新時沒有名字框：開啟時焦點落在「更新」上，不改選擇的話按一下回車就行。
                        {...(request.mode === 'refresh' ? { 'data-autofocus': true } : {})}
                    >
                        {request.mode === 'save' ? t('foliaTransfer.saveConfirm') : needsOriginConfirmation ? t('foliaTransfer.fileOriginConfirm') : t('foliaTransfer.refreshConfirm')}
                    </SheetButton>
                </>
            )}
        >
            <div className="flex flex-col gap-4" data-folia-transfer={request.mode}>
                {request.mode === 'save' && (
                    <label className="flex flex-col gap-1.5">
                        <span className="text-xs leading-[18px] text-[color:var(--st-t2)]">{t('foliaTransfer.nameLabel')}</span>
                        <input
                            data-autofocus
                            type="text"
                            value={name}
                            disabled={isBusy}
                            onChange={event => setName(event.target.value)}
                            onKeyDown={event => {
                                if (event.key === 'Enter') {
                                    event.preventDefault();
                                    void run();
                                }
                            }}
                            placeholder={t('localMusic.enterPlaylistName')}
                            aria-label={t('localMusic.enterPlaylistName')}
                            className="st-t-fast h-9 w-full rounded-lg border border-transparent bg-[var(--st-fill)] px-3 text-[13px] text-[color:var(--st-t1)] outline-none transition-colors placeholder:text-[color:var(--st-t3)] focus:border-[var(--st-accent)] disabled:opacity-60"
                        />
                    </label>
                )}
                {options.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                        <span id="folia-transfer-play-via" className="text-xs leading-[18px] text-[color:var(--st-t2)]">{t('foliaTransfer.playViaLabel')}</span>
                        <div role="radiogroup" aria-labelledby="folia-transfer-play-via" className="flex flex-col gap-0.5">
                            {optionRow(KEEP_ORIGIN, t('foliaTransfer.playViaKeep', { source: sourceLabel }), undefined, false)}
                            {options.map(target => optionRow(
                                target.sourceId,
                                t('foliaTransfer.playViaTarget', { source: getFoliaSourceLabel(target.sourceId, t) }),
                                target.unavailable ? describePlayViaUnavailable(target.unavailable, t) : undefined,
                                Boolean(target.unavailable),
                            ))}
                        </div>
                        <p className="text-xs leading-[18px] text-[color:var(--st-t3)]">{t('foliaTransfer.playViaHint')}</p>
                    </div>
                )}
                {needsOriginConfirmation && (
                    <p className="rounded-lg bg-[var(--st-fill)] px-3 py-2 text-xs leading-[18px] text-[color:var(--st-t1)]" role="note" data-folia-transfer-file-origin>
                        {t('foliaTransfer.fileOriginNotice', { source: sourceLabel, name: origin.name || origin.collectionId, id: origin.collectionId })}
                    </p>
                )}
                {request.mode === 'refresh' && (
                    <p className="text-xs leading-[18px] text-[color:var(--st-t2)]">{t('foliaTransfer.refreshHint')}</p>
                )}
            </div>
        </ThemedDialog>
    );
};

export default FoliaTransferDialog;
