import React from 'react';
import { useTranslation } from 'react-i18next';
import type { ScratchpadAction } from './scratchpadModel';
import ScratchpadShape from './ScratchpadShape';
import type { ScratchpadShapeKind } from './scratchpadLook';

// src/components/app/scratchpad/ScratchpadGroupHeader.tsx
// 一組的組頭（列表與畫布共用）：名字、條數，以及對整組的按鈕。速記簿裡一組是一個來源（整組入隊、整組加入歌單），
// 播放歷史裡一組是一天，播放佇列只有一組；畫布裡還會在最前面加一顆「選中本組」。按鈕由呼叫方給。
// 左緣面板的列表裡組名前面有這一頁的幾何體，條數後面一道點綴色的短槓（mark）。

type ScratchpadGroupHeaderProps = {
    label: string;
    count: number;
    buttons: ScratchpadAction[];
    /** 組名前面畫這個幾何體、條數後面畫一道短槓（左緣面板的列表、展開整頁）。 */
    mark?: ScratchpadShapeKind;
    /** 組名前面大號的字（展開整頁裡播放歷史那一天是幾號，像相簿的頁首）。 */
    lead?: string;
};

const ScratchpadGroupHeader: React.FC<ScratchpadGroupHeaderProps> = ({ label, count, buttons, mark, lead }) => {
    const { t } = useTranslation();
    return (
        <div className={`scratchpad-group-header${lead ? ' is-day' : ''}`}>
            {mark && <ScratchpadShape kind={mark} size={10} fill="var(--scratchpad-mark-wall)" />}
            {lead && <span className="scratchpad-day-number">{lead}</span>}
            <span className="scratchpad-group-label">{label}</span>
            <span className="scratchpad-group-count">{t('scratchpad.count', { count })}</span>
            {mark && <span className="scratchpad-group-rule" aria-hidden="true" />}
            <span className="scratchpad-group-actions">
                {buttons.map(({ id, label: buttonLabel, title, icon: Icon, run, disabled }) => (
                    <button
                        key={id}
                        type="button"
                        className="scratchpad-icon-button"
                        data-scratchpad-action={id}
                        title={title ?? buttonLabel}
                        aria-label={buttonLabel}
                        disabled={disabled}
                        onClick={run}
                    >
                        <Icon aria-hidden="true" />
                    </button>
                ))}
            </span>
        </div>
    );
};

export default ScratchpadGroupHeader;
