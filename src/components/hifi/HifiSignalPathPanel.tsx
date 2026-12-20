import React from 'react';
import { BadgeCheck, BadgeInfo, CircleHelp, Merge, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { HifiSignalPath, HifiSignalStage, HifiSignalStageStatus, HifiSignalVerdict } from '../../types/hifi';
import { useHifiTrackStore } from '../../services/hifi/hifiTrackStore';
import { useHifiSettingsStore } from '../../stores/useHifiSettingsStore';
import { usePlaybackStore } from '../../stores/usePlaybackStore';
import { WebAudioSignalPath } from './WebAudioSignalPath';
import Sheet from '../shared/Sheet';
import { useHifiPanelStore } from './hifiPanelStore';
import { HifiSystemFootnote, HifiSystemReport } from './HifiSystemReport';
import {
    describeConversion,
    describeStage,
    formatStageFormat,
    isConversionLossless,
    isValuePreservingPath,
    stageLabel,
    stageStatusLabel,
    verdictDescription,
    verdictTitle,
} from './hifiSignalText';
import { useHifiOutputProbe } from './useHifiOutputProbe';
import { readHifiPlatform, useHifiSignalPath, useHifiTrackDeferred, useIsHifiRoute } from './useHifiSignalPath';

// src/components/hifi/HifiSignalPathPanel.tsx
// HiFi 訊號鏈路面板：頂上一行大字說結論（原生直通 / 經 DoP 原生輸出 DSD / 取樣率直通（經 PipeWire）/ 已轉換 /
// 經過系統混音器 / 尚未確認），下面從原始檔到輸出裝置逐級列出每一級的狀態、格式和改動；Linux 上經 PipeWire 時最後一級是
// PipeWire 報的裝置，逐項列出檢查、沒切取樣率時的原因和配置，並總是註明那只是 PipeWire 報的、要看 DAC 的指示確認。
// 底部註明 HiFi 繞過了哪些功能。在 AppOverlays 裡掛一次，開關由 hifiPanelStore 管；Web 路線顯示引擎與應用轉碼情況。
// PipeWire 的探測（useHifiOutputProbe）也掛在這裡：面板關著時照樣在跑，徽標的結論要用它。

const VERDICT_LOOK: Record<HifiSignalVerdict, { icon: LucideIcon; className: string }> = {
    'bit-perfect': { icon: BadgeCheck, className: 'text-[color:var(--st-ok)]' },
    dop: { icon: BadgeCheck, className: 'text-[color:var(--st-ok)]' },
    // 不用逐位直通的那個勾：這只是 PipeWire 報的取樣率對得上。
    'rate-passthrough': { icon: BadgeInfo, className: 'text-[color:var(--st-accent)]' },
    converted: { icon: TriangleAlert, className: 'text-[color:var(--st-warn)]' },
    'shared-mixer': { icon: Merge, className: 'text-[color:var(--st-warn)]' },
    unknown: { icon: CircleHelp, className: 'text-[color:var(--st-t3)]' },
};
// 已轉換但只有數值不變的格式轉換（float 轉 s32、轉成浮點）：和取樣率直通同一個提示圖示，不用警告色。
const VALUE_PRESERVING_LOOK = { icon: BadgeInfo, className: 'text-[color:var(--st-accent)]' };

const STATUS_CHIP_CLASS: Record<HifiSignalStageStatus, string> = {
    passthrough: 'bg-[color-mix(in_srgb,var(--st-ok)_14%,transparent)] text-[color:var(--st-ok)]',
    converted: 'bg-[color-mix(in_srgb,var(--st-warn)_14%,transparent)] text-[color:var(--st-warn)]',
    bypassed: 'bg-[var(--st-fill)] text-[color:var(--st-t2)]',
    unknown: 'bg-[var(--st-fill)] text-[color:var(--st-t3)]',
};

const STATUS_DOT_CLASS: Record<HifiSignalStageStatus, string> = {
    passthrough: 'bg-[var(--st-ok)]',
    converted: 'bg-[var(--st-warn)]',
    bypassed: 'bg-[var(--st-t3)]',
    unknown: 'bg-[var(--st-line2)]',
};

// PipeWire 那一級全都對得上時也不用逐位直通的綠色：那只是 PipeWire 報的狀態，不是確認。
const SYSTEM_PASSTHROUGH_CHIP_CLASS = 'bg-[color-mix(in_srgb,var(--st-accent)_14%,transparent)] text-[color:var(--st-accent)]';
const SYSTEM_PASSTHROUGH_DOT_CLASS = 'bg-[var(--st-accent)]';

const stageChipClass = (stage: HifiSignalStage) => (
    stage.id === 'system' && stage.status === 'passthrough' ? SYSTEM_PASSTHROUGH_CHIP_CLASS : STATUS_CHIP_CLASS[stage.status]
);

const stageDotClass = (stage: HifiSignalStage) => (
    stage.id === 'system' && stage.status === 'passthrough' ? SYSTEM_PASSTHROUGH_DOT_CLASS : STATUS_DOT_CLASS[stage.status]
);

type StageRowProps = {
    stage: HifiSignalStage;
    path: HifiSignalPath;
    origin: 'local' | 'navidrome' | null;
    /** 輸出級上設定裡記著的裝置名（比 mpv 的裝置 id 好認）。 */
    deviceLabel: string | null;
    isLast: boolean;
};

const StageRow: React.FC<StageRowProps> = ({ stage, path, origin, deviceLabel, isLast }) => {
    const { t, i18n } = useTranslation();
    const format = formatStageFormat(stage, t, i18n.language);
    const description = describeStage(stage, path, origin, t, readHifiPlatform());

    return (
        <li className="flex gap-3">
            {/* 左邊一條豎線把五級串起來，點的顏色就是這一級的狀態。 */}
            <div aria-hidden className="flex w-2.5 shrink-0 flex-col items-center">
                <span className={`mt-[5px] h-2.5 w-2.5 shrink-0 rounded-full ${stageDotClass(stage)}`} />
                {!isLast && <span className="mt-1 w-px flex-1 bg-[var(--st-line)]" />}
            </div>
            <div className={`min-w-0 flex-1${isLast ? '' : ' pb-4'}`}>
                <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-medium leading-5">{stageLabel(stage.id, t)}</span>
                    <span className={`shrink-0 rounded px-1.5 text-[11px] leading-[18px] ${stageChipClass(stage)}`}>
                        {stageStatusLabel(stage.status, t)}
                    </span>
                </div>
                {format && <p className="mt-0.5 text-[13px] leading-5 tabular-nums">{format}</p>}
                {description && <p className="text-xs leading-[18px] text-[color:var(--st-t2)]">{description}</p>}
                {stage.id === 'output' && deviceLabel && (
                    <p className="text-xs leading-[18px] text-[color:var(--st-t2)]">{deviceLabel}</p>
                )}
                {stage.detail && (
                    <p className="break-all font-mono text-[11px] leading-4 text-[color:var(--st-t3)]">{stage.detail}</p>
                )}
                {/* PipeWire 那一級的改動由下面的逐項檢查說，不再列一遍。 */}
                {stage.id !== 'system' && stage.conversions.length > 0 && (
                    <ul className="mt-1 flex flex-col gap-0.5">
                        {stage.conversions.map(conversion => (
                            <li
                                key={conversion}
                                className={`text-xs leading-[18px] ${isConversionLossless(conversion) ? 'text-[color:var(--st-ok)]' : 'text-[color:var(--st-warn)]'}`}
                            >
                                {describeConversion(conversion, path, t, i18n.language, stage.id)}
                            </li>
                        ))}
                    </ul>
                )}
                {stage.id === 'system' && <HifiSystemReport path={path} />}
            </div>
        </li>
    );
};

const HifiSignalPathPanel: React.FC = () => {
    const { t } = useTranslation();
    const isOpen = useHifiPanelStore(state => state.isSignalPathOpen);
    const close = useHifiPanelStore(state => state.closeSignalPath);
    const isHifiRoute = useIsHifiRoute();
    const path = useHifiSignalPath();
    const deferred = useHifiTrackDeferred();
    const songName = useHifiTrackStore(state => state.current?.song.name ?? null);
    const webSongName = usePlaybackStore(state => state.currentSong?.name ?? null);
    const origin = useHifiTrackStore(state => state.current?.origin ?? state.sourceSpec?.origin ?? null);
    const audioDevice = useHifiSettingsStore(state => state.audioDevice);
    const audioDeviceLabel = useHifiSettingsStore(state => state.audioDeviceLabel);

    useHifiOutputProbe(isOpen);

    const look = path ? (isValuePreservingPath(path) ? VALUE_PRESERVING_LOOK : VERDICT_LOOK[path.verdict]) : null;
    const deviceLabel = path && audioDeviceLabel && path.output.device === audioDevice ? audioDeviceLabel : null;

    // 一直畫同一個 Sheet，關上時它還能帶著最後的內容退場。
    return (
        <Sheet
            isOpen={isOpen}
            onClose={close}
            size="m"
            title={t(isHifiRoute ? 'hifi.signal.title' : 'hifi.web.title')}
            subtitle={(isHifiRoute ? songName : webSongName) ?? undefined}
            footerNote={t(isHifiRoute ? 'hifi.signal.bypassedNote' : 'hifi.web.note')}
        >
            {!isHifiRoute && <WebAudioSignalPath />}
            {path && look && (
                <>
                    <section className="flex items-start gap-3 rounded-xl bg-[var(--st-card)] px-4 py-3.5 shadow-[0_0_0_1px_var(--st-line)]">
                        <look.icon size={22} aria-hidden className={`mt-0.5 shrink-0 ${look.className}`} />
                        <div className="min-w-0 flex-1">
                            <p role="status" className="text-lg font-semibold leading-7">{verdictTitle(path.verdict, t)}</p>
                            <p className="mt-0.5 text-[13px] leading-5 text-[color:var(--st-t2)]">
                                {/* 恢復出來還沒載入的曲目：按下播放、mpv 載入之後才有結論。 */}
                                {deferred ? t('hifi.signal.verdictDesc.notLoaded') : verdictDescription(path, t, readHifiPlatform())}
                            </p>
                        </div>
                    </section>
                    <ol aria-label={t('hifi.signal.stagesLabel')} className="mt-5 px-1">
                        {path.stages.map((stage, index) => (
                            <StageRow
                                key={stage.id}
                                stage={stage}
                                path={path}
                                origin={origin}
                                deviceLabel={deviceLabel}
                                isLast={index === path.stages.length - 1}
                            />
                        ))}
                    </ol>
                    {/* PipeWire 報的不等於 DAC 收到的：有 PipeWire 那一級就總寫這一句，取樣率對上了也寫。 */}
                    {path.system && <HifiSystemFootnote />}
                </>
            )}
        </Sheet>
    );
};

export default HifiSignalPathPanel;
