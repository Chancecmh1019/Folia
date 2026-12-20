import React, { useEffect, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useHifiSettingsStore } from '../../../stores/useHifiSettingsStore';
import { useIsHifiRoute } from '../../hifi/useHifiSignalPath';
import { PanelIconButton } from '../shell/PanelIconButton';
import { PanelSlider } from './PanelSlider';

// src/components/panelTab/controls/VolumeRow.tsx
// 單行音量：靜音、滑桿、百分比。拖動時只預聽，鬆手才把音量記下來。

interface VolumeRowProps {
    volume: number;
    isMuted: boolean;
    onVolumePreview: (val: number) => void;
    onVolumeChange: (val: number) => void;
    onToggleMute: () => void;
}

const VolumeRow: React.FC<VolumeRowProps> = ({
    volume,
    isMuted,
    onVolumePreview,
    onVolumeChange,
    onToggleMute,
}) => {
    const { t } = useTranslation();
    const isHifiRoute = useIsHifiRoute();
    const hifiSoftwareVolume = useHifiSettingsStore(state => state.softwareVolume);
    // HiFi 沒開軟體音量時 mpv 固定 100% 輸出，響度在 DAC / 功放上調：滑桿夠不著、和讀數一起變暗，顯示的是實際輸出的
    // 100%（靜音時 0%）。靜音照樣能按：它單獨下發給 mpv 的 mute，不碰音量。
    const isVolumeFixed = isHifiRoute && !hifiSoftwareVolume;
    const [sliderVolume, setSliderVolume] = useState(isMuted ? 0 : volume);
    const isDraggingRef = useRef(false);
    const pendingVolumeRef = useRef(sliderVolume);

    useEffect(() => {
        if (!isDraggingRef.current) {
            const nextVolume = isMuted ? 0 : volume;
            setSliderVolume(nextVolume);
            pendingVolumeRef.current = nextVolume;
        }
    }, [volume, isMuted]);

    const handleSliderInput = (nextVolume: number) => {
        isDraggingRef.current = true;
        pendingVolumeRef.current = nextVolume;
        setSliderVolume(nextVolume);
        onVolumePreview(nextVolume);
    };

    const commitVolumeChange = () => {
        if (!isDraggingRef.current) {
            return;
        }
        isDraggingRef.current = false;
        onVolumeChange(pendingVolumeRef.current);
    };

    // 拖到一半這一頁就沒了（面板關掉、換了標籤頁）：把正在試聽的音量記下來，不然下次調音量會跳回去。
    const onVolumeChangeRef = useRef(onVolumeChange);
    useEffect(() => {
        onVolumeChangeRef.current = onVolumeChange;
    }, [onVolumeChange]);
    useEffect(() => () => {
        if (isDraggingRef.current) {
            onVolumeChangeRef.current(pendingVolumeRef.current);
        }
    }, []);

    const shownVolume = isVolumeFixed ? (isMuted ? 0 : 1) : sliderVolume;
    const percent = `${Math.round(shownVolume * 100)}%`;

    return (
        <>
            <div className="flex h-10 items-center gap-2">
                <PanelIconButton
                    label={t('ui.volume')}
                    onClick={(event) => {
                        event.stopPropagation();
                        onToggleMute();
                    }}
                >
                    {isMuted || shownVolume === 0 ? <VolumeX size={17} /> : shownVolume < 0.5 ? <Volume1 size={17} /> : <Volume2 size={17} />}
                </PanelIconButton>

                <PanelSlider
                    value={shownVolume}
                    onPreview={handleSliderInput}
                    onCommit={commitVolumeChange}
                    label={t('ui.volume')}
                    valueText={percent}
                    disabled={isVolumeFixed}
                />

                <span className={`w-[38px] shrink-0 text-right text-xs tabular-nums text-[color:var(--st-t2)]${isVolumeFixed ? ' opacity-40' : ''}`}>
                    {percent}
                </span>
            </div>
            {isVolumeFixed && (
                <p className="-mt-1 px-1 pb-1 text-xs leading-4 text-[color:var(--st-t3)]">{t('hifi.player.volumeFixed')}</p>
            )}
        </>
    );
};

export default VolumeRow;
