import React from 'react';
import { Route } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { QuickTile } from '../panelTab/controls/QuickTile';
import { openHifiSignalPath } from './hifiPanelStore';
import { playbackRouteSummary } from './playbackRouteSummary';
import { useHifiSignalPath } from './useHifiSignalPath';
import { useWebAudioSignal } from './useWebAudioSignal';

// 音質頁複用控制頁的訊號鏈路卡片樣式；名字後面帶上當前鏈路的一詞概括，細節在開啟的彈窗中展示。

export const PlaybackSignalPathButton: React.FC = () => {
    const { t } = useTranslation();
    const summary = playbackRouteSummary(useHifiSignalPath(), useWebAudioSignal());
    return (
        <div className="grid min-w-0 px-1 py-2">
            <QuickTile
                kind="open"
                lit={summary === 'nativePassthrough'}
                icon={<Route size={18} />}
                label={summary
                    ? t('hifi.player.signalPathTile', { verdict: t(`hifi.route.${summary}`) })
                    : t('hifi.web.openSignalPath')}
                aria-haspopup="dialog"
                onClick={openHifiSignalPath}
            />
        </div>
    );
};
