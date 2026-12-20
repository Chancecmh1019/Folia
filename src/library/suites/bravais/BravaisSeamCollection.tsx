import React, { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { AlertCircle, ChevronDown, ChevronLeft, ChevronRight, Inbox, List, Loader2, MoreHorizontal, RefreshCw, SearchX, SlidersHorizontal, Star, Tags } from 'lucide-react';
import type {
    BravaisSeamCollection as BravaisSeamCollectionModel,
    BravaisSeamReload,
    BravaisSeamStatus,
    BravaisSeamSubscribe,
    BravaisSeamTone,
} from './bravaisSeamModels';
import { BravaisSeamFlipText } from './BravaisSeamFlip';
import { useBravaisReducedTransitions } from './bravaisMotion';
import { bravaisPopMotion, bravaisRevealMotion, seamPopAnchorFor } from './bravaisSeamMotion';
import { planQuickCells, quickBusyIcon } from './bravaisSeamQuickCells';
import { useBravaisSeamQuickSlots } from './useBravaisSeamQuickSlots';
import './bravaisCollection.css';

// src/library/suites/bravais/BravaisSeamCollection.tsx
// 完整資訊條裡集合層的那幾塊（設計稿 §10.1 放置原則、§10.2、§10.6）：
// （過濾輸入位每面牆都有，在 BravaisSeamFilterField。）
// - 後設資料行（「N 首」）：集合能重新拉取時整行是一個按鈕，計數後面一個重新整理圖示（不再進「⋯ 更多」）；
// - 收藏星標（subscribing 時轉圈；fb10 起在按鈕行末尾）；後設資料行的補頁進度（中斷時整行是「續傳」）；每日推薦的日期步進
//   （平臺有風格推薦時上面多一行「預設推薦 / 風格推薦」，看風格推薦時步進換成選中的風格；平臺聲明瞭偏好入口時那個位置是「偏好設定」）；
// - 狀態行：載入中、錯誤（重試）、空、過濾無結果（清除過濾）——圖示與文案各不相同；
// - 高頻動作之外的「列表」與「⋯ 更多」（低頻的集合動作，內聯展開，不彈浮層）；fb10：「⋯ 更多」末尾是「摺疊資訊條」
//   （原來麵包屑行右側的「摺疊」按鈕挪進來，歌手頁沒有集合動作時選單裡只有它）；
//   方案 C（2026-11-13 使用者選定，「讓關鍵功能更容易直達，不要全都收在更多選單裡」）：播放 / 入隊那一行下面是一排同樣大小的
//   圖示格——收藏星標、列表是固定格，剩下的格子按優先順序從選單裡補（加入歌單、收進速記簿、改名、設定封面……，
//   bravaisSeamQuickCells），放不下的和刪除、摺疊才在「⋯」裡。格子數按這一排的寬度量（豎條、橫條、海報各自放得下幾格）；
// - 縫底的結果提示（幾秒後由 surface 撤掉，不走 toast）。
// 動效（設計稿 §7「縫內的過渡」）：狀態行、日期換了，新的一行翻進來；「⋯ 更多」是彈出（從按鈕下方長出來），結果提示淡入 / 淡出。

const TONE_ICONS: Record<BravaisSeamTone, React.ComponentType<{ 'aria-hidden'?: boolean; className?: string }>> = {
    loading: Loader2,
    error: AlertCircle,
    empty: Inbox,
    'no-match': SearchX,
};

export const BravaisSeamStatusLine: React.FC<{ status: BravaisSeamStatus }> = ({ status }) => {
    const Icon = TONE_ICONS[status.tone];
    return (
        <BravaisSeamFlipText as="div" flipKey={`${status.tone}|${status.text}`} className={`bravais-seam-status-line is-${status.tone}`}
            data-bravais-seam-status={status.tone}>
            <Icon aria-hidden className={status.tone === 'loading' ? 'animate-spin' : undefined} />
            <span>{status.text}</span>
            {status.action && (
                <button type="button" className="bravais-seam-link" data-bravais-seam-action={status.action.id} onClick={status.action.run}>
                    {status.action.label}
                </button>
            )}
        </BravaisSeamFlipText>
    );
};

/**
 * 收藏星標（訂閱 / 取消訂閱；subscribing 時轉圈、停用）。方案 C 起是動作格的第一格（BravaisSeamCollectionMenu），
 * 不再擠在「播放全部 / 加入佇列」那一行的末尾（拆出隨機播放後那一行放不下它）。
 */
export const BravaisSeamStar: React.FC<{ subscribe: BravaisSeamSubscribe }> = ({ subscribe }) => (
    <button
        type="button"
        className={`bravais-seam-star${subscribe.subscribed ? ' is-on' : ''}`}
        data-bravais-seam-action="subscribe"
        data-bravais-subscribe={subscribe.pending ? 'pending' : subscribe.subscribed ? 'on' : 'off'}
        aria-pressed={subscribe.subscribed}
        disabled={subscribe.pending}
        title={subscribe.title}
        aria-label={subscribe.title}
        onClick={subscribe.onToggle}
    >
        {subscribe.pending ? <Loader2 aria-hidden className="animate-spin" /> : <Star aria-hidden />}
    </button>
);

/**
 * 後設資料行（「N 首」，過濾中是匹配數）。給了 `reload` 時計數就是「重新拉取」按鈕：計數照常翻頁，後面跟一個重新整理圖示，
 * 讀首頁時圖示轉圈、按鈕停用。完整資訊條（豎 / 橫）與專輯海報共用，外觀的類名由各處給；按鈕套在帶這個類名的
 * 元素裡面，所在行的排版（專輯海報事實行的基線對齊與「·」分隔）照舊落在外層。
 */
export const BravaisSeamMetaLine: React.FC<{
    meta: string;
    reload?: BravaisSeamReload;
    className: string;
    as?: 'div' | 'span';
}> = ({ meta, reload, className, as = 'div' }) => {
    if (!reload) return <BravaisSeamFlipText as={as} flipKey={meta} className={className}>{meta}</BravaisSeamFlipText>;
    const Tag = as;
    return (
        <Tag className={className}>
            <button type="button" className="bravais-seam-meta-reload" data-bravais-seam-action="reload"
                disabled={reload.disabled} title={reload.label} aria-label={meta ? `${meta} · ${reload.label}` : reload.label} onClick={reload.run}>
                {meta && <BravaisSeamFlipText flipKey={meta}>{meta}</BravaisSeamFlipText>}
                <RefreshCw aria-hidden className={reload.pending ? 'animate-spin' : undefined} />
            </button>
        </Tag>
    );
};

/** 後設資料行的補頁進度、每日推薦的日期步進與風格推薦。 */
export const BravaisSeamCollectionMeta: React.FC<{ collection: BravaisSeamCollectionModel }> = ({ collection }) => {
    const { sync, daily } = collection;
    return (
        <>
            {sync && (sync.onResume ? (
                <button type="button" className="bravais-seam-sync is-interrupted" data-bravais-sync="interrupted" title={sync.title} onClick={sync.onResume}>
                    <RefreshCw aria-hidden />
                    {sync.label}
                </button>
            ) : (
                <div className="bravais-seam-sync" data-bravais-sync="syncing">
                    <RefreshCw aria-hidden className="animate-spin" />
                    {sync.label}
                </div>
            ))}
            {daily?.preferences && (
                <button type="button" className="bravais-seam-daily-style" data-bravais-seam-action="daily-preferences"
                    title={daily.preferences.label} onClick={daily.preferences.onOpen}>
                    <SlidersHorizontal aria-hidden />
                    <span className="bravais-seam-daily-label">{daily.preferences.label}</span>
                </button>
            )}
            {daily?.modes && (
                <div className="bravais-seam-daily-modes" role="group" aria-label={daily.modes.ariaLabel} data-bravais-daily-modes>
                    {daily.modes.items.map(item => (
                        <button key={item.id} type="button" className={`bravais-seam-daily-mode${item.active ? ' is-active' : ''}`}
                            data-bravais-seam-action={`daily-mode-${item.id}`} aria-pressed={item.active} disabled={daily.disabled}
                            onClick={item.active ? undefined : item.run}>
                            {item.label}
                        </button>
                    ))}
                </div>
            )}
            {daily?.style && (
                <button type="button" className="bravais-seam-daily-style" data-bravais-seam-action="daily-style" disabled={daily.disabled}
                    title={daily.style.title} aria-label={daily.style.title} onClick={daily.style.onOpen}>
                    <Tags aria-hidden />
                    <BravaisSeamFlipText flipKey={daily.style.label} className="bravais-seam-daily-label">{daily.style.label}</BravaisSeamFlipText>
                    <ChevronDown aria-hidden />
                </button>
            )}
            {daily && !daily.style && (
                <div className="bravais-seam-daily" role="group" aria-label={daily.ariaLabel} data-bravais-daily>
                    <button type="button" className="bravais-seam-icon" data-bravais-seam-action="daily-previous" disabled={daily.disabled || !daily.onPrevious}
                        onClick={daily.onPrevious} aria-label="‹">
                        <ChevronLeft aria-hidden />
                    </button>
                    <BravaisSeamFlipText flipKey={daily.label} className="bravais-seam-daily-label" data-bravais-daily-date>{daily.label}</BravaisSeamFlipText>
                    <button type="button" className="bravais-seam-icon" data-bravais-seam-action="daily-next" disabled={daily.disabled || !daily.onNext}
                        onClick={daily.onNext} aria-label="›">
                        <ChevronRight aria-hidden />
                    </button>
                    {daily.onRefresh && (
                        <button type="button" className="bravais-seam-icon" data-bravais-seam-action="daily-refresh" disabled={daily.disabled}
                            onClick={daily.onRefresh} aria-label={daily.refreshLabel} title={daily.refreshLabel}>
                            <RefreshCw aria-hidden />
                        </button>
                    )}
                </div>
            )}
        </>
    );
};

/** 「⋯ 更多」末尾的開口動作（摺疊資訊條）。 */
export type BravaisSeamMenuFold = { label: string; run: () => void };

/**
 * 動作格（方案 C）與「⋯ 更多」；以及縫底的結果提示。格子從左到右：收藏星標、「列表」、按優先順序補上的選單項、「⋯」。
 * `fold` 排在選單最後，與集合動作之間一道分隔線。選單懸浮在按鈕行上方（絕對定位，不推擠縫裡的其它內容，實測意見回饋）；
 * 點別處或 Esc 收起。`cellClassName` 是格子的樣式（縫裡是 bravais-seam-quick-cell，海報上再加海報的按鈕樣式）。
 */
export const BravaisSeamCollectionMenu: React.FC<{
    collection?: BravaisSeamCollectionModel;
    onOpenList?: () => void;
    fold?: BravaisSeamMenuFold;
    cellClassName?: string;
}> = ({ collection, onOpenList, fold, cellClassName = 'bravais-seam-quick-cell' }) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const reduced = useBravaisReducedTransitions();
    const anchorRef = useRef<HTMLDivElement>(null);
    const stripRef = useRef<HTMLDivElement>(null);
    const slots = useBravaisSeamQuickSlots(stripRef);
    // 橫的資訊條在視口上半時選單往下彈（按鈕行一直掛著，anchorRef 在開啟選單的那次渲染裡已經有值）。
    const pop = bravaisPopMotion(seamPopAnchorFor(anchorRef.current), reduced);
    const reveal = bravaisRevealMotion(reduced);
    const subscribe = collection?.subscribe;
    const listLabel = collection?.listLabel && onOpenList ? collection.listLabel : null;
    const plan = planQuickCells(collection?.menu ?? [], slots, (subscribe ? 1 : 0) + (listLabel ? 1 : 0), Boolean(fold));
    const items = plan.rest;
    const hasMenu = plan.more;
    const moreLabel = collection?.moreLabel ?? t('libraryBravaisCollection.more');
    const menuOpen = isOpen && hasMenu;

    // 選單開著時點別處收起（縫裡、牆上都算）。
    useEffect(() => {
        if (!menuOpen) return undefined;
        const onPointerDown = (event: PointerEvent) => {
            if (event.target instanceof Node && anchorRef.current?.contains(event.target)) return;
            setIsOpen(false);
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => document.removeEventListener('pointerdown', onPointerDown, true);
    }, [menuOpen]);

    // 選單開著時 Esc 先收起它（preventDefault 讓牆的 Esc 階梯跳過這次按鍵）。
    const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
        if (event.key !== 'Escape' || !menuOpen) return;
        event.preventDefault();
        setIsOpen(false);
    };

    return (
        <>
            <div ref={anchorRef} className="bravais-seam-more-anchor" onKeyDown={onKeyDown}>
            <div ref={stripRef} className="bravais-seam-actions is-quick" data-bravais-seam-quick={slots ?? undefined}>
                {subscribe && <BravaisSeamStar subscribe={subscribe} />}
                {listLabel && (
                    <button type="button" className={cellClassName} data-bravais-seam-action="list" onClick={onOpenList}
                        aria-label={listLabel} title={listLabel}>
                        <List aria-hidden />
                    </button>
                )}
                {plan.promoted.map(item => {
                    const Icon = item.busy ? quickBusyIcon(item.icon ?? MoreHorizontal) : item.icon ?? MoreHorizontal;
                    return (
                        <button key={item.id} type="button" className={`${cellClassName}${item.danger ? ' is-danger' : ''}`} data-bravais-seam-action={item.id}
                            data-bravais-seam-quick-item disabled={item.disabled} aria-label={item.label} title={item.label} onClick={() => {
                                setIsOpen(false);
                                item.run();
                            }}>
                            <Icon aria-hidden className={item.busy ? 'animate-spin' : undefined} />
                        </button>
                    );
                })}
                {hasMenu && (
                    <button type="button" className={`${cellClassName}${menuOpen ? ' is-pressed' : ''}`} data-bravais-seam-action="more"
                        aria-haspopup="menu" aria-expanded={menuOpen} aria-label={moreLabel} title={moreLabel}
                        onClick={() => setIsOpen(open => !open)}>
                        <MoreHorizontal aria-hidden />
                    </button>
                )}
            </div>
            <AnimatePresence>
                {menuOpen && (
                    <motion.div key="menu" className="bravais-seam-menu" role="menu" data-bravais-seam-menu {...pop}>
                        {items.map(item => (
                            <button
                                key={item.id}
                                type="button"
                                role="menuitem"
                                className={item.danger ? 'is-danger' : undefined}
                                disabled={item.disabled}
                                data-bravais-seam-action={item.id}
                                onClick={() => {
                                    setIsOpen(false);
                                    item.run();
                                }}
                            >
                                {item.label}
                            </button>
                        ))}
                        {fold && items.length > 0 && <div className="bravais-seam-menu-rule" role="separator" />}
                        {fold && (
                            <button
                                type="button"
                                role="menuitem"
                                data-bravais-seam-action="hide"
                                onClick={() => {
                                    setIsOpen(false);
                                    fold.run();
                                }}
                            >
                                {fold.label}
                            </button>
                        )}
                    </motion.div>
                )}
            </AnimatePresence>
            </div>
            <AnimatePresence initial={false}>
                {collection?.notice && (
                    <motion.div key="notice" className={`bravais-seam-notice is-${collection.notice.tone}`} role="status"
                        data-bravais-seam-notice={collection.notice.tone} {...reveal}>
                        {collection.notice.text}
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    );
};
