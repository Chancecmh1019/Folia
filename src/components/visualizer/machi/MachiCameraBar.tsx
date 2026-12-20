import React, { useEffect, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { RotateCcw, X } from 'lucide-react';
import { usePlayerSubtitleBottomPx } from '../../../hooks/usePlayerBottomBarBottomPx';
import type { Theme } from '../../../types';
import { Button, Segmented, Slider, Tabs, Toggle } from '../../modal/settings/kit';
import { SettingsKitThemeContext, settingsTokens } from '../../modal/settings/kit/kitTheme';
import { percent, times } from '../panelRows';
import {
    apertureReadout,
    MACHI_APERTURE_TRACK_MAX,
    MACHI_CAMERA_LABEL_KEYS,
    MACHI_FOCUS_LABEL_KEYS,
    MACHI_VIEW_SLIDERS,
    machiApertureFromTrack,
    machiApertureToTrack,
    signedReadout,
} from './cameraControls';
import {
    DEFAULT_MACHI_TUNING,
    DEFAULT_MACHI_VIEW,
    MACHI_CAMERA_MODES,
    MACHI_DOF_LIMITS,
    MACHI_FOCUS_MODES,
    MACHI_MOTION_SPEED_LIMITS,
    MACHI_VIEW_LIMITS,
    type MachiCameraMode,
    type MachiCameraView,
    type MachiFocusMode,
    type MachiSceneId,
    type MachiTuning,
} from './types';

// src/components/visualizer/machi/MachiCameraBar.tsx
// 播放頁上町景的取景控制條（像遊戲裡的拍照模式）：畫面上疊取景框的四角、三分線和畫面中心（鏡頭繞著轉、對焦“畫面中心”
// 對的那一點）；底部一條半透明的橫條分三頁：視角（預設構圖 / 自定義，正在畫的這個場景的五個滑塊，一動就固定成自定義
// 視角；預設構圖下滑塊從預設構圖讀、從預設構圖改起）、對焦與光圈（光圈、對焦在哪、手動對焦的前後、清晰範圍、景深強度、
// 移軸）、運鏡（開關、快慢）。右端是這一頁的復位和收起。改的都是 tuning 裡的同一套值（和設定面板一樣）：滑塊拖動時只經
// onPreview 推給畫面，鬆手（指標抬起、鍵盤改完）再 onCommit 存下，免得每動一格都寫儲存、整個應用跟著重渲染；
// 選項和開關一點就經 onTuningChange 存。橫條放在底部字幕的位置（開著時字幕讓開），跟字幕一樣讓開播放頁底部的控制條。
// 橫條的控制元件用設定視窗的那套（kit），顏色固定成深色玻璃上的淺色字，不跟主題的明暗走。

type BarTab = 'view' | 'lens' | 'motion';

const TABS: { id: BarTab; labelKey: string }[] = [
    { id: 'view', labelKey: 'options.machiCameraBarView' },
    { id: 'lens', labelKey: 'options.machiCameraBarLens' },
    { id: 'motion', labelKey: 'options.machiCameraBarMotion' },
];

/** 上次停在哪一頁：收起再開啟還在那一頁。 */
let lastTab: BarTab = 'view';

interface MachiCameraBarProps {
    tuning: MachiTuning;
    /** 正在畫的場景：視角的滑塊調它那一份。 */
    scene: MachiSceneId;
    theme: Theme;
    t: (key: string) => string;
    /** 播放頁底部的控制條藏著沒有：橫條按它讓位。 */
    isPlayerChromeHidden: boolean;
    /** 滑塊拖動中：只推給畫面，不存。 */
    onPreview: (patch: Partial<MachiTuning>) => void;
    /** 滑塊鬆手：把拖動中的改動存下。 */
    onCommit: () => void;
    /** 選項、開關、復位：立即存下。 */
    onTuningChange: (patch: Partial<MachiTuning>) => void;
    onClose: () => void;
}

/** 一格：上面一行是名字和讀數，下面是滑塊（名字包著整格，滑塊讀得出自己叫什麼）。 */
const BarSlider: React.FC<{ label: string } & React.ComponentProps<typeof Slider>> = ({ label, ...slider }) => (
    <label className="flex min-w-0 flex-wrap items-center gap-x-2">
        <span className={`text-[12px] text-[color:var(--st-t2)]${slider.disabled ? ' opacity-40' : ''}`}>{label}</span>
        <Slider stacked {...slider} />
    </label>
);

/** 一格里放的是一組選擇（或開關）：名字在上，控制元件在下。 */
const BarChoice: React.FC<{ label: string; labelId?: string; children: React.ReactNode }> = ({ label, labelId, children }) => (
    <div className="flex min-w-0 flex-col gap-1.5">
        <span id={labelId} className="text-[12px] text-[color:var(--st-t2)]">{label}</span>
        <div className="flex min-h-8 items-center">{children}</div>
    </div>
);

/** 取景框：四角、三分線、畫面中心的準星。 */
const Viewfinder: React.FC = () => (
    <div aria-hidden className="pointer-events-none absolute inset-0">
        {[['left-6 top-6', 'border-l-2 border-t-2'], ['right-6 top-6', 'border-r-2 border-t-2'], ['bottom-6 left-6', 'border-b-2 border-l-2'], ['bottom-6 right-6', 'border-b-2 border-r-2']].map(([place, sides]) => (
            <span key={place} className={`absolute h-7 w-7 border-white/70 ${place} ${sides}`} />
        ))}
        <span className="absolute inset-y-0 left-1/3 w-px bg-white/15" />
        <span className="absolute inset-y-0 left-2/3 w-px bg-white/15" />
        <span className="absolute inset-x-0 top-1/3 h-px bg-white/15" />
        <span className="absolute inset-x-0 top-2/3 h-px bg-white/15" />
        <span className="absolute left-1/2 top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/60" />
        <span className="absolute left-1/2 top-1/2 h-px w-3 -translate-x-1/2 -translate-y-1/2 bg-white/80" />
        <span className="absolute left-1/2 top-1/2 h-3 w-px -translate-x-1/2 -translate-y-1/2 bg-white/80" />
    </div>
);

const MachiCameraBar: React.FC<MachiCameraBarProps> = ({ tuning, scene, theme, t, isPlayerChromeHidden, onPreview, onCommit, onTuningChange, onClose }) => {
    const [tab, setTab] = useState<BarTab>(lastTab);
    const motionLabelId = useId();
    const bottom = usePlayerSubtitleBottomPx(isPlayerChromeHidden);
    // 預設構圖下畫面就是預設構圖：滑塊從它讀，拖哪一項就從它改起（不是存著的舊自定義視角，不然一拖畫面會跳過去）。
    const view = tuning.camera === 'custom' ? tuning.views[scene] : DEFAULT_MACHI_VIEW;
    const setView = (next: MachiCameraView) => onPreview({ camera: 'custom', views: { ...tuning.views, [scene]: next } });
    // 指標在哪抬起都算鬆手（拖出滑塊外抬起時滑塊自己不一定收得到）。
    useEffect(() => {
        window.addEventListener('pointerup', onCommit);
        return () => window.removeEventListener('pointerup', onCommit);
    }, [onCommit]);
    const selectTab = (id: string) => {
        const next = id as BarTab;
        lastTab = next;
        setTab(next);
    };
    const reset = () => {
        if (tab === 'view') {
            onTuningChange({ camera: 'default', views: { ...tuning.views, [scene]: DEFAULT_MACHI_VIEW } });
        } else if (tab === 'lens') {
            const { aperture, dof, dofRange, tiltShift, focus, focusOffset } = DEFAULT_MACHI_TUNING;
            onTuningChange({ aperture, dof, dofRange, tiltShift, focus, focusOffset });
        } else {
            onTuningChange({ motion: DEFAULT_MACHI_TUNING.motion, motionSpeed: DEFAULT_MACHI_TUNING.motionSpeed });
        }
    };
    const dofOff = tuning.dof === 0;
    // 深色玻璃上的淺色字：kit 的顏色變數按深色算，文字色不跟主題走。
    const tokens = { ...settingsTokens(false, theme), '--text-primary': '#f4f4f5' } as React.CSSProperties;

    return (
        <div className="pointer-events-none absolute inset-0 z-30">
            <Viewfinder />
            <motion.div className="absolute inset-x-0 flex justify-center px-4" style={{ bottom }}>
                <SettingsKitThemeContext.Provider value={{ isDaylight: false, theme }}>
                    <div
                        role="region"
                        aria-label={t('options.machiCameraBar')}
                        style={tokens}
                        className="pointer-events-auto w-full max-w-[920px] rounded-2xl border border-white/10 bg-[rgba(18,18,20,0.74)] text-[13px] text-[color:var(--st-t1)] shadow-[0_12px_40px_rgba(0,0,0,0.45)] backdrop-blur-xl"
                        // Esc 收起（只在焦點在橫條裡時：別處的 Esc 還歸原來的用處）；空格、回車是橫條裡按鈕和開關的，
                        // 不讓播放頁的全域性快捷鍵拿去暫停。
                        onKeyDown={event => {
                            if (event.key === ' ' || event.key === 'Enter') event.stopPropagation();
                            if (event.key !== 'Escape') return;
                            event.stopPropagation();
                            onClose();
                        }}
                        // 鍵盤改完一格：存下。
                        onKeyUp={onCommit}
                    >
                        <Tabs
                            tabs={TABS.map(item => ({ id: item.id, label: t(item.labelKey) }))}
                            activeId={tab}
                            onSelect={selectTab}
                            label={t('options.machiCameraBar')}
                            className="px-3"
                            action={(
                                <div className="flex items-center gap-1 pr-2">
                                    <Button variant="quiet" icon={RotateCcw} onClick={reset}>{t('options.machiCameraBarReset')}</Button>
                                    <Button variant="quiet" icon={X} tip={t('options.machiCameraBarClose')} onClick={onClose} />
                                </div>
                            )}
                        />
                        <div className="grid grid-cols-[repeat(auto-fill,minmax(200px,1fr))] items-end gap-x-6 gap-y-2 px-5 pb-4 pt-3">
                            {tab === 'view' && (
                                <>
                                    <BarChoice label={t('options.machiCameraMode')}>
                                        <Segmented<MachiCameraMode>
                                            value={tuning.camera}
                                            options={MACHI_CAMERA_MODES.map(mode => ({ value: mode, label: t(MACHI_CAMERA_LABEL_KEYS[mode]) }))}
                                            onChange={camera => onTuningChange({ camera })}
                                        />
                                    </BarChoice>
                                    {MACHI_VIEW_SLIDERS.map(slider => (
                                        <BarSlider
                                            key={slider.key}
                                            label={t(slider.labelKey)}
                                            value={view[slider.key]}
                                            min={MACHI_VIEW_LIMITS[slider.key].min}
                                            max={MACHI_VIEW_LIMITS[slider.key].max}
                                            step={slider.step}
                                            format={slider.format}
                                            onChange={value => setView({ ...view, [slider.key]: value })}
                                        />
                                    ))}
                                </>
                            )}
                            {tab === 'lens' && (
                                <>
                                    <BarSlider
                                        label={t('options.machiAperture')}
                                        value={machiApertureToTrack(tuning.aperture)}
                                        min={0}
                                        max={MACHI_APERTURE_TRACK_MAX}
                                        step={1}
                                        format={index => apertureReadout(machiApertureFromTrack(index))}
                                        disabled={dofOff}
                                        onChange={index => onPreview({ aperture: machiApertureFromTrack(index) })}
                                    />
                                    <BarChoice label={t('options.machiFocus')}>
                                        <Segmented<MachiFocusMode>
                                            value={tuning.focus}
                                            options={MACHI_FOCUS_MODES.map(focus => ({ value: focus, label: t(MACHI_FOCUS_LABEL_KEYS[focus]) }))}
                                            onChange={focus => onTuningChange({ focus })}
                                        />
                                    </BarChoice>
                                    <BarSlider
                                        label={t('options.machiFocusOffset')}
                                        value={tuning.focusOffset}
                                        min={MACHI_DOF_LIMITS.focusOffset.min}
                                        max={MACHI_DOF_LIMITS.focusOffset.max}
                                        step={0.1}
                                        format={signedReadout(' m', 1)}
                                        disabled={tuning.focus !== 'manual'}
                                        onChange={focusOffset => onPreview({ focusOffset })}
                                    />
                                    <BarSlider
                                        label={t('options.machiDofRange')}
                                        value={tuning.dofRange}
                                        min={MACHI_DOF_LIMITS.dofRange.min}
                                        max={MACHI_DOF_LIMITS.dofRange.max}
                                        step={0.05}
                                        format={times}
                                        disabled={dofOff}
                                        onChange={dofRange => onPreview({ dofRange })}
                                    />
                                    <BarSlider
                                        label={t('options.machiDof')}
                                        value={tuning.dof}
                                        min={MACHI_DOF_LIMITS.dof.min}
                                        max={MACHI_DOF_LIMITS.dof.max}
                                        step={0.05}
                                        format={percent}
                                        onChange={dof => onPreview({ dof })}
                                    />
                                    <BarSlider
                                        label={t('options.machiTiltShift')}
                                        value={tuning.tiltShift}
                                        min={MACHI_DOF_LIMITS.tiltShift.min}
                                        max={MACHI_DOF_LIMITS.tiltShift.max}
                                        step={0.05}
                                        format={percent}
                                        onChange={tiltShift => onPreview({ tiltShift })}
                                    />
                                </>
                            )}
                            {tab === 'motion' && (
                                <>
                                    <BarChoice label={t('options.machiCameraMotion')} labelId={motionLabelId}>
                                        <Toggle checked={tuning.motion} labelledBy={motionLabelId} onChange={motion => onTuningChange({ motion })} />
                                    </BarChoice>
                                    <BarSlider
                                        label={t('options.machiCameraMotionSpeed')}
                                        value={tuning.motionSpeed}
                                        min={MACHI_MOTION_SPEED_LIMITS.min}
                                        max={MACHI_MOTION_SPEED_LIMITS.max}
                                        step={0.05}
                                        format={times}
                                        disabled={!tuning.motion}
                                        onChange={motionSpeed => onPreview({ motionSpeed })}
                                    />
                                </>
                            )}
                        </div>
                    </div>
                </SettingsKitThemeContext.Provider>
            </motion.div>
        </div>
    );
};

export default MachiCameraBar;
