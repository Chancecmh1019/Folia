import React from 'react';
import type { LucideIcon } from 'lucide-react';
import type { PonderRelativeRect } from '../../../types/ponder';
import { relativeRectStyle } from './relativeRectStyle';
import {
    BRAVAIS_WALL_LEFT,
    BRAVAIS_WALL_RIGHT,
    bravaisWallTileRect,
    type BravaisWallTile,
} from './ponderBravaisSeamGeometry';

// src/components/ponder/surfaces/ponderBravaisSeamParts.tsx
// bravais 資訊條教程的合成介面零件：兩半面牆、縫的紙、豎排「字」、縫裡的圖示按鈕。
//
// 不 import bravais 自己的元件或 CSS：components 層不反向依賴 library/suites（分層邊界），
// 而且教程畫的是輪廓不是業務狀態。豎排文字畫成一列小方塊 —— 換語言也成立，
// 又比一根豎條更像「一個字一個字豎著寫」，這正是這條縫在排版上最認得出的地方。

export type BravaisSeamColors = { accent: string; line: string; outline: string };

/** 縫的紙色：比牆底淺一檔的深色紙，帶外陰影 —— 真實縫比牆面高出一層。 */
export const BRAVAIS_SEAM_PAPER = 'rgba(32,32,36,0.98)';
/** 縫裡的墨色：豎排的「字」用它，比佔位條亮得多 —— 頁籤和標題在真實介面裡是讀得清的字，不是底紋。 */
export const BRAVAIS_SEAM_INK = 'rgba(244,244,245,0.82)';
/** 浮在縫上的選單 / 平臺列表：不透明，比紙再亮一點。 */
export const BRAVAIS_SEAM_POPUP = 'rgba(44,44,50,1)';

/**
 * 豎排的一串字：count 個小方塊，size 是每個方塊相對容器寬度的比例（或固定 px）。
 * 百分比的 size 時自己撐滿容器的寬度：按內容收縮的話百分比無處可依，方塊會縮成 0。
 */
export const VerticalGlyphs: React.FC<{
    count: number;
    size: string;
    color: string;
    opacity?: number;
    /** 方塊之間的間距。用 px：容器高度按內容定，百分比的間距會算成 0。 */
    gap?: string;
    className?: string;
}> = ({ count, size, color, opacity = 0.85, gap = '3px', className = '' }) => (
    <span className={`flex flex-col items-center ${size.endsWith('%') ? 'w-full' : ''} ${className}`} style={{ gap }}>
        {Array.from({ length: count }, (_, index) => (
            <span key={index} className="block shrink-0 rounded-[22%]" style={{ width: size, aspectRatio: '1 / 1', backgroundColor: color, opacity }} />
        ))}
    </span>
);

/** 橫排的一串字（「書庫」、麵包屑裡的層名）。 */
export const HorizontalGlyphs: React.FC<{ count: number; height: string; color: string; opacity?: number }> = ({ count, height, color, opacity = 0.8 }) => (
    <span className="flex h-full items-center gap-[2px]">
        {Array.from({ length: count }, (_, index) => (
            <span key={index} className="block shrink-0 rounded-[22%]" style={{ height, aspectRatio: '1 / 1', backgroundColor: color, opacity }} />
        ))}
    </span>
);

/** 一行橫排的文字佔位。 */
export const TextBar: React.FC<{ width: string; color: string; className?: string; opacity?: number }> = ({ width, color, className = 'h-1.5', opacity = 1 }) => (
    <span className={`block rounded-full ${className}`} style={{ width, backgroundColor: color, opacity }} />
);

/** 縫裡的方形圖示按鈕（工具格、書脊上那一列）。 */
export const SeamIcon: React.FC<{
    rect: PonderRelativeRect;
    icon: LucideIcon;
    marker?: string;
    pressed?: boolean;
    accent?: string;
    outline?: string;
}> = ({ rect, icon: Icon, marker, pressed, accent, outline }) => (
    <span
        {...(marker ? { [marker]: true } : {})}
        className="flex items-center justify-center rounded-[28%]"
        style={{
            ...relativeRectStyle(rect),
            backgroundColor: pressed ? 'rgba(255,255,255,0.12)' : undefined,
            boxShadow: pressed && outline ? `inset 0 0 0 1px ${outline}` : undefined,
            color: pressed ? accent : undefined,
        }}
    >
        <Icon className="h-[46%] w-[46%] opacity-75" />
    </span>
);

