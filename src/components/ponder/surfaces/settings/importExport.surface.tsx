import React from 'react';
import { AlertTriangle, Check, Copy, Download, Minus, Palette } from 'lucide-react';
import PonderSurfaceStateLayer, { PonderSurfaceBase } from '../PonderSurfaceStateLayer';
import { SettingsHeading as Heading, type PonderSettingsSurfaceProps as SurfaceProps } from './ponderSettingsParts';
import { IMPORT_EXPORT_GEOMETRY as G } from './importExport.geometry';
import { relativeRectStyle } from '../relativeRectStyle';
import type { PonderSurfaceDeclarations } from '../surfaceDeclarations';

// src/components/ponder/surfaces/settings/importExport.surface.tsx
// 設定 · 儲存與備份裡的「備份與匯入」。
//
// 單獨一個檔案而不是並進 PonderAppearanceSettingsSurfaces：那三組都是「一卡幾行開關」，
// 而這一組的主體是一塊文本框加一排按鈕，再加一個整屏的逐項確認框 —— 共用不了那邊的小件，
// 擠進去只會讓那個檔案裡多出一組誰也用不上的形狀。

/**
 * 確認框裡的一行改動：左邊一顆勾選，中間是欄位名，右邊是「原值 → 新值」。
 *
 * `derived` 那種沒有勾選框 —— 它是您沒挑、但會被連帶改掉的那些，勾不掉才是重點。
 */
const ChangeRow: React.FC<{
    line: string;
    outline: string;
    accent: string;
    width: number;
    derived?: boolean;
}> = ({ line, outline, accent, width, derived }) => (
    <span
        data-ponder-import-change-row
        data-ponder-import-derived={derived || undefined}
        className="flex items-center gap-[2%]"
    >
        {derived ? (
            <AlertTriangle className="h-2.5 w-2.5 shrink-0" style={{ color: '#f59e0b' }} />
        ) : (
            <span
                className="flex aspect-square h-2.5 shrink-0 items-center justify-center rounded-sm border"
                style={{ borderColor: outline, backgroundColor: `${accent}33` }}
            >
                <Check className="h-1.5 w-1.5" style={{ color: accent }} />
            </span>
        )}
        <span className="h-1 rounded-full" style={{ width: `${width}%`, backgroundColor: line }} />
        <Minus className="h-2 w-2 shrink-0 opacity-30" />
        <span className="h-1 w-[18%] rounded-full" style={{ backgroundColor: derived ? '#f59e0b' : accent, opacity: 0.8 }} />
    </span>
);

/**
 * 備份與匯入。
 *
 * 結果層是這一組的重點：按下匯入不會照單全收，先彈一個逐項對照框，按組列出
 * 「原值 → 新值」可以逐條勾；底下還有一截是您沒勾、卻會被連帶改掉的那些。
 */
