import { useLayoutEffect, useState, type RefObject } from 'react';

// src/library/suites/bravais/useBravaisSeamTabsFit.ts
// 首頁窄縫的頁籤放不放得下全名（fb2）：按測量決定，不按固定斷點。
// 窄縫裡「導航區」是唯一可伸縮的一段（工具格、展開按鈕是自然高度）；導航區的 clientHeight 就是頁頭與中段此刻能用的
// 縱向空間（與頁籤是全名還是短形無關）。全名要多高，量的是看不見的測量副本（絕對定位、不佔位、不進無障礙樹）。
// ResizeObserver 只在結果變了時 setState（視窗高度、播放條安全區、賬戶列表開合、字型載入都會觸發重量）。
// 另給出「縮成一個字也放不下、導航區在裡面滾」（overflowing）：導航區底邊淡出提示下面還有。
// fb2 第二輪：擴成兩級。先看「帶標題的全名頁頭」放不放得下（titled）；不行再看「不帶標題的全名頁頭」（untitled，
// 標題視覺隱藏）；都不行才縮成一個字（short）。
// fb3：導航區分成上下兩段——頁頭（標題、摺疊、頁籤）貼頂，中段（掃描進度、二級切換、管理隱藏、狀態、賬戶入口）在
// 頁頭與工具格之間的剩餘空間裡豎直居中。中段被撐到剩餘高度，所以不能拿它的盒子高當內容高：量的是中段裡自然高度的
// 內層（bodyRef）。二級切換也是豎排的：只有啟用項顯示文字，它與頁籤同級退讓（short 時也縮成一個字），所以另有一份
// 「全名二級切換」的測量副本（fullSectionsRef；沒有二級切換時是空的）。
// 放得下 = 頁頭副本高 + 中段內邊距 + （中段內層高 − 此刻二級切換高 + 全名二級切換高）≤ 導航區高——與此刻是哪一級
// 無關，所以不會來回跳。
// fb4：賬戶入口挪出中段、貼在工具格上方（導航區之外的自然高度一段），平臺列表往上彈出、絕對定位蓋在導航區上，
// 所以列表開合不再改變任何被量的東西——頁籤的級別與它無關。
// 直達入口（特殊集合，二級切換下面隔一道分隔線的一列圖示）：與二級切換同在中段的「切換位」（slotRef）裡。退讓時入口
// 先於二級切換讓位：帶標題 + 入口 → 不帶標題 + 入口 → 不帶標題、入口挪進「⋯」選單 → 縮成一個字（入口仍在選單裡）→ 在裡面滾。
// 理由：入口是捷徑（集合本身在牆上、在別的 section 裡都找得到），頁籤與二級切換是首頁唯一的導航，先保住它們的全名。
// 量的是切換位的兩份測量副本（全名二級切換 + 入口、全名二級切換不帶入口），所需高度 = 頁頭副本 + 中段內邊距 +
// （中段內層高 − 此刻切換位高 + 副本高）。切換位只要有二級切換或入口就一直渲染（入口挪走後可能是空的），所以中段內層的
// 段間距在各級之間不變，算出來的級別與此刻是哪一級無關，不會來回跳。
// fb11：入口改成並排的豎排文字（比圖示高），並挪到中段底部單獨一塊（jumpsRef，貼著賬戶入口 / 工具格；二級切換仍在
// 中段內層里居中）。切換位只剩二級切換，測量改為：中段內層（二級切換換成全名副本）+ 入口一塊的測量副本（jumpsMeasureRef，
// 含分隔線與它上面的留白；入口挪進選單時此刻那一塊是空的、高 0）。各級所需高度仍只看副本。
// 方案 C（2026-11-13）：工具格上面多了「本頁」一組（目錄、匯入資料夾、重新整理……，BravaisSeamHomeTools），它在導航區之外、
// 佔掉導航區的高，所以也進這條退讓的階梯，一行一行地讓：帶標題 + 入口 + 本頁全部 → 不帶標題 + 入口 + 本頁全部 →
// 不帶標題 + 入口 + 本頁少一行（……到一行）→ 不帶標題、入口進「⋯」+ 本頁全部 →（本頁一行行進「⋯」）→ 縮成一個字、本頁
// 全進「⋯」。本頁 r 行佔的高由工具格的格高、行距與本頁一組下面的間距算（pageHeights），導航區可用的高按「本頁一組不畫」
// 折算（此刻的導航區高 + 此刻本頁一組佔的高），所以結果仍與此刻是哪一級無關。

