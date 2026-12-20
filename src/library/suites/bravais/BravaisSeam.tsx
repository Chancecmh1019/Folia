import React, { useCallback, useRef, type RefObject } from 'react';
import { motion, useTransform, type MotionStyle, type MotionValue } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import type { BravaisLayer } from './bravaisLayer';
import type { BravaisHomeShortcut } from './bravaisHomeModels';
import type { BravaisSeamLevel } from './bravaisSeamLevel';
import type { SeamAxis } from '../../../components/wall/seamPlan';
import type { BravaisSeamContentVariant } from './bravaisSeamTarget';
import type { BravaisPanelActions } from './BravaisListPanel';
import BravaisSeamContent from './BravaisSeamContent';
import { BravaisSeamNavigation } from './BravaisSeamCrumbs';
import type { LibraryNavigationContext } from '../../core/suite/suite.contract';

// src/library/suites/bravais/BravaisSeam.tsx
// 縫與它的邊緣標籤。縫的螢幕位置、寬度、內容透明度、標籤顯隱都由 stage 每幀直接寫（bravaisFrame），這裡只在
// 渲染的內容換了時渲染。內容層按「此刻渲染的這一套」的寬度排版、居中，被變窄的縫裁掉（翻轉不重排）；底部內邊距
// 綁在播放條安全區的 MotionValue 上。標籤：自動出屏收起時點它在當前視口裂開新縫，手動摺疊時點它恢復。
// 登入與切換確認不在縫裡：登入是共用的登入視窗（src/components/login），確認框是回退到的 grid account surface。
// fb4（縫內的過渡）：每一次整條翻走——轉出的半圈（降低動效時的淡出）裡舊內容一律 inert + aria-hidden，
// 讀屏與用例只看得到要換上的那一層。
// 當前頁過濾（設計稿 §7.6）：輸入位在縫的內容裡（BravaisSeamFilterField，隨內容翻牌），不再給命令面板的內聯框留錨點。
// 資訊條橫向（axis 'y'）：縫是一道橫條（data-bravais-seam-axis="y"，bravaisSeamRow.css），內容按「此刻渲染的這一套」的
// 高度排版、豎直居中，底部不留播放條安全區（橫條不貼底）；開口落定時橫條不裁內容（選單可以伸出橫條，renderFrame 寫
// data-bravais-seam-settled）。

type BravaisSeamProps = {
    seamRef: RefObject<HTMLDivElement | null>;
    /** 縫外面的軌道：縫的平移寫在它上面（useBravaisFrame）。 */
    trackRef: RefObject<HTMLDivElement | null>;
    contentRef: RefObject<HTMLDivElement | null>;
    tabRef: RefObject<HTMLButtonElement | null>;
    variant: BravaisSeamContentVariant;
    /** 這套內容開在哪個方向（摺疊時為 null，按豎的畫）。 */
    axis: SeamAxis | null;
    /** 正畫著的內容正要翻走（useBravaisSeam 的 leaving）。 */
    leaving: boolean;
    /** 此刻渲染的那一套內容的排版寬度（翻轉不重排；橫條是排版高度）。 */
    contentWidth: number;
    layer: BravaisLayer | null;
    /** 當前層（標籤上的標題跟著它，不等內容翻轉）。 */
    currentLayer: BravaisLayer | null;
    level: BravaisSeamLevel;
    /** 導航快照（B11：麵包屑的深度、來源與各層名字，經 context 交給縫裡的麵包屑）。 */
    navigation: LibraryNavigationContext;
    bottomPx: MotionValue<number>;
    setLevel: (level: BravaisSeamLevel) => void;
    /** 點邊緣標籤（鍵盤啟用時 event.detail 為 0）。 */
    onTab: (event: React.MouseEvent<HTMLButtonElement>) => void;
    /** B7：完整資訊條的「列表」與列表面板的動作。 */
    openList?: () => void;
    panel?: BravaisPanelActions;
    /** 首頁窄縫的直達入口（特殊集合）。 */
    openShortcut?: (shortcut: BravaisHomeShortcut) => void;
};

const BravaisSeam: React.FC<BravaisSeamProps> = ({
    seamRef,
    trackRef,
    contentRef,
    tabRef,
    variant,
    axis,
    leaving,
    contentWidth,
    layer,
    currentLayer,
    level,
    navigation,
    bottomPx,
    setLevel,
    onTab,
    openList,
    panel,
    openShortcut,
}) => {
    const { t } = useTranslation();
    const width = contentWidth;
    const row = axis === 'y';
    const tabLabel = currentLayer?.seam.title ?? '';
    const hideLeaving = leaving;
    // 渲染時就寫：縫裡的內容解除安裝（cleanup）時讀到的已經是這一輪的當前層。
    const currentLayerKeyRef = useRef<string | null>(null);
    currentLayerKeyRef.current = currentLayer?.key ?? null;
    const currentLayerKey = useCallback(() => currentLayerKeyRef.current, []);
    // 安全區同時寫成 CSS 變數，給只想借一部分安全區的排版用（首頁寬資訊條，bravaisHomeWide.css）。
    const bottomVar = useTransform(bottomPx, value => `${value}px`);
    return (
        <>
            {/* 軌道：縫的平移在它身上、它自己成合成層；傾斜落定後縫的旋轉畫進這一層，字不會被當成圖片轉糊（seamTransforms）。 */}
            <div ref={trackRef} className="bravais-seam-track">
                <div
                    ref={seamRef}
                    className="bravais-seam"
                    data-bravais-seam={variant}
                    data-bravais-seam-axis={row ? 'y' : 'x'}
                    data-bravais-seam-level={level}
                    aria-label={t('libraryBravais.seamLabel')}
                    role="region"
                >
                    <div ref={contentRef} className="bravais-seam-content" style={row ? { height: width, marginTop: -width / 2 } : { width, marginLeft: -width / 2 }}>
                        <motion.div
                            className="bravais-seam-body"
                            style={{ paddingBottom: bottomPx, '--bravais-seam-bottom': bottomVar } as unknown as MotionStyle}
                            inert={hideLeaving}
                            aria-hidden={hideLeaving || undefined}
                            data-bravais-seam-leaving={hideLeaving || undefined}
                        >
                            <BravaisSeamNavigation.Provider value={navigation}>
                                <BravaisSeamContent variant={variant} row={row} layer={layer} depth={navigation.depth} actions={{ setLevel, openList, panel, openShortcut, currentLayerKey }} />
                            </BravaisSeamNavigation.Provider>
                        </motion.div>
                    </div>
                </div>
            </div>
            <button
                ref={tabRef}
                type="button"
                className="bravais-seam-tab"
                data-bravais-seam-tab={level === 'hidden' ? 'hidden' : 'collapsed'}
                style={{ display: 'none' }}
                onClick={onTab}
                title={level === 'hidden' ? t('libraryBravais.seamRestore') : t('libraryBravais.seamReopenHere')}
            >
                {tabLabel}
            </button>
        </>
    );
};

export default BravaisSeam;
