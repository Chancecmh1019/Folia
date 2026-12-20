import React, { useState, type MouseEvent } from 'react';
import { Check, Maximize2, MoreHorizontal, Pause, Play, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { YtmUploadPageAction } from '../../../components/shared/YtmUploadPageAction';
import { WallTitle } from '../../../components/wall/WallTitle';
import { PlayerState } from '../../../types';
import { selectDisplayPlayerState, usePlaybackStore } from '../../../stores/usePlaybackStore';
import { resolvePlaybackSurface, usePlaybackEntryViewStore } from '../../../stores/usePlaybackEntryViewStore';
import type { BravaisItem } from './bravaisLayer';
import type { BravaisEntryMenuItem } from './bravaisSeamModels';
import BravaisTileQuickActions from './BravaisTileQuickActions';

// src/library/suites/bravais/BravaisFocusCardBody.tsx
// 聚焦卡（6×6 就地展開的歌曲卡，設計稿 §7「聚焦卡」）的文字區：大標題，可點的歌手 / 專輯連結與時長，底部兩個按鈕
// 「立即播放」「加入佇列」（已在佇列時是「✓ 已在佇列」）。立即播放之後去哪由 folia 的「播放進入檢視」決定
// （宿主的播放埠），這裡不另做原地播放。連結能不能點由 surface 判定（core 的 trackLinks 規則）。
// 實測意見回饋 1：「立即播放」改成與 Lattice 展開海報同樣的純圖示按鈕（無文字，可訪問名與 title 仍是「立即播放」）；
// 佇列按鈕在「已在佇列」時懸停 / 鍵盤聚焦顯示「插入佇列」——點它走的是應用的入隊規則（applyQueueAddBehavior），
// 已在佇列裡的歌會被挪到隊尾或下一首（按播放設定裡的「加入佇列的預設位置」），並不是什麼都不做。正在播放的那首點了不動，不換文案。
// 實測意見回饋 fb3：正在播放的那張卡上，播放鍵變成暫停 / 繼續（宿主的播放開關，同一個純圖示按鈕；Enter 同樣），旁邊多一個
// 同族的純圖示「進入」按鈕——按「播放後進入的檢視」去 Lattice 或播放頁（「留在原處」時去播放頁）。只有展開的這一張訂閱
// 播放狀態與那項設定（離散值，暫停 / 繼續時才重渲染）。

export type BravaisFocusCardActions = {
    play: (slotKey: string) => void;
    enqueue: (slotKey: string) => void;
    /** 歌曲卡片上懸浮的兩顆（BravaisTileQuickActions）：能不能做、做。 */
    canCollect: (itemKey: string) => boolean;
    collect: (slotKey: string) => void;
    canSaveToPlaylist: (itemKey: string) => boolean;
    saveToPlaylist: (slotKey: string) => void;
    canOpenAlbum: (itemKey: string) => boolean;
    openAlbum: (slotKey: string) => void;
    canOpenArtist: (itemKey: string, index: number) => boolean;
    openArtist: (slotKey: string, index: number) => void;
    /** B7：卡片右上角「⋯」裡的條目動作（移出歌單 / 不喜歡、手動匹配、加入歌單）。 */
    menuFor: (itemKey: string) => readonly BravaisEntryMenuItem[];
    runMenu: (slotKey: string, actionId: string) => void;
    /** 懸停磁貼（列表面板開著時聯動高亮列表行）。 */
    hover: (slotKey: string | null) => void;
    /** fb3：宿主給了播放開關——正在播放的那首上，play 是暫停 / 繼續（按鈕按播放狀態畫）。 */
    togglesCurrent: boolean;
    /** fb3：進入播放檢視（宿主給了才有）；只畫在正在播放的那張卡上。 */
    enterPlayback?: () => void;
};

type BravaisFocusCardBodyProps = {
    slotKey: string;
    item: BravaisItem;
    queued: boolean;
    /** 這張是正在播放的那首（它在佇列裡，但入隊對它不起作用）。 */
    current: boolean;
    titleWidth: number;
    actions: BravaisFocusCardActions;
};

/** 按鈕上的點選不冒泡到磁貼（磁貼的點選是「展開 / 開啟」）。 */
const handled = (run: () => void) => (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    run();
};

const BravaisFocusCardBody: React.FC<BravaisFocusCardBodyProps> = ({ slotKey, item, queued, current, titleWidth, actions }) => {
    const { t } = useTranslation();
    const artists = item.artists ?? [];
    const canOpenAlbum = Boolean(item.album) && actions.canOpenAlbum(item.key);
    // B7：右上角「⋯」——條目動作（宣告 ∩ 控制器能力，由 surface 給出；沒有就不顯示）。
    const menu = actions.menuFor(item.key);
    const [isMenuOpen, setIsMenuOpen] = useState(false);
    const toggles = current && actions.togglesCurrent;
    const isPlaying = usePlaybackStore(state => toggles && selectDisplayPlayerState(state) === PlayerState.PLAYING);
    const entersLattice = usePlaybackEntryViewStore(state => resolvePlaybackSurface(state.playbackEntryView) === 'lattice');
    const playLabel = toggles
        ? t(isPlaying ? 'libraryBravais.pausePlayback' : 'libraryBravais.resumePlayback')
        : t('libraryBravais.playNow');
    const enterLabel = t(entersLattice ? 'libraryBravais.enterLattice' : 'libraryBravais.enterPlayer');
    return (
        <>
        <BravaisTileQuickActions slotKey={slotKey} item={item} actions={actions} beside={menu.length > 0 ? 'more' : undefined} />
        {menu.length > 0 && (
            <span className="bravais-focus-more">
                <button
                    type="button"
                    className="bravais-chrome-button bravais-focus-more-toggle"
                    data-bravais-action="more"
                    aria-expanded={isMenuOpen}
                    aria-label={t('libraryBravaisCollection.more')}
                    title={t('libraryBravaisCollection.more')}
                    onClick={handled(() => setIsMenuOpen(open => !open))}
                >
                    <MoreHorizontal aria-hidden />
                </button>
                {isMenuOpen && (
                    <span className="bravais-focus-menu" role="menu" data-bravais-focus-menu={item.key}>
                        {menu.map(entry => (
                            <button
                                key={entry.id}
                                type="button"
                                role="menuitem"
                                className={entry.danger ? 'is-danger' : undefined}
                                data-bravais-action={entry.id}
                                onClick={handled(() => {
                                    setIsMenuOpen(false);
                                    actions.runMenu(slotKey, entry.id);
                                })}
                            >
                                {entry.label}
                            </button>
                        ))}
                    </span>
                )}
            </span>
        )}
        <span className="lattice-poster-copy bravais-focus-copy" data-bravais-focus-card={item.key}>
            <WallTitle title={item.title} expanded targetPosterWidth={titleWidth} />
            <span className="bravais-focus-links">
                {artists.map((name, index) => (
                    <React.Fragment key={`${index}:${name}`}>
                        {index > 0 && <i>,</i>}
                        {actions.canOpenArtist(item.key, index) ? (
                            <button type="button" data-bravais-action="open-artist" onClick={handled(() => actions.openArtist(slotKey, index))}>
                                {name}
                            </button>
                        ) : <span>{name}</span>}
                    </React.Fragment>
                ))}
                {item.album && (
                    <>
                        {artists.length > 0 && <i>·</i>}
                        {canOpenAlbum ? (
                            <button type="button" data-bravais-action="open-album" onClick={handled(() => actions.openAlbum(slotKey))}>
                                {item.album}
                            </button>
                        ) : <span>{item.album}</span>}
                    </>
                )}
                {item.durationLabel && (
                    <>
                        <i>·</i>
                        <span className="tabular-nums">{item.durationLabel}</span>
                    </>
                )}
            </span>
            <span className="bravais-focus-actions">
                {item.uploadPageUrl && <YtmUploadPageAction url={item.uploadPageUrl} t={t} />}
                <button
                    type="button"
                    className="bravais-chrome-button is-icon"
                    data-bravais-action="play"
                    data-bravais-playback={toggles ? (isPlaying ? 'playing' : 'paused') : undefined}
                    disabled={item.unavailable && !toggles}
                    aria-label={playLabel}
                    title={playLabel}
                    onClick={handled(() => actions.play(slotKey))}
                >
                    {toggles && isPlaying ? <Pause fill="currentColor" aria-hidden /> : <Play fill="currentColor" aria-hidden />}
                </button>
                {current && actions.enterPlayback && (
                    <button
                        type="button"
                        className="bravais-chrome-button is-icon"
                        data-bravais-action="enter"
                        data-bravais-enter={entersLattice ? 'lattice' : 'player'}
                        aria-label={enterLabel}
                        title={enterLabel}
                        onClick={handled(() => actions.enterPlayback?.())}
                    >
                        <Maximize2 aria-hidden />
                    </button>
                )}
                <button
                    type="button"
                    className={`bravais-chrome-button${queued && !current ? ' has-hover-label' : ''}`}
                    data-bravais-action="enqueue"
                    data-bravais-queued={queued || undefined}
                    disabled={item.unavailable || Boolean(item.uploadPageUrl)}
                    onClick={handled(() => actions.enqueue(slotKey))}
                >
                    {queued && !current ? (
                        // 兩種文案疊在同一格里（寬度取兩者較寬的），懸停 / 聚焦時換顯示；藏著的那份 visibility:hidden，不進可訪問名。
                        <span className="bravais-enqueue-labels">
                            <span className="bravais-enqueue-rest"><Check aria-hidden />{t('libraryBravais.inQueue')}</span>
                            <span className="bravais-enqueue-hover"><Plus aria-hidden />{t('libraryBravais.insertIntoQueue')}</span>
                        </span>
                    ) : (
                        <>
                            {queued ? <Check aria-hidden /> : <Plus aria-hidden />}
                            {queued ? t('libraryBravais.inQueue') : t('libraryBravais.addToQueue')}
                        </>
                    )}
                </button>
            </span>
        </span>
        </>
    );
};

export default BravaisFocusCardBody;