/** 頁頭的縮減級別：帶標題 + 全名 → 不帶標題 + 全名 → 不帶標題 + 一個字（頁籤與啟用的二級切換一起縮）。 */
export type BravaisSeamHeadLevel = 'titled' | 'untitled' | 'short';

export type BravaisSeamTabsFit = {
    level: BravaisSeamHeadLevel;
    /** 工具格上面本頁一組畫幾行（其餘進「⋯」）。 */
    pageRows: number;
    /** 直達入口留在中段（否則挪進「⋯」選單）。沒有入口時無意義。 */
    shortcuts: boolean;
    /** 此刻的內容也放不下：導航區在裡面滾。 */
    overflowing: boolean;
};

const FITS: BravaisSeamTabsFit = { level: 'titled', pageRows: Number.POSITIVE_INFINITY, shortcuts: true, overflowing: false };

/** 本頁一組與下面工具格之間的間距（含分隔線），BravaisSeamHomeTools 內聯在本頁一組上。 */
export const BRAVAIS_PAGE_TOOLS_GAP = 15;

/**
 * 由測量值定級（純函式）：各級所需高度只看副本，與此刻是哪一級無關。入口先於頁籤 / 二級切換的縮寫讓位（見檔案頭）。
 * `withShortcuts` / `withoutShortcuts` 是中段內層換成對應切換位副本後的高。
 */
export const resolveSeamTabsFit = ({
    available,
    pad,
    titledHead,
    bareHead,
    withShortcuts,
    withoutShortcuts,
    pageHeights = [0],
}: {
    /** 導航區可用的高（按本頁一組不畫折算）。 */
    available: number;
    pad: number;
    titledHead: number;
    bareHead: number;
    withShortcuts: number;
    withoutShortcuts: number;
    /** 本頁一組畫 r 行時佔的高（下標是行數，[0] 是 0）；沒有本頁一組時只有 [0]。 */
    pageHeights?: readonly number[];
}): Pick<BravaisSeamTabsFit, 'level' | 'shortcuts' | 'pageRows'> => {
    const max = pageHeights.length - 1;
    const fits = (head: number, middle: number, rows: number) => head + pad + middle + (pageHeights[rows] ?? 0) <= available;
    if (fits(titledHead, withShortcuts, max)) return { level: 'titled', shortcuts: true, pageRows: max };
    // 入口還在時本頁至少留一行（沒有本頁一組時就是 0 行）。
    for (let rows = max; rows >= Math.min(1, max); rows -= 1) {
        if (fits(bareHead, withShortcuts, rows)) return { level: 'untitled', shortcuts: true, pageRows: rows };
    }
    for (let rows = max; rows >= 0; rows -= 1) {
        if (fits(bareHead, withoutShortcuts, rows)) return { level: 'untitled', shortcuts: false, pageRows: rows };
    }
    return { level: 'short', shortcuts: false, pageRows: 0 };
};

/** 元素的上下內邊距之和。 */
const paddingBlock = (element: HTMLElement) => {
    const style = getComputedStyle(element);
    return (parseFloat(style.paddingTop) || 0) + (parseFloat(style.paddingBottom) || 0);
};

