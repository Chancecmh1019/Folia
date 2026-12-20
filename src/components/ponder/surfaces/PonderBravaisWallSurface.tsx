import React from 'react';
import { ChevronDown, ChevronLeft, Mouse } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase, type PonderSurfaceStateRegistrar } from './PonderSurfaceStateLayer';
import { relativeRectStyle } from './relativeRectStyle';
import {
    BRAVAIS_ARTIST_SLOT,
    BRAVAIS_BACK_RINGS,
    BRAVAIS_ENTRANCE_WAVES,
    BRAVAIS_FOCUS_BLOCK_SLOTS,
    BRAVAIS_FOCUS_INDEX,
    BRAVAIS_FOCUS_SLOT,
    BRAVAIS_OPEN_RINGS,
    BRAVAIS_ORIGIN_SLOT,
    BRAVAIS_PAN,
    BRAVAIS_SCROLL,
    BRAVAIS_SEAM,
    BRAVAIS_SEAM_CLOSE_SHIFT,
    BRAVAIS_VISIBLE_SLOTS,
    BRAVAIS_WALL_GEOMETRY as G,
    BRAVAIS_WORLD_SLOTS,
    bravaisCollectionItem,
    bravaisHomeItem,
    bravaisRadioItem,
    bravaisWindowedItem,
    isBravaisWindowSlot,
    type BravaisSlot,
    type BravaisWallItem,
} from './ponderBravaisGeometry';
import {
    BRAVAIS_WALL_BACKGROUND,
    BravaisCollectionSeam,
    BravaisFocusCard,
    BravaisHomeSeam,
    BravaisTile,
    BravaisTiles,
    BravaisToolsButton,
    BravaisToolsPanel,
    BravaisVisualizerBackdrop,
    pageBackgroundFor,
    type BravaisLook,
} from './PonderBravaisWallParts';
import type { PonderRelativeRect } from '../../../types/ponder';

// src/components/ponder/surfaces/PonderBravaisWallSurface.tsx
// bravais 牆（教程 bravais-wall）的合成介面：基礎層是首頁那面牆（縫在正中，左右兩半各一塊），
// 每一次操作的結果預先畫成一層，時間線只寫 opacity / transform。
//
// 翻牌在真實實現裡是每張磁貼各自繞 Y 軸轉半圈、按到起點的距離錯開；這裡壓成幾「圈」，每一圈是一個結果層，
// 時間線依次放出來 —— 看到的是從起點向外一波一波換內容。圈都是疊加層：新內容的磁貼不透明，正好蓋住同位置的舊磁貼。
// 位置一律來自 ponderBravaisGeometry，與 bravaisWall.target.ts 的錨點是同一組數。

type PonderBravaisWallSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

const FULL_PAGE: PonderRelativeRect = { left: 0, top: 0, width: 1, height: 1 };
const LEFT_HALF: PonderRelativeRect = { left: 0, top: 0, width: BRAVAIS_SEAM.left, height: 1 };
const RIGHT_HALF: PonderRelativeRect = { left: BRAVAIS_SEAM.left + BRAVAIS_SEAM.width, top: 0, width: 1 - BRAVAIS_SEAM.left - BRAVAIS_SEAM.width, height: 1 };

const slotsIn = (keys: readonly string[]) => BRAVAIS_VISIBLE_SLOTS.filter(slot => keys.includes(slot.key));

/**
 * 一面牆：螢幕固定的牆面底色與光暈 + 磁貼 + 縫。
 * 平移時磁貼兩個方向都跟著走，縫只跟橫向（縫豎著貫穿整屏，縱向拖動時它不動；橫向拖動時它屬於牆，跟牆一起走）。
 */
