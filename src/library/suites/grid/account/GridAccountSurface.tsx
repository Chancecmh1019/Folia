import React from 'react';
import { createPortal } from 'react-dom';
import type { LibraryAccountSurfaceProps } from '../../../core/account/account.contract';
import { useLibraryAccountPendingSwitch } from '../../../core/account/useLibraryAccount';
import ConfirmDialog from '../../../../components/shared/ConfirmDialog';

// src/library/suites/grid/account/GridAccountSurface.tsx
// 網格的 account surface（Library v2 · A5）：待確認切換的確認框（通用 ConfirmDialog，portal 到 body，fixed z-200
// 蓋住首頁與切換器）。登入本身畫在登入窗口裡（src/components/login，App 掛一個，所有 suite 共用），網格首頁的
// 登入按鈕和右下角的藥丸開啟它。別的 suite 沒有 account surface 時由宿主經 registry 回退到這裡（bravais 就是）。
// 宿主解除安裝時關閉登入、取消待確認切換的邏輯在宿主（LibraryAccountHost），不在這裡。

const GridAccountSurface: React.FC<LibraryAccountSurfaceProps> = ({ account, isDaylight }) => {
    const pendingSwitch = useLibraryAccountPendingSwitch(account);
    if (!pendingSwitch || typeof document === 'undefined') return null;
    return createPortal(
        <ConfirmDialog
            isOpen
            isDaylight={isDaylight}
            title={pendingSwitch.title}
            description={pendingSwitch.description}
            // 不等切換走完（離開舊平臺、讀賬號）：controller 同步清掉待確認請求，框隨之收起。眼下切換不再確認，這個框不會出現。
            onConfirm={() => void account.confirmSwitch(pendingSwitch.request.id)}
            onClose={() => void account.cancelSwitch(pendingSwitch.request.id)}
        />,
        document.body,
    );
};

export default GridAccountSurface;
