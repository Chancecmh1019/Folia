import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Menu as MenuIcon, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useReducedMotionFor } from '../../../../hooks/useReducedMotionFor';
import { tabTarget } from '../../../shared/sheetKeys';
import { kitTransition } from '../kit/motion';
import SettingsSearchField from './SettingsSearchField';
import SettingsSideList from './SettingsSideList';
import type { SettingsNavGroup, SettingsSectionId } from './settingsNavModel';
// src/components/modal/settings/navigation/SettingsCompactNav.tsx
// 緊湊檔（窄於 768px）的設定導航：頂上一行只有選單按鈕、搜尋框和關閉按鈕，沒有橫排的分類條。
// 選單按鈕開啟的就是寬屏那個側欄（分組標題、Help 在底部），只是不帶搜尋框——搜尋框留在頂欄上。
// 關閉按鈕也在這條欄的右端，所以頁首那邊不再畫（`PageHeader showClose={false}`）。
// 選完一個類別、按 Escape、點遮罩都會把它收起；收起後焦點回到選單按鈕。

type SettingsCompactNavProps = {
    groups: SettingsNavGroup[];
    /** The category on screen, 'help', or null while search results are shown. */
    activeId: SettingsSectionId | 'help' | null;
    onSelectSection: (sectionId: SettingsSectionId) => void;
    onSelectHelp: () => void;
    query: string;
    onQueryChange: (query: string) => void;
    /** Enter in the search field. */
    onSubmitQuery: () => void;
    /** 遮罩跟著日夜走：日光主題下一層黑太重，和彈窗自己的遮罩不一致。 */
    isDaylight: boolean;
    /** 關閉整個設定彈窗：緊湊檔的關閉按鈕在這條頂欄的右端，頁眉裡不再有第二顆。 */
    onClose: () => void;
    closeLabel: string;
};

const DRAWER_ID = 'settings-nav-drawer';
/** What Tab stops at inside the drawer. */
const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

export const SettingsCompactNav: React.FC<SettingsCompactNavProps> = ({
    groups,
    activeId,
    onSelectSection,
    onSelectHelp,
    query,
    onQueryChange,
    onSubmitQuery,
    isDaylight,
    onClose,
    closeLabel,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    const [isOpen, setIsOpen] = useState(false);
    const menuRef = useRef<HTMLButtonElement>(null);
    const drawerRef = useRef<HTMLDivElement>(null);
    const navLabel = t('options.settingsNavMenu');

    // 開啟時把焦點直接放到第一個分類上：鍵盤使用者接著 Tab 就走得下去，讀屏也念得出進來的是什麼。
    useEffect(() => {
        if (isOpen) {
            drawerRef.current?.querySelector<HTMLElement>('nav button')?.focus({ preventScroll: true });
        }
    }, [isOpen]);

    const close = () => {
        setIsOpen(false);
        // 焦點回到開啟抽屜的那顆按鈕，不留在正在退場的抽屜裡。
        menuRef.current?.focus({ preventScroll: true });
    };

    // 抽屜開著時 Escape 只收起抽屜。掛在 window 的捕獲階段：彈窗自己的 Escape 在冒泡階段，
    // 而焦點不一定在抽屜裡（點了抽屜裡的空白處焦點就落到 body），掛在抽屜元素上會漏掉。
    useEffect(() => {
        if (!isOpen) return;
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            setIsOpen(false);
            menuRef.current?.focus({ preventScroll: true });
        };
        window.addEventListener('keydown', handleKeyDown, true);
        return () => window.removeEventListener('keydown', handleKeyDown, true);
    }, [isOpen]);

    // Tab 只在這個抽屜裡轉：滑鼠點不到遮罩後面的頂欄和內容，鍵盤也不該跑出去。
    const handleDrawerKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Tab' || !drawerRef.current) {
            return;
        }
        const focusables = [...drawerRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const current = focusables.indexOf(document.activeElement as HTMLElement);
        const target = tabTarget(focusables.length, current, event.shiftKey);
        if (target === null) {
            return;
        }
        event.preventDefault();
        focusables[target]?.focus();
    };

    return (
        <>
            <div className="relative z-20 flex shrink-0 items-center gap-2 border-b border-[var(--st-line)] bg-[var(--st-side)] px-3 py-2">
                <button
                    ref={menuRef}
                    type="button"
                    onClick={() => setIsOpen(true)}
                    aria-expanded={isOpen}
                    aria-controls={DRAWER_ID}
                    aria-label={navLabel}
                    title={navLabel}
                    data-testid="settings-nav-toggle"
                    className="st-t-fast grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[color:var(--st-t2)] transition-colors hover:bg-[var(--st-fill)] hover:text-[color:var(--st-t1)]"
                >
                    <MenuIcon size={16} />
                </button>
                <SettingsSearchField
                    query={query}
                    onQueryChange={onQueryChange}
                    onSubmitQuery={onSubmitQuery}
                    className="min-w-0 flex-1"
                />
                <button
                    type="button"
                    onClick={onClose}
                    aria-label={closeLabel}
                    title={closeLabel}
                    data-testid="settings-close"
                    className="st-t-fast grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[color:var(--st-t2)] transition-colors hover:bg-[var(--st-fill)] hover:text-[color:var(--st-t1)]"
                >
                    <X size={16} />
                </button>
            </div>
            <AnimatePresence>
                {isOpen && (
                    <div key="drawer" className="absolute inset-0 z-40">
                        {/* 遮罩擋住的只是彈窗裡這一層：點它收起抽屜，不關設定。
                            遮罩漸顯、抽屜整個從左邊滑進來，兩者同一個時長（設定 kit 的 unfold）。 */}
                        <motion.div
                            className={`absolute inset-0 ${isDaylight ? 'bg-black/30' : 'bg-black/50'}`}
                            onClick={close}
                            role="presentation"
                            initial={{ opacity: 0 }}
                            animate={{ opacity: 1 }}
                            exit={{ opacity: 0 }}
                            transition={kitTransition('unfold', calm)}
                        />
                        <motion.div
                            ref={drawerRef}
                            id={DRAWER_ID}
                            role="dialog"
                            aria-modal="true"
                            aria-label={navLabel}
                            onKeyDown={handleDrawerKeyDown}
                            data-testid="settings-nav-drawer"
                            initial={{ x: '-100%' }}
                            animate={{ x: 0 }}
                            exit={{ x: '-100%' }}
                            transition={kitTransition('unfold', calm)}
                            className="absolute inset-y-0 left-0 flex w-[248px] max-w-[82%] flex-col shadow-[0_18px_48px_rgba(0,0,0,0.35)]"
                        >
                            <SettingsSideList
                                groups={groups}
                                activeId={activeId}
                                onSelectSection={sectionId => {
                                    close();
                                    onSelectSection(sectionId);
                                }}
                                onSelectHelp={() => {
                                    close();
                                    onSelectHelp();
                                }}
                                query={query}
                                onQueryChange={onQueryChange}
                                onSubmitQuery={onSubmitQuery}
                                showSearch={false}
                            />
                        </motion.div>
                    </div>
                )}
            </AnimatePresence>
        </>
    );
};

export default SettingsCompactNav;
