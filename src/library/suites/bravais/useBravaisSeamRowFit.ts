import { useLayoutEffect, useState, type RefObject } from 'react';
import type { BravaisSeamTabsFit } from './useBravaisSeamTabsFit';

// src/library/suites/bravais/useBravaisSeamRowFit.ts
// 資訊條橫向時首頁橫條（BravaisSeamHomeRow）放不放得下：與豎的窄縫（useBravaisSeamTabsFit）同一套退讓順序，量的是寬度。
// 橫條裡只有「導航段」（「書庫」、頁籤、掃描進度、二級切換、直達入口、管理隱藏、狀態）與賬戶入口會隨級別變寬變窄；
// 摺疊、過濾位、工具格、展開按鈕是自然寬度。退讓：帶「書庫」→ 不帶 → 直達入口挪進「⋯」→ 賬戶入口只留頭像 → 頁籤與
// 啟用的二級切換縮成一個字 → 還放不下，導航段在裡面橫向滾（overflowing）。賬戶名先於頁籤讓位：頁籤是首頁的導航，名字在
// 頭像的 title / aria-label 裡仍在。
// 各級要多寬量的是看不見的測量副本（與導航段同一身樣式，width: max-content）；掃描進度、管理隱藏、狀態不隨級別變，量
// 此刻的（data-bravais-row-extra）。可用寬度 = 橫條內容寬 − 其餘各段 − 段間距，與此刻是哪一級無關，所以不會來回跳。
// 方案 C（2026-11-13）：工具格前面多了「本頁」一組（目錄、匯入資料夾、重新整理……），它也佔橫條的寬。賬戶入口只留頭像之後、
// 頁籤縮成一個字之前，本頁一格一格地讓進「⋯」（pageRows 在橫條裡就是格數，一行一格）；可用寬度按本頁一組不畫折算。

/** 橫條的退讓結果：豎的窄縫那幾項，加上賬戶入口是否只留頭像（pageRows 在橫條裡是本頁畫幾格）。 */
export type BravaisSeamRowFit = BravaisSeamTabsFit & { accountCompact: boolean };

/** 各級導航段測量副本的寬度（不含掃描進度、管理隱藏、狀態）。 */
export type BravaisSeamRowWidths = {
    titled: number;
    untitled: number;
    noShortcuts: number;
    short: number;
};

/** 由測量值定級（純函式）：第一個放得下的級別；都放不下時取最窄的一級並在導航段裡滾。 */
export const resolveSeamRowFit = ({
    available,
    extras,
    nav,
    account,
    pageWidths = [0],
}: {
    /** 導航段與賬戶入口一共能用的寬度。 */
    available: number;
    /** 掃描進度、管理隱藏、狀態（含它們前面的段間距）。 */
    extras: number;
    nav: BravaisSeamRowWidths;
    /** 賬戶入口帶名字 / 只留頭像的寬度（沒有賬戶入口時都是 0）。 */
    account: { full: number; compact: number };
    /** 本頁一組畫 n 格時佔的寬（下標是格數，[0] 是 0；含它與工具格之間的間距）。available 按本頁一組不畫算。 */
    pageWidths?: readonly number[];
}): BravaisSeamRowFit => {
    const max = pageWidths.length - 1;
    const fits = (width: number, accountWidth: number, cells: number) => width + extras + accountWidth + (pageWidths[cells] ?? 0) <= available + 0.5;
    if (fits(nav.titled, account.full, max)) return { level: 'titled', shortcuts: true, accountCompact: false, pageRows: max, overflowing: false };
    if (fits(nav.untitled, account.full, max)) return { level: 'untitled', shortcuts: true, accountCompact: false, pageRows: max, overflowing: false };
    if (fits(nav.noShortcuts, account.full, max)) return { level: 'untitled', shortcuts: false, accountCompact: false, pageRows: max, overflowing: false };
    for (let cells = max; cells >= 0; cells -= 1) {
        if (fits(nav.noShortcuts, account.compact, cells)) return { level: 'untitled', shortcuts: false, accountCompact: true, pageRows: cells, overflowing: false };
    }
    return { level: 'short', shortcuts: false, accountCompact: true, pageRows: 0, overflowing: !fits(nav.short, account.compact, 0) };
};

const FITS: BravaisSeamRowFit = { level: 'titled', shortcuts: true, accountCompact: false, pageRows: Number.POSITIVE_INFINITY, overflowing: false };

/** 本頁一組與後面工具格之間的間距：本頁一組的右外邊距 + 工具格那一段的列間距（bravaisSeamRow.css）。 */
const PAGE_ROW_GAP = 19;

const widthOf = (element: Element | null) => (element ? element.getBoundingClientRect().width : 0);

