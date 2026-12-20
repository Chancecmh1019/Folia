import React, { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Music } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { Theme } from '../../../types';
import { useTransitionBorderCue } from './now-playing-toast/useTransitionBorderCue';
import { usePlayerBottomBarBottomPx } from '../../../hooks/usePlayerBottomBarBottomPx';
import { usePlayerOverlayObstacle } from '../../../hooks/usePlayerOverlayLayout';
import { useNowPlayingCardLayoutStore } from './now-playing-toast/nowPlayingCardLayoutStore';
import { useNowPlayingCardPosition } from './now-playing-toast/useNowPlayingCardPosition';
import { NowPlayingCardPositioner } from './now-playing-toast/NowPlayingCardPositioner';
import type { NowPlayingCardPosition } from '../../../utils/nowPlayingCardPosition';
import { useBottomDockStore } from '../../../stores/useBottomDockStore';
import { useNowPlayingCardVisibility } from './now-playing-toast/useNowPlayingCardVisibility';

// src/components/app/overlays/NowPlayingToast.tsx
// 播放器與 Lattice 上的 now playing 卡片（playing-toast 樣式：圓角 2xl、44px 封面、底部滑入），預設在左下角，
// 位置可在設定或命令面板裡拖動調整（見 now-playing-toast/useNowPlayingCardPosition.ts）。
// 歌名上方帶 "正在播放 / 接下來播放" 標籤。
// 顯示模式：auto=顯示 timeoutSec 秒後淡出（換歌重新計時），always=常駐，never=不渲染。
// isNextUp=自動切歌預覽（automix 混合或普通曲目結束倒計時）：強制顯示下一首並掛
// "接下來播放" 標籤，切完後翻回 "正在播放"。
// automix 混音期間邊框上會長出一圈進度描邊（見 now-playing-toast/NowPlayingToastTransitionBorder
// .tsx）。開不開是「卡片描邊」那個設定說了算，而這張卡片不讀那個開關——useTransitionBorderCue
// 讀，一個開關只該有一個讀的地方。混音期間卡片自己撐開不隱藏：描邊掛在卡片裡，卡片淡出了就沒
// 地方畫了。

// 著色器描邊只有真的在混音時才用到，懶載入讓 @paper-design/shaders 的 chunk 不進主包；
// 混音開始前有幾秒（arm 早於 fade）足夠它載入完。
const NowPlayingToastTransitionBorder = lazy(() => import('./now-playing-toast/NowPlayingToastTransitionBorder'));

/** 平時卡片從左邊滑進來的起點。 */
const CARD_ENTER_X = -32;

/**
 * 卡片進場的起點。剛從緊湊檔換回桌面檔（600 ms 內）時，卡片是從膠囊左端“拿出來”的：起點是緊湊膠囊裡
 * 封面的位置（膠囊居中、兩側留 12、最寬 520，封面在膠囊左內邊 8 處），減去卡片自己的左邊距 24。
 * 只按視窗寬度算，不量元素；模組加寬膠囊時起點差幾十畫素，只是滑得長一點。
 */
const resolveCardEnterX = (): number => {
    if (typeof window === 'undefined' || typeof performance === 'undefined') return CARD_ENTER_X;
    const { layout, layoutChangedAt } = useBottomDockStore.getState();
    if (layout !== 'desktop' || layoutChangedAt === 0 || performance.now() - layoutChangedAt > 600) return CARD_ENTER_X;
    return Math.max(12, (window.innerWidth - 520) / 2) + 8 - 24;
};

export type StageTrackPillMode = 'auto' | 'always' | 'never';

export interface NowPlayingToastSong {
    title: string;
    artist: string | null;
    coverUrl: string | null;
    /** 專輯名；只有緊湊檔展開的膠囊（progress-bar v3）用它，卡片自己不畫。 */
    album?: string | null;
}

type NowPlayingToastProps = {
    song: NowPlayingToastSong;
    trackKey: string;
    isDaylight: boolean;
    /** 顯示模式：auto=限時，always=常駐，never=不渲染 */
    mode?: StageTrackPillMode;
    /** auto 模式顯示時長（秒） */
    timeoutSec?: number;
    /** 自動切歌預覽的資料（下一首）；isNextUp 時整卡展示它 */
    nextUp?: NowPlayingToastSong | null;
    /** 預覽態：下一首內容 + 接下來播放標籤 + 掛起 auto 隱藏計時 */
    isNextUp?: boolean;
    /** 描邊取 accentColor，和全屏圓環同一個顏色 */
    theme?: Theme;
    /** 點卡片做什麼；不給就還是個純展示的卡片，不吃滑鼠 */
    onActivate?: () => void;
    /** onActivate 的無障礙名字，說清楚點下去會發生什麼 */
    activateLabel?: string;
    /** 卡片位置；不給就讀設定裡存的那個（OBS 瀏覽器源讀不到主視窗的設定，由它傳進來） */
    position?: NowPlayingCardPosition | null;
};