const PonderImportExportSurface: React.FC<SurfaceProps> = ({ accent, line, outline, registerStateNode }) => (
    <div className="absolute inset-0 overflow-hidden" data-ponder-import-export-structure>
        <PonderSurfaceBase registerStateNode={registerStateNode}>
            <Heading rect={G.heading} line={line} />
            <div className="rounded-xl border" style={{ ...relativeRectStyle(G.card), borderColor: outline }} />
            <div className="flex flex-col justify-center gap-[20%]" style={relativeRectStyle(G.copy)}>
                <span className="h-1.5 w-[30%] rounded-full" style={{ backgroundColor: line }} />
                <span className="h-1 w-[58%] rounded-full opacity-45" style={{ backgroundColor: line }} />
            </div>

            {/* 匯出前先選帶哪個主題：AI 的、自定義的、或者一個都不帶。 */}
            <div data-ponder-import-theme-chips className="flex items-center gap-[3%]" style={relativeRectStyle(G.themeChips)}>
                {[0, 1, 2].map(index => (
                    <span
                        key={index}
                        data-ponder-import-theme-chip
                        className="flex h-[74%] items-center gap-[8%] rounded-lg border px-[3%]"
                        style={{
                            borderColor: index === 1 ? accent : outline,
                            backgroundColor: index === 1 ? `${accent}14` : undefined,
                        }}
                    >
                        <Palette className="h-2.5 w-2.5 shrink-0 opacity-70" style={index === 1 ? { color: accent } : undefined} />
                        <span className="h-1 w-8 rounded-full" style={{ backgroundColor: index === 1 ? accent : line }} />
                    </span>
                ))}
            </div>

            {/* 貼上別人那串短碼的地方，也是匯出後短碼出現的地方。 */}
            <div
                data-ponder-import-textarea
                className="flex flex-col justify-start gap-[10%] rounded-lg border p-[3%]"
                style={{ ...relativeRectStyle(G.textarea), borderColor: outline, backgroundColor: 'rgba(255,255,255,0.04)' }}
            >
                {[62, 78, 44].map(width => (
                    <span key={width} className="h-1 rounded-full opacity-35" style={{ width: `${width}%`, backgroundColor: line }} />
                ))}
            </div>

            <div data-ponder-import-export-buttons className="flex items-center gap-[5%]" style={relativeRectStyle(G.exportButtons)}>
                {[0, 1].map(index => (
                    <span
                        key={index}
                        className="flex h-full flex-1 items-center justify-center gap-[8%] rounded-lg"
                        style={{ backgroundColor: 'rgba(255,255,255,0.12)' }}
                    >
                        <Copy className="h-2.5 w-2.5 opacity-70" />
                        <span className="h-1 w-[40%] rounded-full" style={{ backgroundColor: line }} />
                    </span>
                ))}
            </div>
            {/* 匯入單獨擺在右端：這一排裡只有它會改動本機的設定。 */}
            <span
                data-ponder-import-button
                className="flex items-center justify-center gap-[8%] rounded-lg border"
                style={{ ...relativeRectStyle(G.importButton), borderColor: accent, backgroundColor: `${accent}1f` }}
            >
                <Download className="h-2.5 w-2.5" style={{ color: accent }} />
                <span className="h-1 w-[36%] rounded-full" style={{ backgroundColor: accent }} />
            </span>
        </PonderSurfaceBase>

        {/* 按下匯入先彈這個：按組攤開的逐項對照，勾哪條才改哪條。 */}
        <PonderSurfaceStateLayer state="import-plan" registerStateNode={registerStateNode} replaces>
            {/* 分組和衍生那兩塊的幾何是「相對 dialog」的，所以它們必須畫在這個框**裡面** ——
                擺到外面去，百分比就按整塊面板算，內容會從對話方塊兩側長出去。 */}
            <div
                data-ponder-import-dialog
                /* 描邊走 inset box-shadow：1px 的 border 會把裡面按百分比定位的兩塊各挪掉 1px。 */
                className="rounded-2xl"
                style={{ ...relativeRectStyle(G.dialog), boxShadow: `inset 0 0 0 1px ${outline}`, backgroundColor: 'rgba(0,0,0,0.45)' }}
            >
                <span className="absolute left-[6%] top-[6%] h-[5%] w-[38%] rounded-full" style={{ backgroundColor: line }} />
                <div data-ponder-import-groups className="flex flex-col justify-evenly" style={relativeRectStyle(G.dialogGroups)}>
                    {[['theme', 84], ['visualizer', 70], ['fonts', 62]].map(([group, width]) => (
                        <span key={group} className="flex flex-col gap-[8%]">
                            <span className="h-1 w-[22%] rounded-full opacity-55" style={{ backgroundColor: accent }} />
                            <ChangeRow line={line} outline={outline} accent={accent} width={Number(width) * 0.6} />
                        </span>
                    ))}
                </div>
                {/* 衍生改動：配置里根本沒提、卻會被連帶改掉的那些，所以總是攤開、也勾不掉。 */}
                <div
                    data-ponder-import-derived-block
                    className="flex flex-col justify-evenly rounded-lg border px-[4%]"
                    style={{ ...relativeRectStyle(G.dialogDerived), borderColor: '#f59e0b', backgroundColor: 'rgba(245,158,11,0.10)' }}
                >
                    <ChangeRow line={line} outline={outline} accent={accent} width={52} derived />
                    <ChangeRow line={line} outline={outline} accent={accent} width={44} derived />
                </div>
            </div>
        </PonderSurfaceStateLayer>
    </div>
);

export default {
    'import-export-settings': PonderImportExportSurface,
} satisfies PonderSurfaceDeclarations;
