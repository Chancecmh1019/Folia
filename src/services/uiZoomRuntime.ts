import { useDesktopSettingsStore } from '../stores/useDesktopSettingsStore';
import { resolveUiZoomFactor } from '../utils/uiZoom';

// src/services/uiZoomRuntime.ts
// 介面縮放（#1264）套到主視窗上：啟動時在首屏渲染前套一次，之後跟著設定改。只在桌面版的主視窗裝
// （bootstrap.tsx）；遙控視窗尺寸固定，不縮放。

let installed = false;

/** 按當前設定縮放這個視窗，並在開關或擋位改動時跟著改。web 版沒有 preload，什麼也不做。 */
export const installUiZoom = () => {
    const electron = window.electron;
    if (installed || !electron?.setPageZoomFactor) return;
    installed = true;
    // 和視窗現在的縮放比，不和上次設的比：預設選單的 Ctrl+=/-/0 會繞過設定改掉它，再選一次同一擋要能改回來。
    // 啟動時也一樣：同源頁面按源記著的縮放（例如以前按過 Ctrl+-）不一樣就蓋掉。
    const apply = (enabled: boolean, step: Parameters<typeof resolveUiZoomFactor>[1]) => {
        const factor = resolveUiZoomFactor(enabled, step);
        if (Math.abs(electron.getPageZoomFactor() - factor) < 0.001) return;
        electron.setPageZoomFactor(factor);
        console.info(`[UiZoom] page zoom ${Math.round(factor * 100)}%`);
    };
    const initial = useDesktopSettingsStore.getState();
    apply(initial.uiZoomEnabled, initial.uiZoomStep);
    useDesktopSettingsStore.subscribe(state => apply(state.uiZoomEnabled, state.uiZoomStep));
};
