import React, { memo, useEffect, useState } from 'react';
import { animate, motion, useMotionValue, type MotionValue } from 'framer-motion';
import { Check, MessageSquareQuote, Music2, Play } from 'lucide-react';
import type { SongResult } from '../../../types';
import { getSongArtistLabel } from '../../../services/onlineMusic/songMetadata';
import { useReducedMotionFor } from '../../../hooks/useReducedMotionFor';
import { scratchpadCoverUrl } from './scratchpadCover';
import { CARD_HEIGHT, CARD_WIDTH } from './canvasLayout';

/**
 * 展開整頁（設計稿 F）裡卡片的三種樣子：速記簿是筆記本上的一條記錄（封面在上，紅頁邊線、斜體的來源），
 * 播放歷史是一張回憶相片（泛黃、暗角、微微歪著，底下寫幾點放的），播放佇列是一格電影膠片（上下齒孔，片邊印序號），
 * 評論是一張圖書館目錄卡（紅頂線、橫格、編號，設計稿 G 組；使用者定不要底部的穿孔圓點）。
 * 預設是原來的卡片。樣子全在 scratchpad.css，這裡只多畫膠片片邊那一行、目錄卡的編號與標籤、給相片一個歪的角度。
 */
export type CardVariant = 'note' | 'photo' | 'film' | 'catalog';

/** 相片歪的角度：按 key 固定挑一個（同一張相片每次都一樣歪，挪動後也不變）。 */
const PHOTO_ROTATIONS = [-2.2, 1.4, -0.6, 2, -1.5, 0.8, -2.4, 1.7, -0.9, 1.1];
const photoRotation = (key: string) => {
    let hash = 0;
    for (let index = 0; index < key.length; index += 1) hash = (hash * 31 + key.charCodeAt(index)) | 0;
    return PHOTO_ROTATIONS[Math.abs(hash) % PHOTO_ROTATIONS.length];
};