const NowPlayingToast: React.FC<NowPlayingToastProps> = ({
    song,
    trackKey,
    isDaylight,
    mode = 'auto',
    timeoutSec = 10,
    nextUp = null,
    isNextUp = false,
    theme,
    onActivate,
    activateLabel,
    position: positionOverride,
}) => {
    const { t } = useTranslation();

    // 預覽態內容收口：isNextUp 且給了 nextUp 時整卡展示下一首，否則常規
    const shown = isNextUp && nextUp ? nextUp : song;
    const label = isNextUp ? t('ui.stageTrackPillNext') : t('ui.stageTrackPillNow');

    // The last cover URL that failed to load, so a dead one falls back to the placeholder instead
    // of a blank square. Only the latest is remembered: a URL that comes back later gets a fresh
    // attempt, which is what a transient network failure deserves.
    const [brokenCoverUrl, setBrokenCoverUrl] = useState<string | null>(null);
    const coverSrc = shown.coverUrl && shown.coverUrl !== brokenCoverUrl ? shown.coverUrl : null;

    // 正在進行的混音。開關是在 cue 到達的那一刻從 settings store 裡讀的（見 hook 裡的註釋），
    // 所以拿到非空 cue 就意味著「過渡動畫開著 + 模式是 automix」，不用再問一遍 prop。
    // 它同時參與下面的 holdOpen：混音期間卡片必須留在螢幕上，否則描邊跟著卡片一起解除安裝，
    // 而全屏圓環已經讓位了。
    const bottomBarBottomPx = usePlayerBottomBarBottomPx();
    const transitionCue = useTransitionBorderCue();

    // 可見性狀態機：never 不渲染；always 常駐；auto 換歌重新計時。
    // isNextUp（預覽下一首）掛起計時，翻回 false 後（即使 trackKey 沒變）重新計時。
    // 緊湊檔裡膠囊左端那一份用的是同一個 hook（useNowPlayingCardVisibility）。
    const isPositioning = useNowPlayingCardLayoutStore(state => state.isPositioning);
    const visible = useNowPlayingCardVisibility({
        mode,
        timeoutSec,
        trackKey,
        isNextUp,
        isMixing: transitionCue !== null,
        isPositioning,
    });
    // 視窗從緊湊檔拉寬、卡片因此重新出現時，從膠囊左端滑回來（progress-bar v3）；平時照舊從左邊滑進。
    // 起點只按視窗寬度算（膠囊居中、最寬 520），不量元素；只在掛載那一刻讀一次，之後的進場照舊。
    const [enterX, setEnterX] = useState(resolveCardEnterX);
    useEffect(() => {
        if (enterX === CARD_ENTER_X) return;
        const timer = window.setTimeout(() => setEnterX(CARD_ENTER_X), 600);
        return () => window.clearTimeout(timer);
    }, [enterX]);

    // 描邊要的是卡片的實際尺寸（內容撐出來的，沒有固定寬高），所以量一下外層容器：
    // 它是 fixed 且沒給寬度，會收縮到卡片大小，而且不會隨 trackKey 重掛。
    // 描邊本身是絕對定位、外擴一圈的兄弟節點，不參與這個尺寸。
    //
    // 卡片在場就一直量，不看那個設定：量的是提前量，描邊一到就要知道畫布多大，等 ResizeObserver
    // 回撥會晚一幀。掛個條件上去就等於把「卡片描邊」那個開關又讀了第二遍，而它已經有一個讀的
    // 地方了（useTransitionBorderCue）——同一個開關兩個讀點、兩個時機，正是這塊出過的那個 bug。
    const frameRef = useRef<HTMLDivElement | null>(null);
    const { ref: layoutRef, invalidate: invalidateLayout } = usePlayerOverlayObstacle('now-playing-card', 'now-playing');
    const setFrameRef = React.useCallback((element: HTMLDivElement | null) => {
        frameRef.current = element;
        layoutRef(element);
    }, [layoutRef]);
    const [cardSize, setCardSize] = useState({ width: 0, height: 0 });
    useEffect(() => {
        const frame = frameRef.current;
        if (!frame || typeof ResizeObserver === 'undefined') return;
        const observer = new ResizeObserver(([entry]) => {
            // contentRect 而不是 getBoundingClientRect：外層這一圈在做 x 位移動畫，
            // 後者會把 transform 算進去。
            const { width, height } = entry.contentRect;
            setCardSize(prev => (
                Math.abs(prev.width - width) < 0.5 && Math.abs(prev.height - height) < 0.5
                    ? prev
                    : { width, height }
            ));
        });
        observer.observe(frame);
        return () => observer.disconnect();
    }, [visible]);

    const position = useNowPlayingCardPosition(frameRef, cardSize, bottomBarBottomPx, visible, invalidateLayout, positionOverride);

    return (
        <>
        <AnimatePresence>
            {visible && (
                <motion.div
                    ref={setFrameRef}
                    onUpdate={invalidateLayout}
                    initial={{ opacity: 0, x: isPositioning ? 0 : enterX }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -16 }}
                    // 從膠囊左端滑回來那一下和掛件的平移同一條曲線、同一個時長（bottomDock.css 的 --dock-ease、480ms）。
                    transition={enterX === CARD_ENTER_X
                        ? { duration: 0.35, ease: 'easeOut' }
                        : { duration: 0.48, ease: [0.32, 0.72, 0, 1] }}
                    // 底邊跟右下角面板開關按鈕和中間的進度條膠囊落在同一條基線上，
                    // 由共享 MotionValue 直接驅動 bottom（預設 32，即原來的 bottom-8）。
                    style={position.style}
                    data-now-playing-card=""
                    className={`pointer-events-none fixed w-max max-w-[calc(100vw-48px)] ${isPositioning ? 'z-[65]' : 'z-40'}`}
                >
                    {/* 讓位層：960–1119 px 之間膠囊展開會碰到卡片，卡片按 <html data-capsule> 淡出（bottomDock.css）。
                        單獨一層、不歸 framer 管：framer 每幀寫的 opacity 不能再被 CSS 過渡拖慢。 */}
                    <div
                        data-card-yield={isPositioning ? 'off' : ''}
                        className="relative"
                        // 讓位的淡出帶一點位移，走完請 player.layout 量一次（CSS 過渡不觸發它自己的測量）。
                        onTransitionEnd={invalidateLayout}
                    >
                    {/* 描邊排在卡片前面：卡片自己是 relative，繪製順序上壓在描邊上頭，所以
                        描邊內側那一半被卡片背景蓋住，露在外面的是外側 + 輝光。
                        AnimatePresence 在這兒單獨開一層，混音結束時描邊自己淡出，不用等卡片；
                        Suspense 套在外面而不是裡面，否則 chunk 還沒到時它會頂掉 AnimatePresence
                        的直接子節點，退場就丟了。 */}
                    <Suspense fallback={null}>
                        <AnimatePresence>
                            {transitionCue && cardSize.width > 0 && (
                                <NowPlayingToastTransitionBorder
                                    key="transition-border"
                                    cue={transitionCue.cue}
                                    startAtMs={transitionCue.startAtMs}
                                    cardWidth={cardSize.width}
                                    cardHeight={cardSize.height}
                                    cardRadius={cardSize.height / 2}
                                    isDaylight={isDaylight}
                                    theme={theme}
                                />
                            )}
                        </AnimatePresence>
                    </Suspense>
                    {/* Toast 卡片（playing-toast 樣式）。

                        沒有 key，所以卡片在場期間不會因為換內容重掛：正在播放 → 預告下一首 →
                        那首真的播起來，是一條連續的事，中間不該滑出再滑進來。內容就地換掉，寬度
                        由 layout="size" 補間過去——短的正在播放跳到長的接下來播放，看到的是卡片
                        自己變長。進場動畫留給「卡片出現」那一次（外層 AnimatePresence 管掛載）。

                        layout="size" 只管尺寸，位移和按下意見回饋留給 initial/whileTap，不進 layout。

                        給了 onActivate 就渲染成真的 button：鍵盤和焦點環白送，而且外層那層
                        pointer-events-none 只在這一個元素上翻回來——描邊和掃光都還是不吃滑鼠的。 */}
                    <motion.button
                        onUpdate={invalidateLayout}
                        onLayoutAnimationComplete={invalidateLayout}
                        data-toast-card=""
                        type="button"
                        layout="size"
                        onClick={isPositioning ? event => event.preventDefault() : onActivate}
                        {...(isPositioning ? position.handlers : {})}
                        disabled={!onActivate && !isPositioning}
                        aria-label={isPositioning ? t('options.stageTrackPillReposition') : onActivate ? activateLabel : undefined}
                        style={isPositioning ? { touchAction: 'none', outline: '2px solid currentColor', outlineOffset: 3 } : undefined}
                        initial={{ opacity: 0, x: isPositioning ? 0 : -24 }}
                        animate={{ opacity: 1, x: 0 }}
                        whileTap={onActivate && !isPositioning ? { opacity: 0.85 } : undefined}
                        transition={{ duration: 0.35, ease: 'easeOut' }}
                        className={`relative flex min-w-[min(240px,calc(100vw-48px))] max-w-[calc(100vw-48px)] items-center gap-3 overflow-hidden rounded-full border p-2 pr-5 text-left backdrop-blur-xl shadow-lg transition-colors ${
                            isDaylight ? 'border-black/10 bg-white/35 text-zinc-900' : 'border-white/10 bg-black/35 text-white'
                        } ${isPositioning ? 'pointer-events-auto cursor-grab select-none active:cursor-grabbing' : onActivate
                            ? `pointer-events-auto cursor-pointer ${isDaylight ? 'hover:bg-white/55' : 'hover:bg-black/55'}`
                            : ''}`}
                    >
                        {/* 原來頂上有一條進場掃光；卡片改成圓頭長條（和膠囊同一種形狀，progress-bar v3）後去掉了。 */}
                        {/* 封面和文字塊也帶 layout：卡片的尺寸補間是靠 transform 做的，途中
                            沒有自己 layout 的子節點會被一起拉扁。帶上它倆，framer 會逐層把縮放
                            反解掉，封面不變形、歌名不橫向壓扁。 */}
                        <motion.div
                            layout
                            // Which of the two the frame settled on, so a test can tell "showed the
                            // cover" from "fell back" - the difference used to be invisible from
                            // the outside, which is how the blank square went unnoticed.
                            data-toast-cover={coverSrc ? 'image' : 'placeholder'}
                            className={`relative flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full ${
                                isDaylight ? 'bg-zinc-200' : 'bg-zinc-800'
                            }`}
                        >
                            {/* An <img> rather than a background-image, for the two things a
                                background cannot do: it reports failure, and the browser parses the
                                URL instead of the CSS tokenizer (an unquoted url() is voided
                                outright by a space, a bracket or the comma in a multi-value cover
                                field, and voided silently). Failure matters because a cover URL
                                here can be a revoked blob - the media cache mints object URLs and
                                takes them back on the next track - and a dead URL used to leave a
                                bare grey square, since the placeholder below only stood in when
                                there was no URL at all. */}
                            {coverSrc && (
                                <img
                                    key={coverSrc}
                                    src={coverSrc}
                                    alt=""
                                    aria-hidden
                                    decoding="async"
                                    draggable={false}
                                    onError={() => setBrokenCoverUrl(coverSrc)}
                                    className="absolute inset-0 h-full w-full object-cover"
                                />
                            )}
                            {!coverSrc && <Music size={18} className={isDaylight ? 'text-black/35' : 'text-white/35'} />}
                        </motion.div>
                        <motion.div layout className="min-w-0 max-w-[200px] flex-1">
                            {/* 正在播放 / 接下來播放：歌名上方。切歌那一刻整張卡片不重掛，所以這
                                一行是自己淡入淡出換掉的，不跟著進場動畫走。
                                高度寫死成和 leading 一樣的 10px：mode="wait" 換字的中途這一行是
                                空的，不佔住高度的話歌名會往上跳一下再落回來。 */}
                            <div
                                className={`h-[10px] text-[9px] font-semibold uppercase leading-[10px] tracking-[0.14em] select-none ${
                                    isDaylight ? 'text-black/45' : 'text-white/45'
                                }`}
                            >
                                <AnimatePresence mode="wait" initial={false}>
                                    <motion.span
                                        key={label}
                                        className="block"
                                        initial={{ opacity: 0 }}
                                        animate={{ opacity: 1 }}
                                        exit={{ opacity: 0 }}
                                        transition={{ duration: 0.18, ease: 'easeOut' }}
                                    >
                                        {label}
                                    </motion.span>
                                </AnimatePresence>
                            </div>
                            <div className="truncate text-[13px] font-bold leading-4">{shown.title}</div>
                            <div
                                className={`truncate text-[11px] font-medium leading-[14px] ${
                                    isDaylight ? 'text-black/55' : 'text-white/50'
                                }`}
                            >
                                {shown.artist || t('player.unknownArtist')}
                            </div>
                        </motion.div>
                    </motion.button>
                    </div>
                </motion.div>
            )}
        </AnimatePresence>
        {isPositioning && <NowPlayingCardPositioner isDaylight={isDaylight} onSave={position.save} onCancel={position.cancel} onReset={position.reset} />}
        </>
    );
};

export default NowPlayingToast;
