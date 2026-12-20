import React from 'react';
import { AudioWaveform } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePlaybackStore } from '../../stores/usePlaybackStore';

// src/components/panelTab/ExternalPlayerNotice.tsx
// 音訊效果器視窗頂上的說明：這首歌由平臺自己的播放器播放（外部播放路由），聲音不經過 Folia，均衡器和音效都不起作用，
// 設定留著給別的歌用。樣子照 hifi/HifiBypassNotice.tsx；不在外部路由上時什麼都不畫。

/** 正在放的歌由平臺自己的播放器發聲（外部播放路由）。 */
export const useIsExternalPlayerRoute = (): boolean => usePlaybackStore(state => state.playbackRoute === 'external');

const ExternalPlayerNotice: React.FC = () => {
    const { t } = useTranslation();
    const external = useIsExternalPlayerRoute();

    if (!external) {
        return null;
    }

    return (
        <div role="note" className="mb-4 flex items-start gap-3 rounded-xl bg-[var(--st-card)] px-4 py-3 shadow-[0_0_0_1px_var(--st-line)]">
            <AudioWaveform size={16} aria-hidden className="mt-0.5 shrink-0 text-[color:var(--st-t2)]" />
            <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-5">{t('status.externalBypassTitle')}</p>
                <p className="mt-0.5 text-xs leading-[18px] text-[color:var(--st-t2)]">{t('status.externalBypassBody')}</p>
            </div>
        </div>
    );
};

export default ExternalPlayerNotice;
