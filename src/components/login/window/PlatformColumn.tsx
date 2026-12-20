import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PackagePlus, Search } from 'lucide-react';
import type { OnlineProviderId, ProviderAccountSummary } from '../../../types/onlineMusic';
import { providerDisplayName } from '../../../i18n/providerName';
import { Tooltip } from '../../modal/settings/kit';
import { AccountPicture, PlatformMark, platformMarkOf } from '../PlatformMark';
import { rowStatus, type RowStatus } from '../platformRows';
import { filterRows } from './loginView';

// src/components/login/window/PlatformColumn.tsx
// 登入窗口裡平臺的那一列：每個平臺一行（記號、名字和它下面的登入狀態、已登入的頭像），各行平分列的高，
// 選中的行左邊有一道平臺的顏色。一塊高亮跟著指標和方向鍵在行
// 之間滑。點一行或者在高亮的行上按回車才是選中；方向鍵只移動高亮，不開始登入。夠不著的平臺是灰的，
// 不能選，懸停時說原因。從 12 個平臺起上面有搜尋框。視窗窄的時候它橫在視窗上面，成一排。
// 桌面版在列的最下面有「安裝音源模組」（Folium 2.0 方案 §5.1），一個音源都沒有時空狀態也指向它。

/** 從這麼多個平臺起有搜尋框。 */
const SEARCH_FROM = 12;

/**
 * 豎著的那一列裡一行的高：平臺們平分列的高，每行在 46 到 68 之間。平臺少時行到 68 就不再長，下面留空；
 * 多到擠不下 46 就滾。
 */
const ROW_SIZE = 'min-h-[46px] max-h-[68px] flex-[1_1_0]';

type Box = { x: number; y: number; w: number; h: number };

/**
 * 一行在列表內容裡的位置和大小，帶小數。不用 offset*：它們取整，各行平分列高時最後一行取整後的底邊
 * 可能比列表多 1px，高亮塊就把列表撐出捲軸；捲軸讓行變窄、溢位消失，再量又變回去，
 * 來回不停到 React 報更新層數超限（#913）。getBoundingClientRect 帶著祖先的縮放（視窗開啟時的動畫），
 * 所以用行的佈局高度把縮放除掉。行沒排版（display: none、jsdom）時佈局高度是 auto，就不除。
 */
const measureRow = (list: HTMLElement, row: HTMLElement): Box => {
    const listRect = list.getBoundingClientRect();
    const rowRect = row.getBoundingClientRect();
    const height = parseFloat(getComputedStyle(row).height);
    const scale = height > 0 && rowRect.height > 0 ? rowRect.height / height : 1;
    return {
        x: (rowRect.left - listRect.left) / scale - list.clientLeft + list.scrollLeft,
        y: (rowRect.top - listRect.top) / scale - list.clientTop + list.scrollTop,
        w: rowRect.width / scale,
        h: rowRect.height / scale,
    };
};

/** 量出來的數差不到 0.01px 算沒變：除掉縮放的那一下有浮點誤差。 */
const sameBox = (a: Box | null, b: Box | null): boolean => (
    a === b || (a !== null && b !== null && [a.x - b.x, a.y - b.y, a.w - b.w, a.h - b.h].every(d => Math.abs(d) < 0.01))
);

/** 豎著的一行名字下面那一句：登入著的是誰，或者這個平臺此刻的狀態。 */
const RowNote: React.FC<{ row: ProviderAccountSummary; status: RowStatus }> = ({ row, status }) => {
    const { t } = useTranslation();
    if (status === 'signed-in') {
        return (
            <span className="flex min-w-0 items-center gap-1.5 text-[11.5px] leading-4 text-[color:var(--st-t3)]">
                <i aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--st-ok)]" />
                <span className="truncate">{row.user?.nickname || t('login.rowSignedIn')}</span>
            </span>
        );
    }
    const text = status === 'checking' ? t('login.rowChecking') : status === 'ran-out' ? t('login.rowRanOut')
        : status === 'accountless' ? t('home.providerNoAccount')
            : status === 'off' ? t(row.availability.messageKey ?? 'home.providerNotConfigured') : t('login.rowSignedOut');
    return (
        <span className={`truncate text-[11.5px] leading-4 ${status === 'ran-out' ? 'text-[color:var(--st-warn)]' : 'text-[color:var(--st-t3)]'}`}>{text}</span>
    );
};