/** 一張磁貼：海報底色、左上角的種類小牌、左下角的標題與副標題。 */
const WallTile: React.FC<{ rect: PonderRelativeRect; colors: BravaisSeamColors; accent?: boolean; blank?: boolean; linked?: boolean }> = ({
    rect,
    colors,
    accent,
    blank,
    linked,
}) => (
    <span
        data-ponder-bravais-tile={blank ? 'wall' : 'content'}
        className="overflow-hidden rounded-[3px] border"
        style={{
            ...relativeRectStyle(rect),
            borderColor: linked ? colors.accent : colors.outline,
            boxShadow: linked ? `0 0 0 2px ${colors.accent}` : undefined,
            background: blank
                ? 'rgba(255,255,255,0.025)'
                : accent
                    ? `linear-gradient(165deg, ${colors.accent} 0%, rgba(24,24,27,0.9) 92%)`
                    : `linear-gradient(165deg, ${colors.line} 0%, rgba(24,24,27,0.85) 95%)`,
            opacity: blank ? 0.7 : accent ? 0.5 : 0.9,
        }}
    >
        {!blank && (
            <>
                <span className="absolute left-[6%] top-[6%] h-[7%] w-[26%] rounded-[2px] bg-black/40" />
                <span className="absolute bottom-[14%] left-[6%] h-[7%] w-[56%] rounded-full bg-white/35" />
                <span className="absolute bottom-[8%] left-[6%] h-[3.5%] w-[30%] rounded-full bg-white/20" />
            </>
        )}
    </span>
);

/**
 * 縫兩側的兩半面牆。seamWidth 決定兩半各讓出多少：磁貼尺寸不變，整半牆往外滑 ——
 * 換檔時畫面上是牆在讓位，而不是磁貼被擠窄。
 *
 * keep 給出時是「過濾中」的有限拼貼：只有離縫最近的那幾張還是內容，其餘翻成牆面留白。
 */
export const BravaisWall: React.FC<{
    colors: BravaisSeamColors;
    seamWidth: number;
    /** 換頁籤之後那面牆：同樣的格子，換一批亮的磁貼。 */
    variant?: 'a' | 'b';
    keep?: { left: readonly number[]; right: readonly number[] };
    linked?: { side: 'left' | 'right'; index: number };
}> = ({ colors, seamWidth, variant = 'a', keep, linked }) => {
    const accentOf = (tile: BravaisWallTile, index: number) => (variant === 'a' ? tile.accent : index % 4 === 1);
    const tiles = (side: 'left' | 'right', pattern: readonly BravaisWallTile[]) => pattern.map((tile, index) => (
        <WallTile
            key={`${side}-${index}`}
            rect={bravaisWallTileRect(tile, side, seamWidth)}
            colors={colors}
            accent={keep ? keep[side].indexOf(index) === 0 : accentOf(tile, index)}
            blank={keep ? !keep[side].includes(index) : false}
            linked={linked?.side === side && linked.index === index}
        />
    ));
    return (
        <div className="absolute inset-0" data-ponder-bravais-wall={seamWidth === 0 ? 'closed' : 'split'}>
            {tiles('left', BRAVAIS_WALL_LEFT)}
            {tiles('right', BRAVAIS_WALL_RIGHT)}
        </div>
    );
};

/** 右下角那顆牆面工具按鈕（與 Lattice 同一顆）。 */
export const WallToolsButton: React.FC<{ rect: PonderRelativeRect; icon: LucideIcon; outline: string; pressed?: boolean }> = ({ rect, icon: Icon, outline, pressed }) => (
    <span
        data-ponder-bravais-tools-button
        className="flex items-center justify-center rounded-full border"
        style={{ ...relativeRectStyle(rect), borderColor: outline, backgroundColor: pressed ? 'rgba(255,255,255,0.16)' : 'rgba(9,9,11,0.85)' }}
    >
        <Icon className="h-[46%] w-[46%] opacity-75" />
    </span>
);

/** 縫本身：一條豎貫整頁的紙，帶外陰影。children 按縫的 0..1 座標擺。 */
export const SeamPaper: React.FC<{ rect: PonderRelativeRect; outline: string; marker: string; children?: React.ReactNode }> = ({
    rect,
    outline,
    marker,
    children,
}) => (
    <div
        {...{ [marker]: true }}
        data-ponder-bravais-seam
        style={{
            ...relativeRectStyle(rect),
            backgroundColor: BRAVAIS_SEAM_PAPER,
            boxShadow: `0 0 0 1px ${outline}, 0 0 22px rgba(0,0,0,0.55)`,
        }}
    >
        {children}
    </div>
);
