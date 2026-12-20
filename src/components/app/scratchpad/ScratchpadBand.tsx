import React, { memo, useMemo } from 'react';
import type { ScratchpadTab } from '../../../stores/useScratchpadStore';
import { selectDisplaySong, usePlaybackStore } from '../../../stores/usePlaybackStore';
import { scratchpadCoverUrl } from './scratchpadCover';
import { getPlaybackSongKey } from '../../../utils/appPlaybackGuards';
import ScratchpadShape from './ScratchpadShape';
import {
    SCRATCHPAD_PANEL_BAND_DECOS,
    SCRATCHPAD_TAB_SHAPES,
    scatterBandDecos,
    scatterSlimDecos,
    scratchpadShapeClipPath,
    type ScratchpadDeco,
    type ScratchpadShapeKind,
} from './scratchpadLook';

// src/components/app/scratchpad/ScratchpadBand.tsx
// 米白的資訊條（設計稿 F）：計數斜塊、編號、標題；條內紋理（速記簿網點、歷史 60° 斜線、佇列上下兩排短刻度，標題那一段漸隱）；
// 標題右邊的空白裡撒一組這一頁的幾何體——實心、線框、墨色、鏤空，和幾張裁成這個形狀的佇列封面（接下來要放的幾首）。
// 兩種：左緣面板頂上那條（panel，縮成面板寬、右端探出面板）與展開整頁的那條（full，橫貫整張紙，右端是這一頁的按鈕，
// 按鈕由這一頁自己經 actionsRef 那個空位畫進來）。另有收起的細紙帶（ScratchpadSlim）：另外兩頁壓在底部，點它換過去。
// 紋理與顏色在 scratchpad.css（按抽屜上的 data-page 換）。

type ScratchpadBandProps = {
    tab: ScratchpadTab;
    /** 01 / 02 / 03。 */
    index: string;
    title: string;
    count: number;
    /** panel：左緣面板頂上；full：展開整頁；row：三行總覽裡的一行。 */
    variant?: 'panel' | 'full' | 'row';
    /** 展開整頁與三行總覽：標題下面一行小字（這一頁的說明）。 */
    meta?: string;
    /** 展開整頁與三行總覽：條的寬度（整張紙那麼寬），裝飾按它撒。 */
    width?: number;
    /** 展開整頁：右端按鈕的空位。 */
    actionsRef?: React.Ref<HTMLDivElement>;
    /** 編號後面那個帶下劃線的連結：展開整頁裡是「‹ 三行總覽」，三行總覽裡是「展開整頁 ›」。 */
    link?: { label: string; onClick: () => void };
};

/** 裝飾用的封面：正在放的那首之後的幾首（沒有正在放的就從頭），有封面的取前 limit 張。 */
const useUpcomingCovers = (limit: number): string[] => {
    const playQueue = usePlaybackStore(state => state.playQueue);
    const displaySong = usePlaybackStore(selectDisplaySong);
    const displayKey = displaySong ? getPlaybackSongKey(displaySong) : null;
    return useMemo(() => {
        const current = displayKey === null ? -1 : playQueue.findIndex(song => getPlaybackSongKey(song) === displayKey);
        const covers: string[] = [];
        for (let index = current + 1; index < playQueue.length && covers.length < limit; index += 1) {
            const url = scratchpadCoverUrl(playQueue[index], 160);
            if (url) covers.push(url);
        }
        return covers;
    }, [displayKey, limit, playQueue]);
};

const decoStyle = (item: ScratchpadDeco): React.CSSProperties => ({
    left: item.x,
    top: item.y,
    width: item.size,
    height: item.size,
    transform: item.rotate ? `rotate(${item.rotate}deg)` : undefined,
});

const DECO_FILL: Record<Exclude<ScratchpadDeco['style'], 'image'>, string> = {
    fill: 'var(--scratchpad-mark)',
    ink: 'var(--scratchpad-ink)',
    hollow: 'var(--scratchpad-hollow)',
    wire: 'none',
};