export const useBravaisSeamRowFit = ({
    rowRef,
    navRef,
    accountRef,
    measureRef,
    pageCells = 0,
}: {
    /** 整條橫條（flex 一行）。 */
    rowRef: RefObject<HTMLElement | null>;
    /** 導航段（唯一可伸縮、放不下時在裡面滾的一段）。 */
    navRef: RefObject<HTMLElement | null>;
    /** 此刻的賬戶入口（沒有時為 null）。 */
    accountRef: RefObject<HTMLElement | null>;
    /** 測量副本的容器：裡面是 data-bravais-row-measure="titled|untitled|no-shortcuts|short|account-full|account-compact"。 */
    measureRef: RefObject<HTMLElement | null>;
    /** 本頁一組最多幾格。 */
    pageCells?: number;
}): BravaisSeamRowFit => {
    const [fit, setFit] = useState<BravaisSeamRowFit>(FITS);

    useLayoutEffect(() => {
        const row = rowRef.current;
        const nav = navRef.current;
        const measureBox = measureRef.current;
        if (!row || !nav || !measureBox || typeof ResizeObserver === 'undefined') return undefined;
        const copy = (name: string) => widthOf(measureBox.querySelector(`[data-bravais-row-measure="${name}"]`));
        const measure = () => {
            const rowStyle = getComputedStyle(row);
            const content = row.clientWidth - (parseFloat(rowStyle.paddingLeft) || 0) - (parseFloat(rowStyle.paddingRight) || 0);
            const gap = parseFloat(rowStyle.columnGap) || 0;
            let others = 0;
            let count = 0;
            for (const child of Array.from(row.children)) {
                if (child === measureBox || getComputedStyle(child).position === 'absolute') continue;
                count += 1;
                if (child !== nav && child !== accountRef.current) others += widthOf(child);
            }
            // 沒有賬戶入口時副本也是空的（寬 0），段間距少算一個。
            const hasAccount = Boolean(accountRef.current);
            // 本頁一組（在工具格那一段裡）：格寬與格距取工具格，此刻畫著的寬折回可用寬裡。
            const tools = row.querySelector<HTMLElement>('.bravais-seam-tools:not(.is-page)');
            const page = row.querySelector<HTMLElement>('.bravais-seam-tools.is-page');
            const cell = widthOf(tools?.querySelector('.bravais-seam-icon:not(.is-wide)') ?? null);
            const cellGap = tools ? parseFloat(getComputedStyle(tools).columnGap) || 0 : 0;
            const pageWidths = Array.from({ length: (cell > 0 ? pageCells : 0) + 1 }, (_, cells) => (cells === 0 ? 0 : cells * cell + (cells - 1) * cellGap + PAGE_ROW_GAP));
            const available = content - others - gap * Math.max(0, count - 1) + (page ? widthOf(page) + PAGE_ROW_GAP : 0);
            const navGap = parseFloat(getComputedStyle(nav).columnGap) || 0;
            const extras = Array.from(nav.querySelectorAll('[data-bravais-row-extra]'))
                .reduce((sum, element) => sum + widthOf(element) + navGap, 0);
            const next = resolveSeamRowFit({
                available,
                extras,
                nav: { titled: copy('titled'), untitled: copy('untitled'), noShortcuts: copy('no-shortcuts'), short: copy('short') },
                account: hasAccount ? { full: copy('account-full'), compact: copy('account-compact') } : { full: 0, compact: 0 },
                pageWidths,
            });
            setFit(current => (
                current.level === next.level && current.shortcuts === next.shortcuts && current.accountCompact === next.accountCompact
                    && current.pageRows === next.pageRows && current.overflowing === next.overflowing ? current : next
            ));
        };
        measure();
        const observer = new ResizeObserver(measure);
        observer.observe(row);
        for (const child of Array.from(row.children)) if (child !== nav) observer.observe(child);
        for (const child of Array.from(measureBox.children)) observer.observe(child);
        for (const extra of Array.from(nav.querySelectorAll('[data-bravais-row-extra]'))) observer.observe(extra);
        // 掃描進度、管理隱藏、狀態、過濾位會出現 / 消失：子節點變了重新掛觀察。
        const mutations = new MutationObserver(() => {
            observer.disconnect();
            observer.observe(row);
            for (const child of Array.from(row.children)) if (child !== nav) observer.observe(child);
            for (const child of Array.from(measureBox.children)) observer.observe(child);
            for (const extra of Array.from(nav.querySelectorAll('[data-bravais-row-extra]'))) observer.observe(extra);
            measure();
        });
        mutations.observe(row, { childList: true });
        mutations.observe(nav, { childList: true, subtree: true });
        return () => {
            observer.disconnect();
            mutations.disconnect();
        };
    }, [accountRef, measureRef, navRef, pageCells, rowRef]);

    return fit;
};
