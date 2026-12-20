import React, { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { LibraryAccountSurfaceProps } from '../../core/account/account.contract';
import { useLibraryAccountPendingSwitch, type LibraryProviderSwitchView } from '../../core/account/useLibraryAccount';
import { useLibraryTuiAccountKeys } from './useLibraryTuiAccountKeys';

// src/library/suites/tui/LibraryTuiAccount.tsx
// TUI 的 account surface（Library v2 · A6，開發版）：平臺切換確認，疊在 TUI 首頁（以及集合層）之上。登入不在這裡：
// 選未登入的平臺開啟共用的登入視窗（src/components/login）。資料來自賬戶 controller 的繫結（useLibraryAccountPendingSwitch），
// 動作調 controller；不碰 omni 與賬戶 store。待確認切換在 controller 裡，換 suite 會重掛這個元件，接著顯示同一個請求。
// - 層：自己渲染一個 fixed 全屏層（z-200，與網格的確認框同層），
//   掛 data-folia-keyboard-window（可互動時）讓 TUI 首頁 / 集合層的按鍵與全域性熱鍵讓路，按鍵由捕獲監聽獨佔
//   （useLibraryTuiAccountKeys）；data-ponder-page-scope="none" 與其它 TUI surface 一致。
// - 切換確認（account-switch-confirm）：Enter 確認、Esc 取消；不等 confirmSwitch 走完，controller 同步清掉待確認
//   請求，層隨之收起。

/**
 * 方框（及嵌在上邊框裡的標題）的底色：跟隨應用的 --bg-color，沒定義時（例如探針頁）回落到主題背景色，
 * 否則底色透明，上邊框會從標題文字中間穿過。
 */
const resolveTuiBoxBackground = (themeBackground: string | undefined) => (
    themeBackground ? `var(--bg-color, ${themeBackground})` : 'var(--bg-color, Canvas)'
);

const LibraryTuiAccountConfirm: React.FC<{
    view: LibraryProviderSwitchView;
    accentColor: string;
    boxBackground: string;
    onConfirm: () => void;
    onCancel: () => void;
}> = ({
    view,
    accentColor,
    boxBackground,
    onConfirm,
    onCancel,
}) => {
    const { t } = useTranslation();
    return (
        <section
            role="alertdialog"
            aria-modal="true"
            aria-label={view.title}
            data-tui-account-confirm={view.request.to}
            data-tui-confirm-reason={view.request.reason}
            className="relative w-full max-w-md border px-4 pb-3 pt-4 text-[13px]"
            style={{ borderColor: accentColor, backgroundColor: boxBackground, color: 'var(--text-primary)' }}
        >
            <h3 className="absolute -top-2.5 left-3 px-1 font-bold" style={{ color: accentColor, backgroundColor: boxBackground }}>
                {view.title}
            </h3>
            <p data-tui-confirm-message>{view.description}</p>
            <div className="mt-2 flex flex-wrap items-center gap-x-3">
                <button type="button" data-tui-confirm-answer="confirm" onClick={onConfirm} className="hover:underline" style={{ color: accentColor }}>
                    {`[${t('libraryTui.confirm')}]`}
                </button>
                <button type="button" data-tui-confirm-answer="cancel" onClick={onCancel} className="opacity-70 hover:opacity-100">
                    {`[${t('libraryTui.cancel')}]`}
                </button>
                <span className="text-[11px] opacity-50">{t('libraryTui.promptHint')}</span>
            </div>
        </section>
    );
};

const LibraryTuiAccount: React.FC<LibraryAccountSurfaceProps> = ({ account, theme, isInteractive }) => {
    const pendingSwitch = useLibraryAccountPendingSwitch(account);
    const accentColor = theme.accentColor || 'currentColor';
    const boxBackground = resolveTuiBoxBackground(theme.backgroundColor);
    const containerRef = useRef<HTMLDivElement>(null);
    const visible = Boolean(pendingSwitch);

    // 顯示出來時把焦點拿進層裡：首頁上開著的行內輸入框不該繼續接收按鍵。
    useEffect(() => {
        if (visible && isInteractive) containerRef.current?.focus({ preventScroll: true });
    }, [visible, isInteractive, pendingSwitch?.request.id]);

    useLibraryTuiAccountKeys({
        isActive: visible && isInteractive,
        containerRef,
        onKey: (key) => {
            if (!pendingSwitch) return false;
            const requestId = pendingSwitch.request.id;
            // 不 await：controller 同步清掉待確認請求，層隨之收起；離開舊平臺與讀賬號在後臺走完。
            if (key === 'Enter') void account.confirmSwitch(requestId);
            else if (key === 'Escape') account.cancelSwitch(requestId);
            else return false;
            return true;
        },
    });

    if (!pendingSwitch) return null;

    return (
        <div
            ref={containerRef}
            tabIndex={-1}
            data-tui-account="confirm"
            data-ponder-page-scope="none"
            data-folia-keyboard-window={isInteractive ? 'true' : undefined}
            className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50 p-4 font-mono outline-none"
            // 點在遮罩上不把焦點交出去（按鍵照樣歸這一層，這裡只是別讓首頁的元素拿到焦點）。
            onMouseDown={event => {
                if (event.target === event.currentTarget) event.preventDefault();
            }}
        >
            <LibraryTuiAccountConfirm
                view={pendingSwitch}
                accentColor={accentColor}
                boxBackground={boxBackground}
                onConfirm={() => void account.confirmSwitch(pendingSwitch.request.id)}
                onCancel={() => void account.cancelSwitch(pendingSwitch.request.id)}
            />
        </div>
    );
};

export default LibraryTuiAccount;
