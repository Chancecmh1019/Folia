import React, { useMemo } from 'react';
import { SettingsKitThemeContext, settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { kitMotionTokens } from '../../src/components/modal/settings/kit/motion';
import { SettingsAnchorProvider, useSettingsAnchorStore } from '../../src/components/modal/settings/navigation/SettingsAnchorContext';
import LyricsPage from '../../src/components/modal/settings/pages/LyricsPage';
import { SettingsPageContext, type SettingsPageContextValue } from '../../src/components/modal/settings/pages/settingsPageContext';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';
// dev/probes/playbackLyricsSettings.probe.tsx

/**
 * 設定裡的「歌詞」頁。
 *
 * 歌詞過濾入口是從實驗室搬過來的，這裡主要確認它作為「全域性時間偏移」的同組兄弟項
 * 渲染正常：兩行在同一張卡里相鄰，都是點開對話方塊的行。
 *
 * 只掛這一頁，不掛真的 SettingsModal：頁面從設定視窗拿的只有開啟這兩個對話方塊的回撥，
 * 其餘設定它自己從 store 讀。
 */
const PAGE_CONTEXT = {
    viewProps: {
        playback: {
            onOpenGlobalLyricOffsetSettings: () => {},
            onOpenLyricFilterSettings: () => {},
        },
    },
} as unknown as SettingsPageContextValue;

const PlaybackLyricsSettingsProbe: React.FC = () => {
    const store = useSettingsAnchorStore();
    const kitTheme = useMemo(() => ({ isDaylight: false, theme: DEFAULT_THEME }), []);

    return (
        <div
            className="min-h-screen bg-zinc-950 p-8"
            style={{
                '--text-primary': DEFAULT_THEME.primaryColor,
                '--text-secondary': DEFAULT_THEME.secondaryColor,
            } as React.CSSProperties}
        >
            <div
                className="st-window mx-auto max-w-3xl rounded-2xl bg-[var(--st-win)] px-8 pb-10 pt-2 text-[color:var(--st-t1)]"
                style={{ ...settingsTokens(false, DEFAULT_THEME), ...kitMotionTokens(false) }}
            >
                <SettingsKitThemeContext.Provider value={kitTheme}>
                    <SettingsAnchorProvider store={store} section="lyrics">
                        <SettingsPageContext.Provider value={PAGE_CONTEXT}>
                            <LyricsPage />
                        </SettingsPageContext.Provider>
                    </SettingsAnchorProvider>
                </SettingsKitThemeContext.Provider>
            </div>
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'playbackLyricsSettings',
    title: '設定·歌詞頁',
    description: '歌詞過濾入口與全域性時間偏移同組、相鄰渲染是否一致',
    Component: PlaybackLyricsSettingsProbe,
};

export default probe;