export const useBravaisSeamTabsFit = ({
    navRef,
    headRef,
    middleRef,
    bodyRef,
    slotRef,
    titledHeadRef,
    bareHeadRef,
    fullSlotRef,
    jumpsRef,
    jumpsMeasureRef,
    pageCells = 0,
    pageColumns = 2,
}: {
    /** 可伸縮的導航區（flex 剩餘空間，溢位時可滾）。 */
    navRef: RefObject<HTMLElement | null>;
    /** 此刻渲染的頁頭（標題 + 摺疊 + 頁籤）。 */
    headRef: RefObject<HTMLElement | null>;
    /** 中段（撐滿頁頭下面的剩餘空間，內容豎直居中；上下內邊距是它與頁頭、工具格的間距）。 */
    middleRef: RefObject<HTMLElement | null>;
    /** 中段裡自然高度的內層。 */
    bodyRef: RefObject<HTMLElement | null>;
    /** 此刻渲染的切換位：二級切換（沒有時為 null）。 */
    slotRef: RefObject<HTMLElement | null>;
    /** 帶標題的全名頁頭的測量副本。 */
    titledHeadRef: RefObject<HTMLElement | null>;
    /** 不帶標題的全名頁頭的測量副本。 */
    bareHeadRef: RefObject<HTMLElement | null>;
    /** 切換位的測量副本：全名二級切換（容器常在，沒有時是空的）。 */
    fullSlotRef: RefObject<HTMLElement | null>;
    /** 此刻中段底部的直達入口一塊（入口挪進選單或沒有入口時是空的）。 */
    jumpsRef: RefObject<HTMLElement | null>;
    /** 直達入口一塊的測量副本（容器常在，沒有入口時是空的）。 */
    jumpsMeasureRef: RefObject<HTMLElement | null>;
    /** 本頁一組最多幾格（候選數與上限取小）、幾列。 */
    pageCells?: number;
    pageColumns?: number;
}): BravaisSeamTabsFit => {
    const [fit, setFit] = useState<BravaisSeamTabsFit>(FITS);

    useLayoutEffect(() => {
        const nav = navRef.current;
        const head = headRef.current;
        const middle = middleRef.current;
        const body = bodyRef.current;
        const titledHead = titledHeadRef.current;
        const bareHead = bareHeadRef.current;
        const fullSlot = fullSlotRef.current;
        const jumps = jumpsRef.current;
        const jumpsMeasure = jumpsMeasureRef.current;
        if (!nav || !head || !middle || !body || !titledHead || !bareHead || !fullSlot || !jumps || !jumpsMeasure || typeof ResizeObserver === 'undefined') return undefined;
        const root = nav.parentElement;
        const measure = () => {
            // 本頁一組：格高與行距取工具格（app 級那一格常在），此刻畫著的本頁一組的高折回可用高裡。
            const tools = root?.querySelector<HTMLElement>('.bravais-seam-tools:not(.is-page)');
            const page = root?.querySelector<HTMLElement>('.bravais-seam-tools.is-page');
            const cell = (tools?.firstElementChild as HTMLElement | null)?.offsetHeight ?? 0;
            const rowGap = tools ? parseFloat(getComputedStyle(tools).rowGap) || 0 : 0;
            const maxRows = cell > 0 ? Math.ceil(pageCells / Math.max(1, pageColumns)) : 0;
            const pageHeights = Array.from({ length: maxRows + 1 }, (_, rows) => (rows === 0 ? 0 : rows * cell + (rows - 1) * rowGap + BRAVAIS_PAGE_TOOLS_GAP));
            const available = nav.clientHeight + (page ? page.offsetHeight + BRAVAIS_PAGE_TOOLS_GAP : 0) + 0.5;
            const pad = paddingBlock(middle);
            // 中段內層的二級切換換成全名副本；入口一塊按副本加或不加。
            const rest = body.offsetHeight - (slotRef.current?.offsetHeight ?? 0) + fullSlot.offsetHeight;
            const { level, shortcuts, pageRows } = resolveSeamTabsFit({
                available,
                pad,
                titledHead: titledHead.offsetHeight,
                bareHead: bareHead.offsetHeight,
                withShortcuts: rest + jumpsMeasure.offsetHeight,
                withoutShortcuts: rest,
                pageHeights,
            });
            const overflowing = head.offsetHeight + pad + body.offsetHeight + jumps.offsetHeight > nav.clientHeight + 0.5;
            setFit(current => (
                current.level === level && current.shortcuts === shortcuts && current.pageRows === pageRows && current.overflowing === overflowing
                    ? current
                    : { level, shortcuts, pageRows, overflowing }
            ));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(nav);
        observer.observe(head);
        observer.observe(body);
        observer.observe(titledHead);
        observer.observe(bareHead);
        observer.observe(fullSlot);
        observer.observe(jumps);
        observer.observe(jumpsMeasure);
        return () => observer.disconnect();
    }, [bareHeadRef, bodyRef, fullSlotRef, headRef, jumpsMeasureRef, jumpsRef, middleRef, navRef, pageCells, pageColumns, slotRef, titledHeadRef]);

    return fit;
};
