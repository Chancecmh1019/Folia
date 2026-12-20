import React from 'react';
import type { ScratchpadHandleStyle } from '../../../stores/useScratchpadSettingsStore';
import ScratchpadShape from './ScratchpadShape';
import { SCRATCHPAD_MARK_FALLBACK, SCRATCHPAD_MARK_WALL_FALLBACK, SCRATCHPAD_PAPER } from './scratchpadLook';

// src/components/app/scratchpad/ScratchpadHandleRest.tsx
// 懸浮標籤常駐時（指標還沒進左緣熱區）露出來的那一點點：米白小條、細豎線、小圓點、幾何體三顆。都貼著左緣、小而半透明。
// 左緣的熱區（ScratchpadHost）和設定頁「懸浮標籤樣式」的小圖共用它；小圖按 scale 縮小，形狀一樣。

// 顏色讀速記簿根節點上的變數（日光主題下牆是淺的，記號換成墨色）；設定頁的小圖包在 .scratchpad-look 裡讀同一套點綴色，
// 紙色退回暗色牆上的配色。
const REST_INK = `var(--scratchpad-rest-ink, ${SCRATCHPAD_PAPER})`;
const MARK_ON_WALL = `var(--scratchpad-mark-wall, ${SCRATCHPAD_MARK_WALL_FALLBACK})`;
const MARK_ON_PAPER = `var(--scratchpad-mark, ${SCRATCHPAD_MARK_FALLBACK})`;

type ScratchpadHandleRestProps = {
    handleStyle: ScratchpadHandleStyle;
    /** 設定頁的小圖用 0.5 左右；左緣真實大小是 1。 */
    scale?: number;
    /** 設定頁的小圖裡要看得清是哪一種：不按常駐時那麼淡（左緣上的透明度在 scratchpad.css）。 */
    vivid?: boolean;
};

const ScratchpadHandleRest: React.FC<ScratchpadHandleRestProps> = ({ handleStyle, scale = 1, vivid = false }) => {
    const px = (value: number) => Math.round(value * scale * 10) / 10;
    const opacity = vivid ? 0.95 : undefined;
    if (handleStyle === 'line') {
        return <span className="scratchpad-rest-line" style={{ width: px(3), height: px(72), background: REST_INK, opacity }} />;
    }
    if (handleStyle === 'dot') {
        return <span className="scratchpad-rest-dot" style={{ width: px(14), height: px(14), marginLeft: -px(7), background: MARK_ON_WALL, opacity }} />;
    }
    if (handleStyle === 'shapes') {
        return (
            <span className="scratchpad-rest-shapes" style={{ gap: px(6), marginLeft: px(4), opacity }}>
                <ScratchpadShape kind="circle" size={px(8)} fill={MARK_ON_WALL} />
                <ScratchpadShape kind="tri" size={px(8)} fill={REST_INK} />
                <ScratchpadShape kind="chev" size={px(8)} fill={REST_INK} />
            </span>
        );
    }
    return (
        <span
            className="scratchpad-rest-strip"
            style={{ width: px(6), height: px(56), background: REST_INK, boxShadow: `inset 0 ${px(2)}px 0 ${MARK_ON_PAPER}`, opacity }}
        />
    );
};

export default ScratchpadHandleRest;
