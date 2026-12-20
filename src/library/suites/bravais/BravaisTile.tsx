import React, { memo, useLayoutEffect, useRef, useState, type MouseEvent, type MutableRefObject } from 'react';
import { WallTitle } from '../../../components/wall/WallTitle';
import { useWallPosterArtwork } from '../../../components/wall/useWallPosterArtwork';
import { parseWallSlotKey } from '../../../components/wall/wallSlots';
import { isWallDoubleClickOn, noteWallPress } from '../../../components/wall/wallDoubleClick';
import { countRender } from '../../../dev/renderCount';
import { getSizedCoverUrl } from '../../../utils/coverUrl';
import {
    BRAVAIS_ALBUM_COVER_PX,
    BRAVAIS_METRICS,
    BRAVAIS_REDUCED_FADE_MS,
    BRAVAIS_TILE_FLIP_IN_MS,
    BRAVAIS_TILE_FLIP_OUT_MS,
} from './bravaisConstants';
import { resolveTileTransition, type BravaisEntrance, type BravaisFlipStep } from './bravaisDisplay';
import type { BravaisItem } from './bravaisLayer';
import { bravaisFaceKey, type BravaisTileKind } from './bravaisLook';
import BravaisFocusCardBody, { type BravaisFocusCardActions } from './BravaisFocusCardBody';
import BravaisTileQuickActions, { BRAVAIS_QUICK_ACTIONS_MIN_WIDTH } from './BravaisTileQuickActions';
import BravaisTileMarks, { BravaisTileBadge } from './BravaisTileMarks';
import { useBravaisArtistTone } from './bravaisArtistTone';
import { noteCoverFlightSource } from './bravaisCoverFlight';
import { BRAVAIS_ALBUM_MOSAIC_PX, mosaicPlacement, shardPlacement, useBravaisCoverSpots } from './bravaisAlbumWall';
import { resolveBravaisTileForm } from './bravaisTileForm';
import './bravaisTileKinds.css';
import { getWaveStagger, WALL_WAVE_IN_MS, WALL_WAVE_LIFT, WALL_WAVE_OUT_MS } from './bravaisWallWave';

// src/library/suites/bravais/BravaisTile.tsx
// 牆上的一張磁貼。分兩層（給 B6b③ 的底板留結構）：外框（.bravais-tile）只管位置與尺寸，永遠不轉；內容層
// （.lattice-poster，海報本身）翻牌時繞 Y 軸轉到 90° 換內容再轉回來，側立時露出的是外框後面的東西。
// 翻牌全是 WAAPI 動畫寫在內容層上，React 只在轉到 90° 換內容那一刻渲染這一張一次（不是每幀）。
// 聚焦卡（6×6 塊內讓位）時外框的位置與尺寸由 useBravaisReflowDriver 逐幀寫內聯樣式（與透光底板的洞同一幀）。
// 透光（B6b③）：窗（kind = window）沒有內容，內容層透明、只有一層很淡的光暈底，露出底板挖出的洞下面的 visualizer；
// 全透明檔的內容磁貼（seeThrough）不畫封面，只留標題與 scrim。翻牌比較的是「面」（bravaisFaceKey），
// 所以換檔時開窗、關窗、變透明的磁貼也會翻。
// B9：換首頁頁籤是整牆出場 → 入場（step.wave）：內容層先抬起淡出，換內容，等到自己的入場時刻再落回；首頁卡片右上角
// 的眼睛按鈕與批次選中的勾（BravaisTileMarks），批次模式裡沒選中的、管理隱藏視圖裡已隱藏的灰度 + 半透明（is-dimmed）。
// B11：降低動態效果時翻牌（含整牆波次）換成淡出 → 換內容 → 淡入（合計 0.18s，不錯開）；從搜尋 / 播放頁開啟集合的
// 整牆入場（entrance）沒有出場段，磁貼立刻換成新內容、保持抬起，按離視口左上角的距離錯開落回（剛掛載的同樣）。
// fb2：窗上按下滑鼠不搶焦點（不把 DOM 焦點挪到窗上）；點窗由 activate 判定為無反應，拖動後的殘餘點選照常在外面吞掉。
// 種類區分（設計稿 §7.7，樣式在 bravaisTileKinds.css）：集合（專輯 / 歌單 / 資料夾 / 每日推薦）右下邊緣露出一疊錯開的
// 頁邊（疊頁邊，內容層自己的 box-shadow，畫在磁貼間距裡、不佔內容面積；設定可關，stage 根節點掛 has-stack-edges），
// 曲目數並進左上角的型別標籤（「歌單 · 124」，投影時寫好）；歌手是雙色調人像（亮端取自頭像，bravaisArtistTone），
// 懸停 / 鍵盤焦點 / 正在播放時恢復原色；歌曲不變。疊頁邊與人像都在內容層上，翻牌時一起轉；全透明檔歌手不做雙色調。
// 專輯牆（has-album-wall）：曲目按 item.coverArt 畫成整面牆拼貼的一塊或封面碎片（bravaisAlbumWall，bravaisAlbumPoster.css）。

