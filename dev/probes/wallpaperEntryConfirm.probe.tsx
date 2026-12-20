import React, { useEffect, useState } from 'react';
import ConfirmDialog from '../../src/components/shared/ConfirmDialog';
import { useWallpaperEntryConfirmDialog } from '../../src/components/app/dialogs/useAppDialogsModel';
import { useDesktopSettingsStore } from '../../src/stores/useDesktopSettingsStore';
import type { ProbeDefinition } from './definition';

// dev/probes/wallpaperEntryConfirm.probe.tsx

/**
 * 進入桌布模式前的首次確認：真實的 store 動作 + 真實的 ConfirmDialog 屬性 hook（AppDialogs 同一份）。
 * 「設定卡片 / 命令面板 / 托盤請求」三個入口最終都調 handleToggleWallpaperMode，探針裡用按鈕代表它們，
 * saveSettings 被替換成記錄器，呼叫結果映象到 data 屬性供用例斷言。第一次進入確認並記下已確認，
 * 之後再次進入不再彈窗。
 */
const WallpaperEntryConfirmProbe: React.FC = () => {
    const [saved, setSaved] = useState<string[]>([]);
    const [ready, setReady] = useState(false);
    const wallpaperMode = useDesktopSettingsStore(state => state.wallpaperMode);
    const wallpaperEntryConfirmed = useDesktopSettingsStore(state => state.wallpaperEntryConfirmed);
    const dialog = useWallpaperEntryConfirmDialog(false);

    useEffect(() => {
        (window as unknown as { electron: unknown }).electron = {
            saveSettings: async (key: string, value: unknown) => {
                setSaved(prev => [...prev, `${key}=${String(value)}`]);
            },
        };
        setReady(true);
        return () => {
            delete (window as unknown as { electron?: unknown }).electron;
        };
    }, []);

    return (
        <div
            className="flex w-[480px] flex-col gap-4 p-8 text-zinc-100"
            data-probe-wallpaper-confirm={ready ? 'ready' : 'booting'}
            data-probe-saved={saved.join(',')}
            data-probe-wallpaper-mode={String(wallpaperMode)}
            data-probe-confirmed={String(wallpaperEntryConfirmed)}
        >
            <button
                type="button"
                data-probe="enter"
                className="rounded bg-zinc-800 px-3 py-2"
                onClick={() => useDesktopSettingsStore.getState().handleToggleWallpaperMode(true)}
            >
                enter
            </button>
            <button
                type="button"
                data-probe="leave"
                className="rounded bg-zinc-800 px-3 py-2"
                onClick={() => useDesktopSettingsStore.getState().handleToggleWallpaperMode(false)}
            >
                leave
            </button>
            <ConfirmDialog {...dialog} />
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'wallpaperEntryConfirm',
    title: 'Wallpaper mode · 进入前确认',
    description: '第一次进入先弹确认，取消不进入、确认后才写入 wallpaper_mode；之后进入不再弹窗；退出不弹确认；文案说明退出方式。',
    Component: WallpaperEntryConfirmProbe,
};

export default probe;
