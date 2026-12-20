import React from 'react';
import { useTranslation } from 'react-i18next';
import { listLibrarySuites } from '../registry';
import { useActiveLibrarySuiteId } from './librarySuiteChoice';
import { switchLibrarySuite } from './switchLibrarySuite';
import { resolveReducedMotion, useMotionSettingsStore } from '../../stores/useMotionSettingsStore';
import { useIsBottomLayoutCompact } from '../../stores/useBottomDockStore';

// src/library/app/DevLibraryRendererSwitch.tsx
// 開發驗證浮層：在各套 UI suite 之間切換當前開啟的集合，
// 用來驗收 Library Core（換 UI 不重新請求、不丟篩選與焦點）。保留作開發驗證入口，預設關閉；
// 只有開發版顯式啟用額外 suite 時才裝配（TUI 使用 VITE_LIBRARY_TUI=true），不作為正式設定項。
// 按鈕列表來自 registry（R3 之前是寫死的 grid / tui）；data-renderer 沿用舊名，e2e 用它定位。
// P3.4 起首頁上也出現（切換首頁 surface）：首頁上貼著左下角（bottom-2）——稍高一點的位置是 GridMap 批次面板的
// 按鈕，右下角是線上 provider 切換器，頂上是桌面版的標題欄與首頁頁頭；集合層上仍在原來的位置。
// P4.3 起歌手頁上也出現：貼著底邊居中——左邊是網格歌手頁的資訊面板（編輯歌手的按鈕在它底部），右邊是專輯列表按鈕。
// B0 起和設定項寫同一個 store；按下的按鈕是實際生效的 suite（store 裡的選擇可能在這個建置裡不可用）。

const PLACEMENT_CLASS = {
    collection: 'bottom-12 left-4',
    artist: 'bottom-2 left-1/2 -translate-x-1/2',
    home: 'bottom-2 left-2',
} as const;

const DevLibraryRendererSwitch: React.FC<{ sessionKey: string; placement?: keyof typeof PLACEMENT_CLASS }> = ({
    sessionKey,
    placement = 'collection',
}) => {
    const { t } = useTranslation();
    const activeSuite = useActiveLibrarySuiteId();
    const reduceMotion = useMotionSettingsStore(state => resolveReducedMotion(state, 'uiMicroMotion'));
    // 緊湊檔（視窗窄於 960，progress-bar v3）底部只留進度條膠囊，這條挪到左上角（標題欄和牆的返回按鈕下面）。
    const isCompact = useIsBottomLayoutCompact();

    return (
        <div
            data-testid="dev-library-renderer-switch"
            data-placement={placement}
            className={`fixed ${isCompact ? 'top-[76px] left-2' : PLACEMENT_CLASS[placement]} z-[120] flex items-center gap-1 rounded-full border border-dashed border-current/30 px-2 py-1 font-mono text-[11px] backdrop-blur-md`}
            style={{
                backgroundColor: 'color-mix(in srgb, var(--bg-color) 80%, transparent)',
                color: 'var(--text-primary)',
            }}
        >
            <span className="px-1 opacity-50">{`DEV · ${t('libraryTui.rendererSwitch')}`}</span>
            {listLibrarySuites().map(suite => (
                <button
                    key={suite.id}
                    type="button"
                    data-renderer={suite.id}
                    data-suite={suite.id}
                    aria-pressed={activeSuite === suite.id}
                    onClick={() => switchLibrarySuite(sessionKey, suite.id)}
                    className={`rounded-full px-2 py-0.5 ${reduceMotion ? 'transition-none' : 'transition-[background-color,opacity] duration-150'} ${activeSuite === suite.id ? 'bg-current/15 font-bold' : 'opacity-60 hover:opacity-100'}`}
                >
                    {t(suite.labelKey)}
                </button>
            ))}
        </div>
    );
};

export default DevLibraryRendererSwitch;
