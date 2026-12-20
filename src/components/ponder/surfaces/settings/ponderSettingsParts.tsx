import React from 'react';
import type { PonderSurfaceStateRegistrar } from '../PonderSurfaceStateLayer';
import type { PonderRelativeRect } from '../../../../types/ponder';
import { relativeRectStyle } from '../relativeRectStyle';

// src/components/ponder/surfaces/settings/ponderSettingsParts.tsx
// 設定類合成介面的幾個小件：分組標題、一行開關、一行名字加控制元件、分段控制元件。
//
// 抽出來是因為設定面板在真實介面裡本來就是同一套形狀，此前每個 surface 檔案各寫了一份 ——
// 第三份出現的時候，「改一次開關的畫法」就變成了在三個檔案裡找同名元件。
// 各處的細微差別（圖示 58% 還是 62%）是抄來抄去的噪聲，不是設計，這裡統一成一套。

export type PonderSettingsSurfaceProps = {
    accent: string;
    line: string;
    outline: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
};

/** 分組標題：一條標題文字。真實的分組標題只有字，沒有圖示。 */
export const SettingsHeading: React.FC<{
    rect: PonderRelativeRect;
    line: string;
}> = ({ rect, line }) => (
    <span className="flex items-center" style={relativeRectStyle(rect)}>
        <span className="h-[25%] w-[62%] rounded-full opacity-70" style={{ backgroundColor: line }} />
    </span>
);

/** 一行開關：左邊標題（可帶說明），右邊 48×24 的滑塊。 */
export const SettingsToggleRow: React.FC<{
    rect: PonderRelativeRect;
    line: string;
    accent: string;
    on?: boolean;
    withDesc?: boolean;
    marker: string;
}> = ({ rect, line, accent, on, withDesc = true, marker }) => (
    <div {...{ [marker]: true }} className="flex items-center gap-[4%]" style={relativeRectStyle(rect)}>
        <span className="flex flex-1 flex-col gap-1.5">
            <span className="h-1.5 w-[40%] rounded-full" style={{ backgroundColor: line }} />
            {withDesc && <span className="h-1 w-[74%] rounded-full opacity-45" style={{ backgroundColor: line }} />}
        </span>
        {/* 開著的那條槽是實心的：它常常蓋在同一顆關著的開關上，透明的話底下那顆把手會透出來。 */}
        <span
            className="relative h-4 w-8 shrink-0 rounded-full"
            style={{ backgroundColor: on ? accent : line }}
        >
            <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white ${on ? 'right-0.5' : 'left-0.5'}`} />
        </span>
    </div>
);

/** 設定裡的一行：左邊名字，右邊的控制元件由 children 擺。 */
export const SettingsLabelRow: React.FC<{
    rect: PonderRelativeRect;
    line: string;
    marker?: string;
    children?: React.ReactNode;
}> = ({ rect, line, marker, children }) => (
    <div {...(marker ? { [marker]: true } : {})} className="flex items-center justify-between gap-[4%]" style={relativeRectStyle(rect)}>
        <span className="h-1.5 w-[26%] rounded-full" style={{ backgroundColor: line }} />
        {children}
    </div>
);

/** 幾段裡選一段的那種控制元件。active 是選中的第幾段。 */
export const SettingsSegments: React.FC<{ count: number; active: number; className: string; line: string; outline: string; accent: string }> = ({
    count, active, className, line, outline, accent,
}) => (
    <span className={`flex shrink-0 items-stretch gap-[1%] rounded-lg p-[1%] ${className}`} style={{ backgroundColor: line }}>
        {Array.from({ length: count }, (_, index) => (
            <span
                key={index}
                className="flex flex-1 items-center justify-center rounded-md"
                style={{ backgroundColor: index === active ? `${accent}33` : undefined }}
            >
                <span className="h-1 w-[52%] rounded-full" style={{ backgroundColor: index === active ? accent : outline }} />
            </span>
        ))}
    </span>
);

/** 分段控制元件裡的一段：選中的那段有底色。外面那條槽由各張圖自己按尺寸表擺。 */
export const SettingsSegment: React.FC<{
    rect: PonderRelativeRect;
    outline: string;
    accent: string;
    selected?: boolean;
    marker: string;
}> = ({ rect, outline, accent, selected, marker }) => (
    <span
        {...{ [marker]: true }}
        className="flex items-center justify-center rounded-md"
        style={{ ...relativeRectStyle(rect), backgroundColor: selected ? `${accent}33` : undefined }}
    >
        <span className="h-1 w-[52%] rounded-full" style={{ backgroundColor: selected ? accent : outline }} />
    </span>
);