export type BravaisTileRect = { x: number; y: number; width: number; height: number };

/**
 * 指標最後一次真的移動到的位置。牆在指標底下動（海報傾斜轉回正、相機補間）時，瀏覽器也會對新轉到指標下的磁貼發
 * mouseenter；那不是懸停，不該去高亮、滾動列表面板。真的移進一張磁貼時，mouseenter 先於這次 mousemove 派發，
 * 座標與這裡記的不同；牆自己動過來的，座標與這裡記的相同。
 */
let lastPointer: { x: number; y: number } | null = null;
if (typeof window !== 'undefined') {
    window.addEventListener('mousemove', (event) => { lastPointer = { x: event.clientX, y: event.clientY }; }, { passive: true, capture: true });
}
const pointerStayed = (event: MouseEvent<HTMLElement>) => (
    lastPointer !== null && lastPointer.x === event.clientX && lastPointer.y === event.clientY
);

export type BravaisTileHandlers = BravaisFocusCardActions & {
    /** 點了這張磁貼（拖動後的殘餘點選已在外面吞掉）。 */
    activate: (slotKey: string) => void;
    /** 雙擊了這張磁貼（#834）：歌曲直接播放，不用再點聚焦卡上的播放鍵。 */
    playFromWall: (slotKey: string) => void;
    /** B9：首頁歌單類卡片的眼睛按鈕（directory-toggle-hidden）。 */
    toggleHidden?: (slotKey: string) => void;
    /** 集合頁刪除模式裡磁貼上的 X。 */
    removeItem: (slotKey: string) => void;
};

type BravaisTileProps = {
    slotKey: string;
    rect: BravaisTileRect;
    item: BravaisItem | null;
    /** 內容 / 實色空畫框 / 窗（透光）。 */
    kind: BravaisTileKind;
    /** 全透明檔裡不畫封面、只留標題的內容磁貼（底板在它上面挖洞）。 */
    seeThrough: boolean;
    step: BravaisFlipStep | undefined;
    nowPlayingKey: string | null;
    /** 在聚焦卡所在的塊裡：位置與尺寸帶過渡。 */
    expanded: boolean;
    keyboardFocused: boolean;
    /** 只有展開的那張才需要：「✓ 已在佇列」。 */
    queued: boolean;
    /** B7：列表面板裡懸停的那一項（牆上它的所有可見副本高亮，is-linked）。 */
    linked?: boolean;
    pixelScale: number;
    /** 換層轉場降級成淡入淡出（bravaisMotion）。 */
    reducedMotion: boolean;
    /** B11：整牆入場（來源是搜尋 / 播放頁）；沒有時為 null。 */
    entrance?: BravaisEntrance | null;
    didDragRef: MutableRefObject<boolean>;
    handlers: BravaisTileHandlers;
};