const Wall: React.FC<{
    accent: string;
    slots: readonly BravaisSlot[];
    itemFor: (slot: BravaisSlot) => BravaisWallItem | null;
    offset?: { x: number; y: number };
}> = ({ accent, slots, itemFor, offset }) => (
    <div data-ponder-bravais-wall className="absolute inset-0" style={pageBackgroundFor(FULL_PAGE, accent)}>
        <div className="absolute inset-0" style={offset ? { transform: `translate(${offset.x * 100}%, ${offset.y * 100}%)` } : undefined}>
            <BravaisTiles slots={slots} itemFor={itemFor} accent={accent} />
        </div>
        <div className="absolute inset-0" style={offset ? { transform: `translateX(${offset.x * 100}%)` } : undefined}>
            <BravaisHomeSeam activeTab={0} accent={accent} />
        </div>
    </div>
);

/** 滾輪的示意：一隻滑鼠，下面一個向下的箭頭。 */
const WheelGlyph: React.FC = () => (
    <span
        data-ponder-bravais-wheel
        className="flex flex-col items-center justify-center rounded-full text-white/85"
        style={{ ...relativeRectStyle({ left: 0.29, top: 0.44, width: 0.04, aspect: 1.9 }), backgroundColor: 'rgba(0,0,0,0.55)' }}
    >
        <Mouse className="h-[38%] w-auto" />
        <ChevronDown className="h-[30%] w-auto animate-bounce" />
    </span>
);

/** 一塊洞：evenodd 路徑裡的一個矩形（座標系 0..1000）。 */
const holePath = (rect: PonderRelativeRect) => {
    const x = (rect.left ?? 0) * 1000;
    const y = (rect.top ?? 0) * 1000;
    const w = (rect.width ?? 0) * 1000;
    const h = (rect.height ?? 0) * 1000;
    return `M${x} ${y}h${w}v${h}h${-w}Z`;
};

/**
 * 透光檔的牆：最底下是透出來的視覺化，上面一塊實色底板只在窗位挖洞（真實實現是按塊的內聯 SVG，evenodd 路徑），
 * 再上面是磁貼。部分透明：每塊固定幾格是窗，內容跳過窗位往後排；全透明：所有內容磁貼都是窗，只留標題與壓暗。
 */
