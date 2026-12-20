import { useEffect, useRef, useState } from 'react';
import type { OnlineProviderId } from '../../types/onlineMusic';
import type {
    LibraryAccountController,
    LibraryProviderSwitchCleanupPort,
} from '../core/account/account.contract';
import { createProviderAccountController } from '../core/account/providerAccountController.service';
import { createProviderAccountDeps } from '../core/account/providerAccountDeps.service';

// src/library/app/useLibraryAccountController.ts
// 應用持有的線上賬戶 controller（Library v2 · A4）：App 裡呼叫一次——退出前的確認框與播放器的控制程式碼只有 App 有。
// controller 只建一次，壽命跟著呼叫方（App 解除安裝時 dispose）；退出、那一問與播放器埠經 ref 指向每次渲染的最新實現，
// 所以 controller 不隨渲染重建。讀賬號走預設裝配（omni.readAccount）。

export type LibraryAccountHostTables = {
    /** 退出一個平臺的登入（App 的 useProviderSignOut：omni.signOutAccount 與「已退出登入」的提示）。 */
    logout: (providerId: OnlineProviderId) => Promise<void>;
    /** 退出之前問用的人（App 的 useProviderSignOut 的確認框）；回 false 就不退。 */
    confirmLogout: (request: { providerId: OnlineProviderId; removesSongs: boolean }) => Promise<boolean>;
    /** 平臺換了時的播放器埠（createLibraryAccountSwitchCleanupPort）。 */
    switchCleanup: LibraryProviderSwitchCleanupPort;
};

export const useLibraryAccountController = (tables: LibraryAccountHostTables): LibraryAccountController => {
    // 渲染時賦值（不放 effect）：effect 之前的窗口裡事務會讀到上一次渲染的表。
    const tablesRef = useRef(tables);
    tablesRef.current = tables;

    const createController = () => createProviderAccountController(createProviderAccountDeps({
        logout: providerId => tablesRef.current.logout(providerId),
        confirmLogout: request => tablesRef.current.confirmLogout(request),
        switchCleanup: {
            leaveProvider: (previous, next) => tablesRef.current.switchCleanup.leaveProvider(previous, next),
            holdsSongsOf: providerId => tablesRef.current.switchCleanup.holdsSongsOf(providerId),
            dropSongsOf: providerId => tablesRef.current.switchCleanup.dropSongsOf(providerId),
        },
    }));
    // StrictMode 會把 useState 的初始化函式調兩次：經 ref 讓兩次拿到同一個例項，不留一個沒人 dispose 的訂閱者。
    const seedRef = useRef<LibraryAccountController | null>(null);
    const [controller, setController] = useState(() => (seedRef.current ??= createController()));

    // 解除安裝時 dispose。開發版 StrictMode 會先模擬一次解除安裝再掛載：那次 dispose 之後換一個新 controller，
    // 真正解除安裝時才只 dispose 不重建。
    const disposedRef = useRef(false);
    useEffect(() => {
        if (disposedRef.current) {
            disposedRef.current = false;
            setController(createController());
            return undefined;
        }
        return () => {
            controller.dispose();
            disposedRef.current = true;
        };
        // createController 只讀 ref，不進依賴。
    }, [controller]);

    return controller;
};
