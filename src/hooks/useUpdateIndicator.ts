import { useEffect, useState } from 'react';

// src/hooks/useUpdateIndicator.ts

// 首頁「發現新版本」提示：開著更新檢查、檢測到新版本、且使用者還沒在設定裡看過它時為 true。
// 設定面板開啟後會 markUpdateSeen，經 onUpdateStatusChanged 推回來，提示隨之消失。非桌面端恆為 false。
export function useUpdateIndicator(): boolean {
    const [updateStatus, setUpdateStatus] = useState<ElectronUpdateStatus | null>(null);

    useEffect(() => {
        if (!window.electron?.getUpdateStatus) {
            return;
        }

        let disposed = false;

        window.electron.getUpdateStatus().then((status) => {
            if (!disposed) {
                setUpdateStatus(status);
            }
        }).catch(() => {
            if (!disposed) {
                setUpdateStatus(null);
            }
        });

        const unsubscribe = window.electron.onUpdateStatusChanged?.((status) => {
            setUpdateStatus(status);
        });

        return () => {
            disposed = true;
            unsubscribe?.();
        };
    }, []);

    return Boolean(
        updateStatus?.updateCheckEnabled &&
        updateStatus.availableVersion &&
        !updateStatus.updateSeen
    );
}