const rotation = (degrees: number) => `perspective(1400px) rotateY(${degrees}deg)`;
/** 整牆出場 / 入場（lift wave）裡內容層離開時的樣子：往上抬、縮小、淡出。 */
const LIFTED: Keyframe = { transform: `translate3d(0, -${WALL_WAVE_LIFT}px, 0) scale(0.88)`, opacity: 0 };
const SETTLED: Keyframe = { transform: 'none', opacity: 1 };
/** 降低動態效果的淡出 / 淡入（各佔一半時長）。 */
const FADED: Keyframe = { opacity: 0 };
const SHOWN: Keyframe = { opacity: 1 };
const FADE_HALF_MS = BRAVAIS_REDUCED_FADE_MS / 2;

/** 窗上按下滑鼠：不讓瀏覽器把焦點挪到這張窗上（拖動走 pointer 事件，不受影響）。 */
const preventFocus = (event: MouseEvent<HTMLElement>) => event.preventDefault();

const fallbackBackground = (id: string) => {
    const hue = [...id].reduce((sum, character) => sum + character.charCodeAt(0), 0) % 360;
    return `linear-gradient(145deg, hsl(${hue} 68% 58%), hsl(${(hue + 52) % 360} 62% 18%))`;
};

const sameRect = (a: BravaisTileRect, b: BravaisTileRect) => (
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
);

const arePropsEqual = (previous: BravaisTileProps, next: BravaisTileProps) => {
    for (const key of Object.keys(next) as (keyof BravaisTileProps)[]) {
        if (key === 'rect') continue;
        if (!Object.is(previous[key], next[key])) return false;
    }
    return sameRect(previous.rect, next.rect);
};

/** 磁貼此刻畫的「面」：內容、種類、透不透。翻牌轉到 90° 時整個換掉。 */
type BravaisTileFace = { item: BravaisItem | null; kind: BravaisTileKind; seeThrough: boolean };

const faceKeyOf = (face: BravaisTileFace) => bravaisFaceKey(face.item?.key ?? null, face.kind, face.seeThrough);

