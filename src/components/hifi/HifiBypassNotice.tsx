import React from 'react';
import { AudioWaveform } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useIsHifiRoute } from './useHifiSignalPath';

// src/components/hifi/HifiBypassNotice.tsx
// 音訊效果器視窗頂上的說明：這首歌走 HiFi（mpv 直接送到輸出裝置），均衡器和音效都繞過了，設定留著給原來的引擎用。
// 樣子照 equalizer/ModCurveNotice.tsx；不在 HiFi 路線上時什麼都不畫。

const HifiBypassNotice: React.FC = () => {
    const { t } = useTranslation();
    const isHifiRoute = useIsHifiRoute();

    if (!isHifiRoute) {
        return null;
    }

    return (
        <div role="note" className="mb-4 flex items-start gap-3 rounded-xl bg-[var(--st-card)] px-4 py-3 shadow-[0_0_0_1px_var(--st-line)]">
            <AudioWaveform size={16} aria-hidden className="mt-0.5 shrink-0 text-[color:var(--st-t2)]" />
            <div className="min-w-0 flex-1">
                <p className="text-[13px] leading-5">{t('hifi.player.bypassNoticeTitle')}</p>
                <p className="mt-0.5 text-xs leading-[18px] text-[color:var(--st-t2)]">{t('hifi.player.bypassNoticeBody')}</p>
            </div>
        </div>
    );
};

export default HifiBypassNotice;