type PlatformColumnProps = {
    /** 排好順序的平臺。 */
    rows: ProviderAccountSummary[];
    chosenId: OnlineProviderId | null;
    onChoose: (provider: ProviderAccountSummary) => void;
    /** 'row'：橫著一排，左右滾。 */
    lie: 'column' | 'row';
    /** 「安裝音源模組」；沒有（網頁版）就不畫。 */
    onInstallSourceMod?: () => void;
};

export const PlatformColumn: React.FC<PlatformColumnProps> = ({ rows, chosenId, onChoose, lie, onInstallSourceMod }) => {
    const { t } = useTranslation();
    const [query, setQuery] = useState('');
    const shown = rows.length >= SEARCH_FROM ? filterRows(rows, query, row => providerDisplayName(t, row)) : rows;
    // 高亮在哪一行：指標或方向鍵指著的；都沒有指著就是選中的那一行。
    const [pointed, setPointed] = useState<OnlineProviderId | null>(null);
    const lit = shown.find(row => row.providerId === pointed) ?? shown.find(row => row.providerId === chosenId) ?? null;
    const listRef = useRef<HTMLDivElement>(null);
    const [box, setBox] = useState<Box | null>(null);
    // 列表的哪一頭後面還有行：那一頭淡出。
    const [more, setMore] = useState({ before: false, after: false });
    const rowOf = (providerId: OnlineProviderId | null | undefined) => (
        providerId ? listRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(providerId)}"]`) ?? null : null
    );

    // 高亮那一塊的位置和大小，每次畫完從它所在的行量一遍（行的寬度跟著名字、頭像和語言變）；數沒變就不動。
    useLayoutEffect(() => {
        const list = listRef.current;
        const row = rowOf(lit?.providerId);
        const next = list && row ? measureRow(list, row) : null;
        setBox(current => (sameBox(current, next) ? current : next));
    });

    // 選中的行換了，把它滾進來。指標指著的行不滾：列表不在指標底下自己動，指標移開也不跳回去。
    useLayoutEffect(() => {
        rowOf(chosenId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }, [chosenId, lie]);

    const readMore = () => {
        const list = listRef.current;
        if (!list) return;
        const [at, room, all] = lie === 'column' ? [list.scrollTop, list.clientHeight, list.scrollHeight] : [list.scrollLeft, list.clientWidth, list.scrollWidth];
        const next = { before: at > 1, after: at + room < all - 1 };
        setMore(current => (current.before === next.before && current.after === next.after ? current : next));
    };
    // 行數變了、橫豎換了，和列表自己的大小變了（視窗變寬變窄）的時候都重看一遍。
    useEffect(() => {
        readMore();
        const list = listRef.current;
        if (!list || typeof ResizeObserver === 'undefined') return undefined;
        const observer = new ResizeObserver(readMore);
        observer.observe(list);
        return () => observer.disconnect();
    }, [shown.length, lie]);

    // 橫著的那一排：豎著滾的滾輪也讓它左右走（它沒有捲軸）。已經到了那一頭就不攔：滾輪照常去滾窗口裡的內容。
    useEffect(() => {
        const list = listRef.current;
        if (!list || lie !== 'row') return undefined;
        const onWheel = (event: WheelEvent) => {
            const room = list.scrollWidth - list.clientWidth;
            if (event.deltaX !== 0 || event.deltaY === 0 || room <= 0) return;
            if (event.deltaY < 0 ? list.scrollLeft <= 0 : list.scrollLeft >= room - 1) return;
            list.scrollLeft += event.deltaY;
            event.preventDefault();
        };
        list.addEventListener('wheel', onWheel, { passive: false });
        return () => list.removeEventListener('wheel', onWheel);
    }, [lie]);

    const canChoose = (row: ProviderAccountSummary) => rowStatus(row) !== 'off';
    const handleKeyDown = (event: React.KeyboardEvent) => {
        // 搜尋框裡左右鍵、Home、End 和空格是打字用的，不是移動高亮。
        const inField = event.target instanceof HTMLInputElement;
        const choosable = shown.filter(canChoose);
        const at = lit ? choosable.findIndex(row => row.providerId === lit.providerId) : -1;
        const to = event.key === 'ArrowDown' || (!inField && event.key === 'ArrowRight') ? at + 1
            : event.key === 'ArrowUp' || (!inField && event.key === 'ArrowLeft') ? at - 1
                : inField ? null : event.key === 'Home' ? 0 : event.key === 'End' ? choosable.length - 1 : null;
        if (to !== null) {
            const next = choosable[Math.max(0, Math.min(choosable.length - 1, to))];
            if (next) {
                setPointed(next.providerId);
                // 鍵盤移過去的行要看得見。
                rowOf(next.providerId)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            }
            event.preventDefault();
        } else if (event.key === 'Enter' || (!inField && event.key === ' ')) {
            const target = lit ?? shown.find(canChoose);
            if (target && canChoose(target)) onChoose(target);
            event.preventDefault();
        }
    };

    const fade = (more.before || more.after) ? `linear-gradient(${lie === 'column' ? 'to bottom' : 'to right'}, ${more.before ? 'transparent, #000 30px' : '#000'}, ${more.after ? '#000 calc(100% - 30px), transparent' : '#000'})` : undefined;
    const stateText = (status: ReturnType<typeof rowStatus>, messageKey?: string): string | null => (
        status === 'checking' ? t('login.rowChecking') : status === 'signed-in' ? t('login.rowSignedIn') : status === 'ran-out' ? t('login.rowRanOut') : status === 'off' ? t(messageKey ?? 'home.providerNotConfigured') : null
    );

    return (
        <div className={`flex min-h-0 min-w-0 ${lie === 'column' ? 'h-full w-full flex-col' : 'flex-col'}`}>
            {rows.length >= SEARCH_FROM && (
                <label className="st-t-fast mb-1.5 flex h-8 shrink-0 items-center gap-2 rounded-lg bg-[var(--st-fill)] px-2.5 text-[color:var(--st-t3)] transition-shadow focus-within:shadow-[inset_0_0_0_1.5px_var(--st-line2)]">
                    <Search size={14} className="shrink-0" />
                    <input
                        value={query}
                        onChange={event => { setQuery(event.target.value); setPointed(null); }}
                        onKeyDown={handleKeyDown}
                        placeholder={t('login.searchPlatforms')}
                        aria-label={t('login.searchPlatforms')}
                        className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-[13px] text-[color:var(--st-t1)] outline-none placeholder:text-[color:var(--st-t3)]"
                    />
                </label>
            )}
            <div
                ref={listRef}
                role="listbox"
                tabIndex={0}
                aria-label={t('home.onlineProvider')}
                aria-activedescendant={lit ? `login-row-${lit.providerId}` : undefined}
                onKeyDown={handleKeyDown}
                onScroll={readMore}
                onMouseLeave={() => setPointed(null)}
                className={`relative min-h-0 rounded-lg outline-none ${lie === 'column' ? 'st-scroll flex flex-1 flex-col overflow-y-auto overscroll-contain' : 'login-row-scroll flex gap-1 overflow-x-auto overscroll-x-contain'}`}
                style={fade ? { WebkitMaskImage: fade, maskImage: fade } : undefined}
            >
                <div
                    aria-hidden
                    className="st-t-move pointer-events-none absolute left-0 top-0 rounded-lg bg-[var(--st-fill2)] transition-[transform,width,opacity]"
                    style={box ? { width: box.w, height: box.h, transform: `translate(${box.x}px, ${box.y}px)`, opacity: 1 } : { opacity: 0 }}
                />
                {shown.map(row => {
                    const status = rowStatus(row);
                    const state = stateText(status, row.availability.messageKey);
                    const name = providerDisplayName(t, row);
                    const chosen = row.providerId === chosenId;
                    const bright = chosen || row.providerId === lit?.providerId;
                    const tall = lie === 'column';
                    const item = (
                        <div
                            id={`login-row-${row.providerId}`}
                            data-row={row.providerId}
                            role="option"
                            // 黃點和頭像是畫出來的：讀屏的人從這一句知道這一行是已登入、登入失效還是不能選。
                            aria-label={state ? `${name} · ${state}` : undefined}
                            aria-selected={chosen}
                            aria-disabled={status === 'off' || undefined}
                            aria-busy={status === 'checking' || undefined}
                            onMouseEnter={() => { if (status !== 'off') setPointed(row.providerId); }}
                            onClick={() => { if (canChoose(row)) onChoose(row); }}
                            className={`st-t-fast relative flex items-center rounded-lg transition-colors ${tall ? `${ROW_SIZE} w-full gap-3 px-2.5` : 'h-9 max-w-[168px] shrink-0 gap-2.5 px-2'} ${status === 'off' ? 'cursor-default opacity-[0.42]' : 'cursor-pointer'} ${bright ? 'text-[color:var(--st-t1)]' : 'text-[color:var(--st-t2)]'}`}
                        >
                            {/* 選中的那一行左邊一道平臺的顏色：高亮跟著指標走，這一道留在選中的行上。 */}
                            {tall && (
                                <i
                                    aria-hidden
                                    className={`st-t-fast absolute left-0 top-1/2 h-[38%] w-[3px] -translate-y-1/2 rounded-full transition-opacity ${chosen ? 'opacity-100' : 'opacity-0'}`}
                                    style={{ background: platformMarkOf(row.providerId, name).color }}
                                />
                            )}
                            <PlatformMark providerId={row.providerId} label={name} size={tall ? 30 : 22} ranOut={status === 'ran-out'} />
                            {tall ? (
                                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                                    <span className="truncate text-[13px] font-medium leading-[18px]">{name}</span>
                                    <RowNote row={row} status={status} />
                                </span>
                            ) : (
                                <span className="min-w-0 flex-1 truncate text-[13px]">{name}</span>
                            )}
                            {status === 'signed-in' && row.user && <AccountPicture user={row.user} size={tall ? 24 : 18} />}
                        </div>
                    );
                    return status === 'off'
                        ? <Tooltip key={row.providerId} text={t('home.providerNotConfigured')} className={tall ? `flex ${ROW_SIZE}` : 'shrink-0'}>{item}</Tooltip>
                        : <React.Fragment key={row.providerId}>{item}</React.Fragment>;
                })}
                {shown.length === 0 && (
                    // 一個平臺都沒有（沒帶音源、全停用了）時說裝一個或者去哪兒啟用；有平臺只是搜不到時說沒有匹配的。
                    <p className="px-3 py-6 text-center text-[13px] text-[color:var(--st-t3)]">
                        {t(rows.length > 0 ? 'login.noPlatformMatch' : onInstallSourceMod ? 'login.noSourceInstall' : 'login.noSourceEnabled')}
                    </p>
                )}
            </div>
            {onInstallSourceMod && (
                <button
                    type="button"
                    data-login-install-source=""
                    onClick={onInstallSourceMod}
                    className={`st-t-fast flex shrink-0 items-center gap-2 rounded-lg text-[12.5px] transition-colors hover:bg-[var(--st-fill)] hover:text-[color:var(--st-t1)] ${rows.length === 0 ? 'text-[color:var(--st-t1)]' : 'text-[color:var(--st-t2)]'} ${lie === 'column' ? 'mt-1.5 h-9 w-full px-2.5' : 'mt-1 h-8 self-start px-2'}`}
                >
                    <PackagePlus size={15} className="shrink-0" />
                    <span className="truncate">{t('login.installSourceMod')}</span>
                </button>
            )}
        </div>
    );
};

export default PlatformColumn;