/** 歌的時長寫成 m:ss（膠片片邊）。 */
const durationLabel = (ms: number) => {
    if (!Number.isFinite(ms) || ms <= 0) return '';
    const seconds = Math.round(ms / 1000);
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

// src/components/app/scratchpad/ScratchpadCard.tsx
// 畫布上的一張卡片。位置是兩個 MotionValue（相對組網格原點）：平時彈簧動畫到自己的格子；被拖的時候由畫布在指標事件裡
// 直接 set（不進 React state），鬆手後再彈回新格子——這就是「自由拖動、吸附到索引位置」。卡片把自己的 MotionValue
// 登記給畫布（register），畫布拖動時按 key 找到它們。
// 速記簿、播放歷史、播放佇列三頁的畫布都用它：卡片只要 key 與歌，第二行的小字（meta）與「正在播放」記號可選。

/** 畫布上的一張卡要的東西（速記簿的條目、播放歷史的一次播放、播放佇列的一行都合這個樣子）。 */
export type CanvasEntry = {
    /** 在這塊畫布裡唯一，挪動之後不變。 */
    key: string;
    song: SongResult;
    /** 第二行的小字；預設寫歌手。 */
    meta?: string;
    /** 正在播放的那一首：畫個記號。 */
    isCurrent?: boolean;
    /** 灰掉：封面去色、字變淡（播放佇列畫布裡排在當前這首之前、已經放過的歌）。懸停、選中時復原。 */
    isDimmed?: boolean;
    /** 在播放佇列裡是第幾首（從 1 起）：佇列的膠片在片邊印這個號。 */
    position?: number;
    /** 目錄卡：左上角的編號（「No. 01」，呼叫方按語言排好）、一行標籤、最新一條評論、計數（「3 條 · 2 處」）。 */
    catalogNumber?: string;
    tagLine?: string;
    quote?: string;
    counts?: string;
    /** 另外三頁的卡片上那一小行：這首的標籤與評論數（「#夜車 · 3 條」，commentCards 的 songNoteChipLine）。 */
    noteLine?: string;
};

export type CardMotion = { x: MotionValue<number>; y: MotionValue<number> };

type ScratchpadCardProps = {
    entry: CanvasEntry;
    /** 該在的格子的左上角（拖動預覽中是讓位之後的格子）；拆成兩個數，memo 才比得出沒變。 */
    slotX: number;
    slotY: number;
    /** 正跟著指標走：不往格子上動畫。 */
    isMoving: boolean;
    isSelected: boolean;
    isFresh: boolean;
    /** 拖著一摞卡時按下的那張：角標寫一共挪幾張（0 不寫）。 */
    movingCount?: number;
    /** 卡片的寬高（預設 CARD_WIDTH × CARD_HEIGHT）。 */
    width?: number;
    height?: number;
    variant?: CardVariant;
    /** 膠片里正在播的那一格片邊印的字。 */
    currentLabel?: string;
    playLabel: string;
    register: (key: string, motion: CardMotion | null) => void;
    onPointerDown: (entry: CanvasEntry, event: React.PointerEvent<HTMLDivElement>) => void;
    onPlay: (entry: CanvasEntry) => void;
    /** 封面上的「評論」鈕（給了才畫）：看這首的評論與標籤。 */
    onComment?: (entry: CanvasEntry) => void;
    commentLabel?: string;
};

const SNAP = { type: 'spring', stiffness: 520, damping: 42, mass: 0.7 } as const;

const ScratchpadCard: React.FC<ScratchpadCardProps> = ({
    entry,
    slotX,
    slotY,
    isMoving,
    isSelected,
    isFresh,
    movingCount = 0,
    width = CARD_WIDTH,
    height = CARD_HEIGHT,
    variant,
    currentLabel = '',
    playLabel,
    register,
    onPointerDown,
    onPlay,
    onComment,
    commentLabel = '',
}) => {
    const x = useMotionValue(slotX);
    const y = useMotionValue(slotY);
    // 相片歪的角度也交給 framer：它把位移與旋轉寫進同一個 transform（先挪到格子、再繞自己的中心轉）。用 CSS 的 rotate 屬性的話，
    // 它繞卡片挪動之前的位置（網格原點）轉，越靠右甩得越遠——第六格歪 1.7° 就低出十幾畫素，懸停擺正時整張往上跳（使用者看到的）。
    const photoTilt = variant === 'photo' ? photoRotation(entry.key) : 0;
    const rotate = useMotionValue(photoTilt);
    const calm = useReducedMotionFor('uiMicroMotion');
    // 懸停時擺正，離開時歪回去（降低動態效果時不動）。
    const straighten = (straight: boolean) => {
        if (variant !== 'photo' || calm) return;
        animate(rotate, straight ? 0 : photoTilt, { duration: 0.26, ease: [0.22, 1, 0.36, 1] });
    };
    const [coverFailed, setCoverFailed] = useState(false);
    const coverUrl = scratchpadCoverUrl(entry.song, width);

    useEffect(() => {
        register(entry.key, { x, y });
        return () => register(entry.key, null);
    }, [entry.key, register, x, y]);

    // 不在被拖的時候，格子變了就彈過去（別的卡讓位、鬆手吸附、視窗變寬換列數）。
    useEffect(() => {
        if (isMoving) return;
        const toX = animate(x, slotX, SNAP);
        const toY = animate(y, slotY, SNAP);
        return () => {
            toX.stop();
            toY.stop();
        };
    }, [isMoving, slotX, slotY, x, y]);

    const className = [
        'scratchpad-card',
        variant ? `is-${variant}` : '',
        isSelected ? 'is-selected' : '',
        isMoving ? 'is-moving' : '',
        isFresh ? 'is-fresh' : '',
        entry.isCurrent ? 'is-current' : '',
        entry.isDimmed ? 'is-dimmed' : '',
    ].filter(Boolean).join(' ');

    return (
        <motion.div
            className={className}
            data-scratchpad-key={entry.key}
            aria-selected={isSelected}
            role="option"
            style={{
                x,
                y,
                width,
                height,
                ...(variant === 'photo' ? { rotate } : null),
            }}
            onPointerEnter={() => straighten(true)}
            onPointerLeave={() => straighten(false)}
            title={variant === 'film' ? `${entry.song.name} · ${getSongArtistLabel(entry.song)}` : undefined}
            onPointerDown={event => onPointerDown(entry, event)}
            onDoubleClick={() => onPlay(entry)}
        >
            <span className="scratchpad-card-cover">
                {coverUrl && !coverFailed
                    ? <img src={coverUrl} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setCoverFailed(true)} />
                    : <span className="scratchpad-card-placeholder"><Music2 aria-hidden="true" /></span>}
                <button
                    type="button"
                    className="scratchpad-card-play"
                    title={playLabel}
                    aria-label={playLabel}
                    // 按下不交給卡片：這顆按鈕不開始拖動，也不改選擇。
                    onPointerDown={event => event.stopPropagation()}
                    onClick={() => onPlay(entry)}
                >
                    <Play aria-hidden="true" fill="currentColor" />
                </button>
                {onComment && (
                    <button
                        type="button"
                        className="scratchpad-card-play is-comment"
                        title={commentLabel}
                        aria-label={commentLabel}
                        onPointerDown={event => event.stopPropagation()}
                        onClick={() => onComment(entry)}
                    >
                        <MessageSquareQuote aria-hidden="true" />
                    </button>
                )}
                {/* 這首的標籤與評論數：貼在封面左上角的一小條（卡片高度是定的，不另起一行）。 */}
                {variant !== 'catalog' && entry.noteLine && <span className="scratchpad-card-noteline">{entry.noteLine}</span>}
            </span>
            {movingCount > 1 && <span className="scratchpad-card-count" aria-hidden="true">{movingCount}</span>}
            {variant === 'catalog' && entry.catalogNumber && (
                <span className="scratchpad-card-no" aria-hidden="true">{entry.catalogNumber}</span>
            )}
            <span className="scratchpad-card-name">{entry.song.name}</span>
            {variant === 'catalog' ? (
                // 目錄卡：歌手、一道點綴色的線、標籤、最新一條評論（斜體，壓在橫格上）、計數。
                <>
                    <span className="scratchpad-card-meta">{entry.meta ?? getSongArtistLabel(entry.song)}</span>
                    <span className="scratchpad-card-rule" aria-hidden="true" />
                    {entry.tagLine && <span className="scratchpad-card-tags">{entry.tagLine}</span>}
                    {entry.quote && <span className="scratchpad-card-quote">{entry.quote}</span>}
                    <span className="scratchpad-card-foot">
                        <span>{entry.counts}</span>
                        {entry.isCurrent && <span className="scratchpad-card-playing">{currentLabel}</span>}
                    </span>
                </>
            ) : variant === 'film' ? (
                // 膠片的片邊：左邊印序號（正在播的那一格印「▶ 正在播放」），右邊印時長。
                <span className="scratchpad-card-edge">
                    <span>{entry.isCurrent ? `▶ ${currentLabel}` : entry.position !== undefined ? `▸ ${entry.position}` : ''}</span>
                    <span>{durationLabel(entry.song.durationMs)}</span>
                </span>
            ) : (
                <span className="scratchpad-card-meta">{entry.meta ?? getSongArtistLabel(entry.song)}</span>
            )}
            {/* 選中時左上角那顆勾（只在展開整頁裡畫，scratchpad.css）。 */}
            <span className="scratchpad-card-check" aria-hidden="true"><Check /></span>
        </motion.div>
    );
};

export default memo(ScratchpadCard);
