import React from 'react';
import { PRIMARY_MODIFIER_LABEL } from '../../utils/platform';

// src/components/ponder/PonderKeyCap.tsx
// 思索裡所有按鍵的畫法，只此一份。
//
// 以前兩處各畫各的：演示裡的按鍵是鍵帽，外框底下那行圖例卻是一串用「·」擠在一起的純文字，
// 讀者得自己從 "← → 關鍵幀 · [ ] 章節" 裡分辨哪幾個字是鍵、哪幾個字是說明。鍵就畫成鍵帽，
// 說明就是說明，一眼能分開。
//
// 修飾鍵分兩種寫法，不要混：
// - `Mod` 是「這個平臺的主修飾鍵」，macOS 上是 Cmd，其餘是 Ctrl。命令視窗的 Ctrl/Cmd+K
//   這類由 openHotkey 的 `ctrl` 宣告出來的快捷鍵都屬於它，頁面級思索的 Mod+G 也是。
// - `Ctrl` 是字面意義的 Ctrl，哪個平臺都是 Ctrl。

/** 腳本里寫 `Mod` 的地方，落到畫面上是這個。 */
export const PONDER_MODIFIER_TOKEN = 'Mod';

export const ponderModifierLabel = PRIMARY_MODIFIER_LABEL;

/**
 * 把一條快捷鍵寫法拆成一串鍵帽標籤。
 *
 * 腳本里用空格分隔（`'Mod K'`、`'Shift ; C'`），因為鍵與鍵之間是「同時按下」，
 * 用 `+` 拼成一整塊反而看不出有幾個鍵。
 */
export const splitPonderKeys = (combo: string): string[] => (
    combo
        .split(' ')
        .filter(Boolean)
        .map(key => (key === PONDER_MODIFIER_TOKEN ? ponderModifierLabel : key))
);

/** 安靜的鍵帽：圖例、退出按鈕、提示膠囊和教程索引裡的鍵都用這一組顏色，不搶畫面。 */
export const PONDER_QUIET_CAP = { accent: 'var(--st-line2)', surface: 'var(--st-fill)', text: 'var(--st-t2)' };

type PonderKeyCapProps = {
    label: string;
    accent: string;
    surface: string;
    text: string;
};

const PonderKeyCap: React.FC<PonderKeyCapProps> = ({ label, accent, surface, text }) => (
    <kbd
        data-ponder-key-cap
        className="inline-flex min-w-[1.6rem] items-center justify-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none shadow-sm"
        style={{ backgroundColor: surface, color: text, borderColor: accent }}
    >
        {label}
    </kbd>
);

type PonderKeyComboProps = {
    /** 空格分隔的一條快捷鍵，例如 `'Mod K'`。 */
    combo: string;
    accent: string;
    surface: string;
    text: string;
};

/** 一條快捷鍵：幾個鍵帽並排。 */
export const PonderKeyCombo: React.FC<PonderKeyComboProps> = ({ combo, accent, surface, text }) => (
    <span data-ponder-key-combo className="inline-flex items-center gap-1">
        {splitPonderKeys(combo).map((key, index) => (
            <PonderKeyCap key={`${key}-${index}`} label={key} accent={accent} surface={surface} text={text} />
        ))}
    </span>
);

export default PonderKeyCap;