function BravaisTile({
    slotKey,
    rect,
    item,
    kind,
    seeThrough,
    step,
    nowPlayingKey,
    expanded,
    keyboardFocused,
    queued,
    linked = false,
    pixelScale,
    reducedMotion,
    entrance = null,
    didDragRef,
    handlers,
}: BravaisTileProps) {
    countRender('BravaisTile');
    const faceRef = useRef<HTMLElement>(null);
    const target: BravaisTileFace = { item, kind, seeThrough };
    const [shown, setShown] = useState<BravaisTileFace>(target);
    const latestFaceRef = useRef(target);
    latestFaceRef.current = target;
    const outAnimationRef = useRef<Animation | null>(null);
    const inAnimationRef = useRef<Animation | null>(null);
    /** 轉出段放完、等新內容渲染出來再轉進的方向；整牆入場時是落回前還要等多久（毫秒）。 */
    const pendingInRef = useRef<{ direction: number; waveGap: number | null; fade: boolean } | null>(null);
    /** 整牆出場已經放完的那一次（token）：之後同一次裡目標又變了，只換內容，不打斷正在等著落回的入場。 */
    const waveOutDoneRef = useRef<number | null>(null);

    const targetKey = faceKeyOf(target);
    const shownKey = faceKeyOf(shown);
    const transition = resolveTileTransition(shownKey, targetKey, step, reducedMotion);
    // 同一項的資料更新就地重新整理；翻牌途中（轉到 90° 之前）仍畫舊內容。
    const face = transition === 'flip' ? shown : target;
    const display = face.item;

    // 整牆出場 / 入場的那一次只按 token 認（stage 在入場途中資料到達時只改它的 `to`，見 useBravaisDisplay）：
    // 目標換了不重啟動畫，出場放完時取的是最新的內容。普通翻牌仍按「這一步 + 目標」認。
    const animationKey = step?.wave ? `wave:${step.token}` : `${step?.token ?? ''}|${step?.delay ?? ''}|${targetKey}`;
    useLayoutEffect(() => {
        if (transition === 'none') return;
        const face = faceRef.current;
        if (transition === 'swap' || !face || !step) {
            setShown(latestFaceRef.current);
            return;
        }
        // 這一次整牆出場已經放完、正等著落回：只換內容（入場動畫照常進行，看不見的那一段裡換掉）。
        if (step.wave && waveOutDoneRef.current === step.token) {
            setShown(latestFaceRef.current);
            return;
        }
        inAnimationRef.current?.cancel();
        inAnimationRef.current = null;
        // 降低動態效果：不錯開、不抬起，原地淡出（整牆波次同樣）。
        const fade = transition === 'fade';
        const wave = fade ? undefined : step.wave;
        const out = fade
            ? face.animate([SHOWN, FADED], { duration: FADE_HALF_MS, easing: 'ease-in', fill: 'forwards' })
            : wave
            ? face.animate([SETTLED, LIFTED], { duration: WALL_WAVE_OUT_MS, delay: step.delay, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' })
            : face.animate(
                [{ transform: rotation(0) }, { transform: rotation(90 * step.direction) }],
                { duration: BRAVAIS_TILE_FLIP_OUT_MS, delay: step.delay, easing: 'cubic-bezier(.55,0,.9,.45)', fill: 'forwards' },
            );
        outAnimationRef.current = out;
        out.onfinish = () => {
            pendingInRef.current = {
                direction: step.direction,
                waveGap: wave ? Math.max(0, wave.inDelay - step.delay - WALL_WAVE_OUT_MS) : null,
                fade,
            };
            if (wave) waveOutDoneRef.current = step.token;
            setShown(latestFaceRef.current);
        };
        return () => {
            // 轉出段放完後由轉進段接手取消；還沒放完（目標又變了、解除安裝）就地取消，內容回正。
            if (pendingInRef.current === null && waveOutDoneRef.current !== step.token) out.cancel();
        };
    // animationKey 已經包含 step 與目標（整牆入場時故意不含目標）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [animationKey, transition]);

    useLayoutEffect(() => {
        const pending = pendingInRef.current;
        if (pending === null) return;
        pendingInRef.current = null;
        outAnimationRef.current?.cancel();
        outAnimationRef.current = null;
        const face = faceRef.current;
        if (!face) return;
        // 整牆入場：落回之前保持抬起、看不見（fill backwards 覆蓋等待的那一段）。入場不隨內容再換而取消
        // （由下一次出場 / 翻牌或解除安裝取消）。
        inAnimationRef.current?.cancel();
        const back = pending.fade
            ? face.animate([FADED, SHOWN], { duration: FADE_HALF_MS, easing: 'ease-out' })
            : pending.waveGap !== null
            ? face.animate([LIFTED, SETTLED], {
                duration: WALL_WAVE_IN_MS,
                delay: pending.waveGap,
                easing: 'cubic-bezier(.2,.9,.3,1.04)',
                fill: 'backwards',
            })
            : face.animate(
                [{ transform: rotation(-90 * pending.direction) }, { transform: rotation(0) }],
                { duration: BRAVAIS_TILE_FLIP_IN_MS, easing: 'cubic-bezier(.2,.7,.25,1)' },
            );
        inAnimationRef.current = back;
        back.onfinish = () => {
            if (inAnimationRef.current === back) inAnimationRef.current = null;
        };
    }, [shownKey]);
    // B11 整牆入場：只按 token 認（入場途中的資料更新沿用同一個 entrance，不重啟）。已經在放的翻牌 / 波次讓給它；
    // 落回之前保持抬起（fill backwards），剛掛載的磁貼也一樣落回。入場視窗過了才掛載的不動。
    const entranceToken = entrance?.token ?? null;
    // 掛載時（第一次渲染）帶著的入場：按它認「這次入場時剛掛載」。不按 effect 跑沒跑過認——StrictMode 掛載後會解除安裝
    // 再掛載一遍（清理會取消落回），重放時仍要認作掛載、重新排落回。
    const mountEntranceTokenRef = useRef(entranceToken);
    useLayoutEffect(() => {
        const face = faceRef.current;
        if (!entrance || !face) return;
        // 只給這一刻掛載的磁貼（探索頁原地重排：留在原地的不動，正在放的入場也不打斷）。
        if (entrance.mountsOnly && entrance.token !== mountEntranceTokenRef.current) return;
        const now = performance.now();
        if (now >= entrance.until) return;
        const stagger = entrance.reduced ? 0 : getWaveStagger(rect, entrance.corner, BRAVAIS_METRICS);
        const delay = Math.max(0, entrance.startedAt + stagger - now);
        outAnimationRef.current?.cancel();
        outAnimationRef.current = null;
        pendingInRef.current = null;
        inAnimationRef.current?.cancel();
        const land = entrance.reduced
            ? face.animate([FADED, SHOWN], { duration: BRAVAIS_REDUCED_FADE_MS, delay, easing: 'ease-out', fill: 'backwards' })
            : face.animate([LIFTED, SETTLED], { duration: WALL_WAVE_IN_MS, delay, easing: 'cubic-bezier(.2,.9,.3,1.04)', fill: 'backwards' });
        inAnimationRef.current = land;
        land.onfinish = () => {
            if (inAnimationRef.current === land) inAnimationRef.current = null;
        };
    // 只在新的一次入場時跑（rect 取那一刻的）。
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [entranceToken]);
    useLayoutEffect(() => () => {
        inAnimationRef.current?.cancel();
        outAnimationRef.current?.cancel();
    }, []);

    // 透著的磁貼不畫封面（2026-10-09 起連封面底條也不畫），不取圖；聚焦卡與普通磁貼按自己的尺寸取圖。
    const coverUrl = useWallPosterArtwork(
        face.seeThrough ? undefined : display?.coverUrl,
        Math.max(rect.width, rect.height) * pixelScale,
    );
    const isTrack = display?.kind === 'track';
    const isWindow = face.kind === 'window';
    // 探索形狀的 section 標題：只有字（序號、標題、這一段有幾項哪幾種），不能點、不進鍵盤走位（它不是條目）。
    const isHeading = face.kind === 'heading';
    const cover = display ? (coverUrl ? `url("${coverUrl}")` : fallbackBackground(display.key)) : undefined;
    const isCurrent = Boolean(display && nowPlayingKey && display.key === nowPlayingKey);
    const isExpanded = expanded && isTrack;
    const form = display ? resolveBravaisTileForm(display) : 'poster';
    const isStack = form === 'stack';
    const isPortrait = form === 'portrait';
    // 全透明檔不畫封面：歌手不做雙色調（也就不取色）。頭像本身載入不出來（tone === false）時也不畫人像層。
    const portraitWanted = isPortrait && !face.seeThrough;
    const tone = useBravaisArtistTone(display?.coverUrl, portraitWanted);
    const drawsPortrait = portraitWanted && tone !== false;
    // 專輯牆（has-album-wall）：整面牆拼成的那一塊，或從封面上切下來的碎片（bravaisAlbumWall）。聚焦卡畫整張封面。
    const art = display && !face.seeThrough && !isExpanded ? display.coverArt : undefined;
    const artSpots = useBravaisCoverSpots(art?.mode === 'shard' ? art.url : undefined);
    // 拼貼整塊只有一張圖，解碼一次就夠，保留原圖；碎片每塊一張不同的封面，和牆上一樣封頂。
    const artUrl = useWallPosterArtwork(
        art?.url,
        (art?.mode === 'mosaic' ? BRAVAIS_ALBUM_MOSAIC_PX : Math.max(rect.width, rect.height) * 2.75) * pixelScale,
        { keepOriginal: art?.mode === 'mosaic' },
    );
    // 拼貼的大圖到之前墊一張海報封面那檔（已經在快取裡，放大後是糊的）：兩層背景，大圖解碼完就蓋住它。
    const artStandIn = art?.mode === 'mosaic' ? getSizedCoverUrl(art.url, BRAVAIS_ALBUM_COVER_PX) : '';
    const artImage = artStandIn && artStandIn !== artUrl ? `url("${artUrl}"), url("${artStandIn}")` : `url("${artUrl}")`;
    const artPlacement = !art || !display
        ? null
        : art.mode === 'mosaic' ? mosaicPlacement(rect, parseWallSlotKey(slotKey) ?? { column: 0, row: 0 }) : artSpots ? shardPlacement(artSpots, display.key, rect) : null;

    const pressKey = `bravais:${slotKey}:${display?.key ?? ''}`;
    const handleClick = (event: MouseEvent<HTMLElement>) => {
        const onButton = event.target instanceof Element && Boolean(event.target.closest('button'));
        noteWallPress(event, onButton ? '' : pressKey);
        if (onButton) return;
        if (didDragRef.current) {
            didDragRef.current = false;
            return;
        }
        // 點專輯：記下這張封面此刻的樣子，真打開了專輯，封面從這裡飛到專輯海報上（bravaisCoverFlight）。
        if (display?.kind === 'album' && event.currentTarget.parentElement) {
            noteCoverFlightSource(event.currentTarget.parentElement, display.key, slotKey, display.coverUrl);
        }
        handlers.activate(slotKey);
    };

    // 雙擊 = 兩下單擊（第一下已經展開了聚焦卡）之後再播放；雙擊在按鈕上的歸按鈕自己。第一下點的必須就是這張、顯示的
    // 還是同一項：雙擊歌單 / 專輯卡時第一下已經推入新層、第一首翻進了這個 slot，那不算雙擊了這首歌。
    const handleDoubleClick = (event: MouseEvent<HTMLElement>) => {
        if (event.target instanceof Element && event.target.closest('button')) return;
        if (isTrack && isWallDoubleClickOn(pressKey)) handlers.playFromWall(slotKey);
    };

    const style = {
        transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
        width: rect.width,
        height: rect.height,
        '--bravais-pop-x': ((rect.width + BRAVAIS_METRICS.gap * 2) / Math.max(rect.width, 1)).toFixed(4),
        '--bravais-pop-y': ((rect.height + BRAVAIS_METRICS.gap * 2) / Math.max(rect.height, 1)).toFixed(4),
    } as React.CSSProperties;

    return (
        <div
            className={`bravais-tile${isExpanded ? ' is-expanded' : ''}${keyboardFocused ? ' is-focused' : ''}`}
            style={style}
            data-bravais-slot={slotKey}
            data-bravais-kind={isWindow ? 'window' : isHeading ? 'heading' : display?.kind ?? 'wall'}
            data-bravais-see-through={face.seeThrough || undefined}
            data-library-entry={isTrack ? display?.key : undefined}
            data-library-card={display && !isTrack && !isHeading ? display.key : undefined}
            data-bravais-focused={keyboardFocused || undefined}
            data-bravais-expanded={isExpanded || undefined}
            data-bravais-current={isCurrent || undefined}
            data-bravais-linked={(linked && Boolean(display)) || undefined}
            data-bravais-dimmed={display?.dimmed || undefined}
            data-bravais-hidden={display?.hidden || undefined}
            data-bravais-special={display?.special}
            data-bravais-form={display && form !== 'poster' ? form : undefined}
            onMouseEnter={(event) => {
                if (!pointerStayed(event)) handlers.hover(slotKey);
            }}
            onMouseLeave={() => handlers.hover(null)}
        >
            <article
                ref={faceRef}
                className={`lattice-poster bravais-tile-face${isHeading ? ' is-heading' : display ? '' : isWindow ? ' is-window' : ' is-wall'}${face.seeThrough ? ' is-see-through' : ''}${isExpanded ? ' is-expanded' : ''}${keyboardFocused ? ' is-focused' : ''}${isCurrent ? ' is-current' : ''}${display?.unavailable ? ' is-unavailable' : ''}${linked && display ? ' is-linked' : ''}${display?.dimmed ? ' is-dimmed' : ''}${display?.selected ? ' is-selected' : ''}${isStack ? ' is-stack' : ''}${isPortrait ? ' is-portrait' : ''}`}
                style={display && !face.seeThrough && !isHeading ? { backgroundImage: cover } : undefined}
                data-bravais-art={art?.mode}
                role={display && !isHeading ? (isExpanded ? 'group' : 'button') : undefined}
                aria-label={display ? `${display.title} · ${display.subtitle}${display.trackCountLabel ? ` · ${display.trackCountLabel}` : ''}` : undefined}
                aria-expanded={isTrack ? isExpanded : undefined}
                tabIndex={-1}
                onMouseDown={isWindow ? preventFocus : undefined}
                onClick={handleClick}
                onDoubleClick={handleDoubleClick}
            >
                {display && isHeading && (
                    <>
                        <BravaisTileBadge item={display} current={false} />
                        <span className="lattice-poster-copy">
                            {display.title && <WallTitle title={display.title} expanded={false} targetPosterWidth={rect.width} maxLines={2} />}
                            {display.subtitle && <small title={display.subtitleHint}>{display.subtitle}</small>}
                        </span>
                    </>
                )}
                {display && !isHeading && (
                    <>
                        {drawsPortrait && (
                            <span
                                className="bravais-tile-duo"
                                data-bravais-tone={tone ? 'photo' : tone === null ? 'fallback' : 'pending'}
                                style={tone ? { '--bravais-duo-light': tone } as React.CSSProperties : undefined}
                            >
                                <i style={{ backgroundImage: cover }} />
                            </span>
                        )}
                        {art && artPlacement && artUrl && (
                            <span
                                className="bravais-tile-art"
                                data-bravais-art={art.mode}
                                style={{
                                    '--bravais-art-image': artImage,
                                    '--bravais-art-size': `${artPlacement.size.toFixed(1)}px`,
                                    '--bravais-art-x': `${artPlacement.x.toFixed(1)}px`,
                                    '--bravais-art-y': `${artPlacement.y.toFixed(1)}px`,
                                } as React.CSSProperties}
                            >
                                <i />
                            </span>
                        )}
                        <span className="lattice-poster-shade" />
                        {/* 實測意見回饋 1：熄燈層（wall.css；全透明檔的窗與聚焦卡等豁免在 bravais.css）。 */}
                        <span className="lattice-poster-lights-out" />
                        {!face.seeThrough && <span className="lattice-poster-tint" />}
                        <BravaisTileBadge item={display} current={isCurrent} />
                        {(display.hideable || display.selected || display.removable) && (
                            <BravaisTileMarks
                                item={display}
                                onToggleHidden={handlers.toggleHidden ? () => handlers.toggleHidden?.(slotKey) : undefined}
                                onRemove={() => handlers.removeItem(slotKey)}
                            />
                        )}
                        {isExpanded ? (
                            <BravaisFocusCardBody
                                slotKey={slotKey}
                                item={display}
                                queued={queued}
                                current={isCurrent}
                                titleWidth={rect.width}
                                actions={handlers}
                            />
                        ) : (
                            <>
                            {rect.width >= BRAVAIS_QUICK_ACTIONS_MIN_WIDTH && !display.removable && (
                                <BravaisTileQuickActions slotKey={slotKey} item={display} actions={handlers} />
                            )}
                            <span className="lattice-poster-copy">
                                <WallTitle
                                    title={display.title}
                                    expanded={false}
                                    targetPosterWidth={rect.width}
                                    variant={isPortrait ? form : undefined}
                                />
                                {display.subtitle && <small title={display.subtitleHint}>{display.subtitle}</small>}
                            </span>
                            </>
                        )}
                    </>
                )}
            </article>
        </div>
    );
}

export default memo(BravaisTile, arePropsEqual);