/** 一組裝飾：封面不夠時，那一顆換成墨色的幾何體。 */
const Decos: React.FC<{ shape: ScratchpadShapeKind; decos: readonly ScratchpadDeco[]; covers: readonly string[] }> = ({ shape, decos, covers }) => {
    let coverIndex = 0;
    return (
        <>
            {decos.map((item, key) => {
                const cover = item.style === 'image' && covers.length > 0 ? covers[coverIndex++ % covers.length] : undefined;
                if (cover) {
                    return (
                        <span key={key} className="scratchpad-band-deco is-cover" aria-hidden="true" style={{ ...decoStyle(item), clipPath: scratchpadShapeClipPath(shape, item.size) }}>
                            <img src={cover} alt="" loading="lazy" decoding="async" draggable={false} />
                        </span>
                    );
                }
                const style = item.style === 'image' ? 'ink' : item.style;
                return (
                    <ScratchpadShape
                        key={key}
                        kind={shape}
                        size={item.size}
                        className="scratchpad-band-deco"
                        style={{ position: 'absolute', ...decoStyle(item) }}
                        fill={DECO_FILL[style]}
                        stroke={style === 'wire' ? 'var(--scratchpad-ink)' : undefined}
                        strokeWidth={style === 'wire' ? 2 : undefined}
                    />
                );
            })}
        </>
    );
};

const ScratchpadBand: React.FC<ScratchpadBandProps> = ({ tab, index, title, count, variant = 'panel', meta, width = 0, actionsRef, link }) => {
    const shape = SCRATCHPAD_TAB_SHAPES[tab];
    const full = variant === 'full';
    const wide = variant !== 'panel';
    const covers = useUpcomingCovers(wide ? 6 : 3);
    // 寬度按 40px 一檔取整再撒：視窗拖動改變大小時裝飾不跟著每個畫素重排。
    const widthStep = Math.round(width / 40) * 40;
    const decos = useMemo(
        () => (variant === 'panel' ? SCRATCHPAD_PANEL_BAND_DECOS[tab] : scatterBandDecos(tab, widthStep, variant)),
        [tab, variant, widthStep],
    );
    return (
        <div className={`scratchpad-band-wrap is-${variant}`}>
            <div className={`scratchpad-band is-${variant}`} data-testid="scratchpad-band" role="region" aria-label={title}>
                <span className="scratchpad-band-texture" aria-hidden="true" />
                {wide && <span className="scratchpad-band-skew" aria-hidden="true" />}
                <Decos shape={shape} decos={decos} covers={covers} />
                <div className="scratchpad-band-head">
                    <span className="scratchpad-band-count"><span>{count}</span></span>
                    <span className="scratchpad-band-heading">
                        <span className="scratchpad-band-index">
                            <span aria-hidden="true">{index}</span>
                            {link && <button type="button" className="scratchpad-band-link" onClick={link.onClick}>{link.label}</button>}
                        </span>
                        {wide ? <h2 className="scratchpad-band-title">{title}</h2> : <span className="scratchpad-band-title">{title}</span>}
                        {wide && meta && <span className="scratchpad-band-meta">{meta}</span>}
                    </span>
                </div>
                {full && <div className="scratchpad-band-actions" ref={actionsRef} />}
            </div>
        </div>
    );
};

type ScratchpadSlimProps = {
    tab: ScratchpadTab;
    index: string;
    title: string;
    countLabel: string;
    /** 右端「展開整頁 ›」的字（左緣面板裡不顯示，scratchpad.css）。 */
    openLabel: string;
    /** 讀屏唸的名字；預設是「展開整頁 · 標題」（面板裡點它是換頁，交進來「標題 · 首數」）。 */
    ariaLabel?: string;
    onOpen: (tab: ScratchpadTab) => void;
};

/**
 * 收起的資訊條：一條細紙帶，整條是換到那一頁的按鈕。展開整頁裡壓在左下角，左緣面板裡壓在底部；
 * 字、裝飾、紋理按 --scratchpad-slim-shift 往左挪（面板裡 160px，展開、收起時跟著紙變，見 scratchpadPaper.ts）。
 */
export const ScratchpadSlim: React.FC<ScratchpadSlimProps> = memo(({ tab, index, title, countLabel, openLabel, ariaLabel, onOpen }) => {
    const shape = SCRATCHPAD_TAB_SHAPES[tab];
    const decos = useMemo(() => scatterSlimDecos(tab), [tab]);
    return (
        <button type="button" className="scratchpad-slim" data-page={tab} data-scratchpad-slim={tab} aria-label={ariaLabel ?? `${openLabel} · ${title}`} onClick={() => onOpen(tab)}>
            <span className="scratchpad-band-texture" aria-hidden="true" />
            <Decos shape={shape} decos={decos} covers={[]} />
            <span className="scratchpad-slim-head">
                <ScratchpadShape kind={shape} size={14} fill="var(--scratchpad-mark)" />
                <span className="scratchpad-band-index">{index}</span>
                <span className="scratchpad-slim-title">{title}</span>
                <span className="scratchpad-slim-count">{countLabel}</span>
                <span className="scratchpad-slim-open">{openLabel} ›</span>
            </span>
        </button>
    );
});
ScratchpadSlim.displayName = 'ScratchpadSlim';

export default memo(ScratchpadBand);
