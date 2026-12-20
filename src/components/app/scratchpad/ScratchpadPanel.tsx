import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ChevronLeft, Maximize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { ScratchpadTab } from '../../../stores/useScratchpadStore';
import ScratchpadBand, { ScratchpadSlim } from './ScratchpadBand';
import ScratchpadGreeting from './ScratchpadGreeting';
import { useScratchpadHistory } from './useScratchpadHistory';
import { SCRATCHPAD_TABS } from './scratchpadLook';
import { PAPER_FACE_VARIANTS, panelPaperFrame, usePaperMotions, useViewSize } from './scratchpadPaper';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';

// src/components/app/scratchpad/ScratchpadPanel.tsx
// 左緣的面板（設計稿 A 按 F 定稿適配；蓋在牆上，不推開牆）：四頁各一條米白的紙——這一頁是頂上的資訊條（ScratchpadBand），
// 另外三頁是壓在底部的細紙帶（ScratchpadSlim），點一下換過去；與展開整頁一一對應（scratchpadPaper.ts 的檔案頭）。
// 原來左邊一列豎排頁籤，使用者嫌佔地方（2026-11-07），換成這樣，展開 / 收起時三條紙各自從原位長過去、縮回來。
// 換頁時三條紙照展開整頁的走法挪：底部那條升到頂上、長高；頂上那條從上方出去，再從下面升回到底部。
// 資訊條下面是放大的問候和一道點綴色的短槓，再下面是這一頁（宿主交進來的 children：說明、列表、底部按鈕）。
// 資訊條左端是收起（返回箭頭，使用者定），右端探出面板的那一截上是「展開整頁」。分割槽靠深淺不同的黑，不畫描邊與分割線。
// 展開整頁時不用它，換成 ScratchpadSheet（傾斜的紙）。

const TAB_TITLE_KEYS: Record<ScratchpadTab, string> = { notes: 'scratchpad.title', history: 'scratchpad.history', queue: 'scratchpad.queue', comments: 'songNotes.title' };

type PaperMode = 'band' | 'slim';

type ScratchpadPanelProps = {
    tab: ScratchpadTab;
    notesCount: number;
    queueCount: number;
    /** 寫過評論或打過標籤的歌有幾首。 */
    commentsCount: number;
    /** 底部細紙帶的上下次序（與展開整頁共用，useSlimOrder）。 */
    slimOrder: readonly ScratchpadTab[];
    onSelectTab: (tab: ScratchpadTab) => void;
    onClose: () => void;
    expandLabel: string;
    expandDisabled: boolean;
    onExpand: () => void;
    expandRef: React.Ref<HTMLButtonElement>;
    /** 資訊條下面那句放大的問候（「評論」頁不要：那裡是歌曲頭，沒歌時它自己寫問候）。 */
    showIntro?: boolean;
    children: React.ReactNode;
};

const ScratchpadPanel: React.FC<ScratchpadPanelProps> = ({
    tab, notesCount, queueCount, commentsCount, slimOrder, onSelectTab, onClose, expandLabel, expandDisabled, onExpand, expandRef, showIntro = true, children,
}) => {
    const { t } = useTranslation();
    const calm = useReducedMotionFor('uiMicroMotion');
    // 紙上寫播放歷史有幾首：只在面板開著時讀（面板關著不掛這個元件）。
    const historyCount = useScratchpadHistory().length;
    const counts: Record<ScratchpadTab, number> = { notes: notesCount, history: historyCount, queue: queueCount, comments: commentsCount };
    const view = useViewSize();
    const motionOf = usePaperMotions<PaperMode>('slim');
    const indexOf = (id: ScratchpadTab) => String(SCRATCHPAD_TABS.indexOf(id) + 1).padStart(2, '0');

    return (
        <>
            {SCRATCHPAD_TABS.map(id => {
                const mode: PaperMode = id === tab ? 'band' : 'slim';
                const frame = panelPaperFrame(mode === 'band' ? 'band' : slimOrder.indexOf(id), view.width, view.height);
                // 繞一圈去底部時從視窗上方出去、從視窗下面回來。
                const paperMotion = motionOf(id, mode, frame, { calm, above: -24, below: view.height + 24 });
                const title = t(TAB_TITLE_KEYS[id]);
                const countLabel = t('scratchpad.count', { count: counts[id] });
                return (
                    <motion.div
                        key={id}
                        className={`scratchpad-panel-paper is-${mode}`}
                        data-page={id}
                        initial={false}
                        animate={paperMotion.animate}
                        transition={paperMotion.transition}
                    >
                        <div className="scratchpad-panel-paper-sheet">
                            {/* 退場的那一面拿的是 AnimatePresence 的 custom（這一次的動法）：繞一圈時它要留到出了視口才換。 */}
                            <AnimatePresence initial={false} custom={paperMotion}>
                                <motion.div
                                    key={mode}
                                    className="scratchpad-sheet-band-face"
                                    custom={paperMotion}
                                    variants={PAPER_FACE_VARIANTS}
                                    initial="hidden"
                                    animate="shown"
                                    exit="gone"
                                >
                                    {mode === 'band' ? (
                                        <ScratchpadBand tab={id} index={indexOf(id)} title={title} count={counts[id]} />
                                    ) : (
                                        <ScratchpadSlim
                                            tab={id}
                                            index={indexOf(id)}
                                            title={title}
                                            countLabel={countLabel}
                                            openLabel={t('scratchpad.expandPage')}
                                            ariaLabel={`${title} · ${countLabel}`}
                                            onOpen={onSelectTab}
                                        />
                                    )}
                                </motion.div>
                            </AnimatePresence>
                        </div>
                    </motion.div>
                );
            })}
            <div className="scratchpad-sheet">
                {/* 頂上那條資訊條的位子（紙本身在上面那一層裡挪）：左端收起，右端探出面板的那一截上是「展開整頁」（使用者定，2026-11-06）。
                    兩顆都不放進紙裡：換頁時紙在挪，按鈕要是跟著走，收回整頁時焦點要落回的那一顆會被換掉。 */}
                <div className="scratchpad-panel-band">
                    <button type="button" className="scratchpad-band-fold" title={t('scratchpad.close')} aria-label={t('scratchpad.close')} onClick={onClose}>
                        <ChevronLeft aria-hidden="true" />
                    </button>
                    <button
                        ref={expandRef}
                        type="button"
                        className="scratchpad-band-expand"
                        data-scratchpad-action="toggle-canvas"
                        disabled={expandDisabled}
                        title={expandLabel}
                        aria-label={expandLabel}
                        aria-pressed={false}
                        onClick={onExpand}
                    >
                        <Maximize2 aria-hidden="true" />
                    </button>
                </div>
                {/* 按時段的問候放大（短版，使用者定 2026-11-06：長版留給展開整頁），下面一道短槓；這一頁的說明在 children 的最上面（隨頁換）。 */}
                {showIntro && (
                    <div className="scratchpad-intro">
                        <ScratchpadGreeting long={false} headline />
                        <span className="scratchpad-intro-rule" aria-hidden="true" />
                    </div>
                )}
                {children}
            </div>
        </>
    );
};

export default ScratchpadPanel;