const SeeThroughWall: React.FC<{ accent: string; look: Exclude<BravaisLook, 'solid'> }> = ({ accent, look }) => {
    const holes = look === 'partial'
        ? BRAVAIS_VISIBLE_SLOTS.filter(isBravaisWindowSlot)
        : BRAVAIS_VISIBLE_SLOTS;
    return (
        <div data-ponder-bravais-look={look} className="absolute inset-0">
            <BravaisVisualizerBackdrop accent={accent} />
            <svg viewBox="0 0 1000 1000" preserveAspectRatio="none" className="absolute inset-0 h-full w-full" aria-hidden>
                <path
                    fillRule="evenodd"
                    fill={BRAVAIS_WALL_BACKGROUND}
                    d={`M0 0H1000V1000H0Z${holes.map(slot => holePath(slot.rect)).join('')}`}
                />
            </svg>
            {look === 'partial'
                ? (
                    <>
                        <BravaisTiles slots={BRAVAIS_VISIBLE_SLOTS} itemFor={bravaisWindowedItem} accent={accent} />
                        {holes.map(slot => (
                            <span
                                key={slot.key}
                                data-ponder-bravais-window={slot.key}
                                style={{ ...relativeRectStyle(slot.rect), boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.08)' }}
                            />
                        ))}
                    </>
                )
                : <BravaisTiles slots={BRAVAIS_VISIBLE_SLOTS} itemFor={bravaisHomeItem} accent={accent} clear />}
            <BravaisHomeSeam activeTab={0} accent={accent} translucent />
        </div>
    );
};

const shiftRect = (rect: PonderRelativeRect, dx: number): PonderRelativeRect => ({ ...rect, left: (rect.left ?? 0) + dx });

/** 進 Lattice 之後：縫合上（兩半牆靠攏），每張磁貼翻成佇列裡的一張海報；左上角是 Lattice 常駐的返回，右下角工具按鈕不變。 */
const LatticeWall: React.FC<{ accent: string }> = ({ accent }) => (
    <div data-ponder-bravais-lattice className="absolute inset-0" style={pageBackgroundFor(FULL_PAGE, accent)}>
        {BRAVAIS_WORLD_SLOTS.map((slot, index) => (
            <BravaisTile
                key={slot.key}
                accent={accent}
                rect={shiftRect(slot.rect, slot.half === 'left' ? BRAVAIS_SEAM_CLOSE_SHIFT : -BRAVAIS_SEAM_CLOSE_SHIFT)}
                item={{
                    kind: 'track',
                    hue: (bravaisHomeItem(slot).hue + 140) % 360,
                    number: String(index + 1).padStart(2, '0'),
                    titleWidth: 0.42 + (index % 5) * 0.07,
                }}
            />
        ))}
        <span
            className="flex items-center justify-center rounded-full"
            style={{ ...relativeRectStyle({ left: 0.02, top: 0.035, width: 0.036, square: true }), backgroundColor: 'rgba(255,255,255,0.1)' }}
        >
            <ChevronLeft className="h-[56%] w-[56%] text-white/80" />
        </span>
        <BravaisToolsButton />
    </div>
);

const homeFocusItem = bravaisHomeItem(BRAVAIS_FOCUS_SLOT);

const PonderBravaisWallSurface: React.FC<PonderBravaisWallSurfaceProps> = ({ accent, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-bravais-wall-structure style={{ backgroundColor: BRAVAIS_WALL_BACKGROUND }}>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <Wall accent={accent} slots={BRAVAIS_WORLD_SLOTS} itemFor={bravaisHomeItem} />
        </PonderSurfaceBase>

        {/* 平移是整面牆重畫一遍、差一個位移：替換基礎層，螢幕上不會同時有兩面錯開的牆。 */}
        <PonderSurfaceStateLayer state="wall-panned" registerStateNode={registerStateNode} replaces>
            <Wall accent={accent} slots={BRAVAIS_WORLD_SLOTS} itemFor={bravaisHomeItem} offset={BRAVAIS_PAN} />
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="wall-scrolled" registerStateNode={registerStateNode} replaces>
            <Wall accent={accent} slots={BRAVAIS_WORLD_SLOTS} itemFor={bravaisHomeItem} offset={BRAVAIS_SCROLL} />
            <WheelGlyph />
        </PonderSurfaceStateLayer>

        {/* 換頁籤：整牆抬起退場（兩半變回空牆面），縫裡換成新頁籤，再從左上角一波一波落回新內容。 */}
        <PonderSurfaceStateLayer state="tab-out" registerStateNode={registerStateNode}>
            {[LEFT_HALF, RIGHT_HALF].map((half, index) => (
                <span key={index} style={{ ...relativeRectStyle(half), ...pageBackgroundFor(half, accent) }} />
            ))}
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="tab-seam" registerStateNode={registerStateNode}>
            <BravaisHomeSeam activeTab={1} accent={accent} />
        </PonderSurfaceStateLayer>
        {BRAVAIS_ENTRANCE_WAVES.map((wave, index) => (
            <PonderSurfaceStateLayer key={index} state={`tab-in-${index}`} registerStateNode={registerStateNode}>
                <BravaisTiles slots={slotsIn(wave)} itemFor={bravaisRadioItem} accent={accent} />
            </PonderSurfaceStateLayer>
        ))}

        {/* 指標停在歌手上：雙色調淡出，露出原來的顏色。 */}
        <PonderSurfaceStateLayer state="artist-color" registerStateNode={registerStateNode}>
            <BravaisTile item={bravaisHomeItem(BRAVAIS_ARTIST_SLOT)} rect={BRAVAIS_ARTIST_SLOT.rect} accent={accent} colored />
        </PonderSurfaceStateLayer>

        {/* 開啟集合：起點那張原地成為 01 號，其餘從它開始一圈一圈翻成集合裡的歌；縫裡翻成集合的資訊條。 */}
        {BRAVAIS_OPEN_RINGS.map((ring, index) => (
            <PonderSurfaceStateLayer key={index} state={`open-ring-${index}`} registerStateNode={registerStateNode}>
                <BravaisTiles slots={slotsIn(ring)} itemFor={bravaisCollectionItem} accent={accent} />
            </PonderSurfaceStateLayer>
        ))}
        <PonderSurfaceStateLayer state="open-seam" registerStateNode={registerStateNode}>
            <BravaisCollectionSeam accent={accent} />
        </PonderSurfaceStateLayer>
        {/* 返回：縫裡翻回首頁，牆從縫開始往兩邊翻回去；鍵盤焦點落回當初點的那張。 */}
        <PonderSurfaceStateLayer state="back-seam" registerStateNode={registerStateNode}>
            <BravaisHomeSeam activeTab={0} accent={accent} />
        </PonderSurfaceStateLayer>
        {BRAVAIS_BACK_RINGS.map((ring, index) => (
            <PonderSurfaceStateLayer key={index} state={`back-ring-${index}`} registerStateNode={registerStateNode}>
                <BravaisTiles slots={slotsIn(ring)} itemFor={bravaisHomeItem} accent={accent} focusedKey={BRAVAIS_ORIGIN_SLOT.key} />
            </PonderSurfaceStateLayer>
        ))}

        {/* 聚焦卡：塊內讓位 —— 只有這一塊重新排，被點的歌放大成 6×6，其餘七張擠進剩下的 L 形；塊外一動不動。 */}
        <PonderSurfaceStateLayer state="focus-expanded" registerStateNode={registerStateNode}>
            <span data-ponder-bravais-block style={{ ...relativeRectStyle(G.block), ...pageBackgroundFor(G.block, accent) }} />
            {BRAVAIS_FOCUS_BLOCK_SLOTS.map((slot, index) => (index === BRAVAIS_FOCUS_INDEX ? null : (
                <BravaisTile key={slot.key} slotKey={`focus:${slot.key}`} item={bravaisHomeItem(slot)} rect={slot.rect} accent={accent} />
            )))}
            <BravaisFocusCard item={homeFocusItem} accent={accent} state="open" />
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="focus-queued" registerStateNode={registerStateNode}>
            <BravaisFocusCard item={homeFocusItem} accent={accent} state="queued" />
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="focus-playing" registerStateNode={registerStateNode}>
            <BravaisFocusCard item={homeFocusItem} accent={accent} state="playing" />
        </PonderSurfaceStateLayer>

        {/* 右下角工具按鈕不屬於牆：平移、翻牌都不動它。單獨一層常駐，不被任何結果層替換。 */}
        <PonderSurfaceStateLayer state="tools-dock" registerStateNode={registerStateNode} visible>
            <BravaisToolsButton />
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="tools-open" registerStateNode={registerStateNode}>
            <BravaisToolsButton open />
            <BravaisToolsPanel accent={accent} look="solid" />
        </PonderSurfaceStateLayer>
        {/* 透光換檔：整面牆換一次畫法（替換基礎層）；面板不收起，所以每一檔自帶一份面板，值換成新的那一檔。 */}
        <PonderSurfaceStateLayer state="look-windows" registerStateNode={registerStateNode} replaces>
            <SeeThroughWall accent={accent} look="partial" />
            <BravaisToolsButton open />
            <BravaisToolsPanel accent={accent} look="partial" />
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="look-clear" registerStateNode={registerStateNode} replaces>
            <SeeThroughWall accent={accent} look="clear" />
            <BravaisToolsButton open />
            <BravaisToolsPanel accent={accent} look="clear" />
        </PonderSurfaceStateLayer>
        <PonderSurfaceStateLayer state="look-solid" registerStateNode={registerStateNode} replaces>
            <Wall accent={accent} slots={BRAVAIS_VISIBLE_SLOTS} itemFor={bravaisHomeItem} />
            <BravaisToolsButton open />
            <BravaisToolsPanel accent={accent} look="solid" />
        </PonderSurfaceStateLayer>

        <PonderSurfaceStateLayer state="lattice-handoff" registerStateNode={registerStateNode}>
            <LatticeWall accent={accent} />
        </PonderSurfaceStateLayer>
    </div>
);

export default PonderBravaisWallSurface;
