import { create } from 'zustand';
import i18n from '../i18n/config';
import { getStoredBoolean, setStoredBoolean } from './storagePrimitives';
import { setStatusMessage } from './useStatusMessageStore';

// src/stores/useLyricFallbackSettingsStore.ts
// 匿名歌詞與資訊保底的總開關（src/services/lyricFallback/）：沒裝某個平臺、或平臺沒就緒時，由宿主匿名去平臺網頁介面取歌詞、
// 歌曲資訊和副歌。預設開，新裝和升級都一樣。設定 → 音源頁的「匿名保底」一組和命令面板 lyric-fallback-toggle 讀寫它；保底的
// 路由經 fallbackSwitch.ts 讀它。
//
// 存成布林值（'true' / 'false'，沒存過是開）。將來要按平臺分別開關時，另加一個鍵記「關掉的平臺」，這個鍵照舊是總開關、
// 不改形狀：讀舊值的版本把別的形狀讀成關。

/** 總開關的儲存鍵：已經發布的名字，不改名。 */
export const LYRIC_FALLBACK_ENABLED_KEY = 'lyric_fallback_enabled';

export type LyricFallbackSettingsState = {
    enabled: boolean;
    /** Sets it quietly (the fallback's own switch, fallbackSwitch.ts). */
    setEnabled: (enabled: boolean) => void;
    /** What the listener's controls call (the settings toggle, the command palette): sets it and says so. */
    handleToggleEnabled: (enabled: boolean) => void;
    toggleEnabled: () => void;
};

export const useLyricFallbackSettingsStore = create<LyricFallbackSettingsState>((set, get) => ({
    enabled: getStoredBoolean(LYRIC_FALLBACK_ENABLED_KEY, true),
    setEnabled: (enabled) => {
        if (get().enabled === enabled) return;
        set({ enabled });
        setStoredBoolean(LYRIC_FALLBACK_ENABLED_KEY, enabled);
    },
    handleToggleEnabled: (enabled) => {
        get().setEnabled(enabled);
        setStatusMessage({ type: 'info', text: i18n.t(enabled ? 'notifications.lyricFallbackOn' : 'notifications.lyricFallbackOff'), channel: `setting:${LYRIC_FALLBACK_ENABLED_KEY}` });
    },
    toggleEnabled: () => get().handleToggleEnabled(!get().enabled),
}));
