import React, { Suspense, lazy, useRef } from 'react';
import { AnimatePresence } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { countRender } from '../../dev/renderCount';
import { usePonderStore } from '../../stores/usePonderStore';
import { useHoverTooltipStore } from '../../stores/useHoverTooltipStore';
import { usePonderHoverProbe } from '../../hooks/usePonderHoverProbe';
import { usePonderHoldToEnter } from './hold/usePonderHoldToEnter';
import { usePagePonderShortcut } from './hold/usePagePonderShortcut';
import { findPonderTarget } from './ponderRegistry';
import PonderHintCapsule from './PonderHintCapsule';
import PonderNavigationPage from './PonderNavigationPage';
import type { Theme } from '../../types';

// src/components/ponder/PonderHost.tsx
// 思索功能的唯一掛載點：常駐的懸停探測 + 提示膠囊，以及按需懶載入的教程層。
//
// 教程層單獨走 React.lazy，理由和 App.tsx:22 對 AutomixTransitionAnimation 的處理一樣：
// animejs 約 38KB gz，只有真的要看教程時才該下載它。

const PonderStage = lazy(() => import('./PonderStage'));

type PonderHostProps = {
    theme?: Theme;
    isDaylight: boolean;
};

const PonderHost: React.FC<PonderHostProps> = ({ theme, isDaylight }) => {
    // 游標跟隨必須一次重渲染都不產生，這個計數是那條約束唯一可驗證的出口。
    countRender('PonderHost');
    const { t } = useTranslation();
    const hoveredTargetId = usePonderStore(state => state.hoveredTargetId);
    const hasSession = usePonderStore(state => state.session !== null);
    // A hover tooltip at the pointer (the kit's Tooltip) is what the pointer rests there to read: the capsule, which
    // would sit on it or on what it explains, waits until it is gone. A key takes the tooltip down, G among them.
    const isTooltipShown = useHoverTooltipStore(state => state.shown > 0);

    // 長按進度往這四個節點上寫。節點由膠囊自己交上來（見 PonderHintCapsule）：換膠囊時頁面裡
    // 會有兩個，這裡指著的是在場的那一個的，退場的那個解除安裝時不會把它清掉。
    const wipeRef = useRef<HTMLDivElement | null>(null);
    const labelRef = useRef<HTMLSpanElement | null>(null);
    const holdLabelRef = useRef<HTMLSpanElement | null>(null);
    const cellRef = useRef<HTMLSpanElement | null>(null);

    const hoveredElementRef = usePonderHoverProbe();
    // 焦點在輸入框裡時 G 是打字，按住不會開啟什麼：這時不出懸停的膠囊，焦點離開再出。
    const canHoldG = usePonderHoldToEnter({ hoveredElementRef, wipeRef, labelRef, holdLabelRef, cellRef });
    // 頁面級 Ctrl+G 也是長按，共用下面這一個膠囊和同一組擦除動畫。
    const { isHolding: isPageHolding, targetId: pageTargetId } = usePagePonderShortcut({ wipeRef, labelRef, holdLabelRef, cellRef });

    const target = hoveredTargetId && canHoldG && !isTooltipShown ? findPonderTarget(hoveredTargetId) : null;
    // 膠囊上寫著「按滿了會講哪一個」。螢幕上常常同時壓著好幾個目標
    // （封面在面板裡、標籤頁在標籤排裡），不寫出來就只能靠猜。
    const namedTarget = isPageHolding
        ? (pageTargetId ? findPonderTarget(pageTargetId) : null)
        : target;

    return (
        <>
            <AnimatePresence>
                {/* 教程開著時不再顯示膠囊 —— 它已經被 openPonder 清掉了，這裡是第二道保險。
                    頁面級長按壓過懸停：Ctrl+G 講的是整頁，這時再標某個元件的名字是錯的。 */}
                {(isPageHolding || target) && !hasSession && (
                    <PonderHintCapsule
                        key={isPageHolding ? 'page' : target!.id}
                        label={isPageHolding ? t('ponder.hintCapsulePage') : t('ponder.title')}
                        targetName={namedTarget ? t(namedTarget.titleKey) : undefined}
                        placement={isPageHolding ? 'page' : 'cursor'}
                        theme={theme}
                        isDaylight={isDaylight}
                        wipeRef={wipeRef}
                        labelRef={labelRef}
                        holdLabelRef={holdLabelRef}
                        cellRef={cellRef}
                    />
                )}
            </AnimatePresence>

            <PonderNavigationPage theme={theme} isDaylight={isDaylight} />

            {/* 教程層自己帶進出場，AnimatePresence 負責在 session 清掉之後留住它把退場播完。 */}
            <AnimatePresence>
                {hasSession && (
                    <Suspense key="ponder-stage" fallback={null}>
                        <PonderStage theme={theme} isDaylight={isDaylight} />
                    </Suspense>
                )}
            </AnimatePresence>
        </>
    );
};

export default PonderHost;
