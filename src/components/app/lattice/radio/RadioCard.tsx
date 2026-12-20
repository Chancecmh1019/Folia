import { lazy, memo, Suspense, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { motion, useAnimate, useTransform, type MotionValue, type TargetAndTransition } from 'framer-motion';
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { WallTitle } from '../../../wall/WallTitle';
import { useWallPosterArtwork } from '../../../wall/useWallPosterArtwork';
import { isWallDoubleClickOn, noteWallPress } from '../../../wall/wallDoubleClick';
import type { LatticeSongTile } from '../latticeModel';
import LatticePlaybackControls from '../LatticePlaybackControls';
import LatticeQuickActions from '../LatticeQuickActions';
import { useLatticeChromeDisclosure } from '../useLatticeChromeDisclosure';
import { useLatticeExpansionSettled } from '../useLatticeExpansionSettled';
import { prewarmLatticeLyrics } from '../lyrics/prewarmLatticeLyrics';
import { useRadioCoverTint } from './useRadioCoverTint';
import { useRadioCardTilt } from './useRadioCardTilt';
import { radioCardRect, radioRedactionWidths, radioStationDrop, type RadioCardRole, type RadioMetrics } from './radioWallModel';
import { RADIO_NOW_ATTR } from './useRadioWallHandoff';

// src/components/app/lattice/radio/RadioCard.tsx
// 電臺牆的一張卡。兩面：正面是封面（與佇列牆的海報同一套樣式，正在播放的那張在正中時帶歌詞和播放控制條），背面是
// 隔著稜紋玻璃的模糊封面加兩道打碼條（曲名、歌手按字數）。還沒輪到的卡背面朝上；輪到它時翻開，之後一直是正面。
// 離開這一行時翻回背面、淡出（翻牌銷燬）。
// 卡在哪由電臺牆的「軌道」決定（rail：一個 MotionValue，切歌、拖動瀏覽、鬆手吸附都只是讓它挪動）：卡的位置、大小、
// 傾斜都從「自己在軌道上的格（position）減去軌道當前位置」算出來，逐幀跟著走，不經過 React。
// 已經揭開的卡升為正在播放時（點了一張聽過的，或者往回點過之後再往前走）也翻一次牌（半圈），從右邊來的往左翻、
// 從左邊來的往右翻；從左邊補回來的卡背面朝上進來，落位時翻開。

const LatticeLyrics = lazy(() => import('../lyrics/LatticeLyrics'));

/**
 * 卡怎麼進來（只在掛上時讀）：opening 是開啟電臺牆時整圈一張張浮上來；deal 是之後新補的卡，隨軌道從弧上更外面
 * 滑進來、淡入；appear 是一直在這一行裡、只是先前在視窗外沒掛的卡（瀏覽時走進視窗），直接出現。
 */
export type RadioCardEntry =
    | { kind: 'opening'; delay: number }
    | { kind: 'deal' }
    | { kind: 'appear' };

type RadioCardProps = {
    tile: LatticeSongTile;
    role: RadioCardRole;
    /** 相對正在播放那張的位置（負數是聽過的）。 */
    offset: number;
    /** 在軌道上的格：卡此刻的位置 = radioCardRect(position - rail)。 */
    position: number;
    /** 瀏覽停下後這張卡離畫面正中幾格（整數）；0 是正中那張。 */
    slot: number;
    rail: MotionValue<number>;
    metrics: RadioMetrics;
    /** 正面朝上（正在播放、聽過的，或者這次開啟以來播過的）。 */
    revealed: boolean;
    /** 只在掛上時讀。 */
    entry: RadioCardEntry;
    /** 軌道停穩了（不在切歌滑動、拖動、吸附途中）：正中那張的歌詞等它停穩再掛。 */
    resting: boolean;
    /** 開啟電臺牆時那一波還沒跑完：歌詞場景和背面取色都等它跑完再起，不和進場動畫搶幀。 */
    entering: boolean;
    /** 正在拖動瀏覽：卡的傾斜按壓收回去。 */
    dragging: boolean;
    pixelRatio: number;
    reducedMotion: boolean;
    /** 播放這一首（私人 FM 裡仍在電臺裡播放）。 */
    onPlay: (tile: LatticeSongTile) => void;
    /** 雙擊正中這張：播放它；正在播放的那張暫停著就繼續，從不暫停。 */
    onPlayFromWall: (tile: LatticeSongTile) => void;
    onTogglePlayback: () => void;
    onSeek: (time: number) => void;
    onOpenPlayer: () => void;
    /** 單擊（或回車）一張不在正中的卡：把它帶到正中（只是瀏覽，不播放；正在播放那張就是回到它）。 */
    onBrowse: (offset: number) => void;
};

const FLIP_TRANSITION = { duration: 0.55, ease: [0.4, 0, 0.2, 1] as const };
/** 揭開到翻面之間留給背面打碼條動畫的時間：條滑開、字顯出來播完了，卡才翻到正面。 */
const BACK_REVEAL_MS = 950;
/** 翻面本身的時長：翻完背面就看不見了，背面的對焦層隨之卸掉。 */
const FLIP_MS = FLIP_TRANSITION.duration * 1000;
const DEAL_SPRING = { type: 'spring' as const, stiffness: 240, damping: 30, mass: 0.9 };
const PERSPECTIVE_PX = 1400;
/** 傾斜按壓用的透視：比翻牌近一些，壓下去才看得出來。 */
const TILT_PERSPECTIVE_PX = 900;

// 取色之前、取不到時的底色：按歌曲 id 算一個色相（與佇列牆海報沒有封面時同一個演算法）。
const fallbackTint = (id: string) => {
    let sum = 0;
    for (let index = 0; index < id.length; index += 1) sum += id.charCodeAt(index);
    const hue = sum % 360;
    return `hsl(${hue} 52% 40%)`;
};

/**
 * 正中正在播放那張的標題：電臺牆把它排成一行 22px（RadioWall.css，和歌詞出來後的那一行一樣），和海報牆展開海報
 * 的大標題不是一種排版，按自己的形狀擬合、自己存快取（WallTitle 的 variant / maxLines），兩面牆不互相串。
 */
const EXPANDED_TITLE = { variant: 'radio', maxLines: 1 } as const;

function RadioCard({
    tile,
    role,
    offset,
    position,
    slot,
    rail,
    metrics,
    revealed,
    entry,
    resting,
    entering,
    dragging,
    pixelRatio,
    reducedMotion,
    onPlay,
    onPlayFromWall,
    onTogglePlayback,
    onSeek,
    onOpenPlayer,
    onBrowse,
}: RadioCardProps) {
    const { t } = useTranslation();
    const isNow = role === 'now';
    const focused = slot === 0;
    // 正在播放、而且在畫面正中：帶歌詞和控制條的那種大卡。被瀏覽到一邊時只是一張普通的封面卡。
    const expanded = isNow && focused;
    const chrome = useLatticeChromeDisclosure(expanded);
    // 卡的位置逐幀從軌道算出來（useTransform 每次渲染都換上新的 position / metrics）。
    const place = (at: number) => radioCardRect(position - at, metrics);
    const x = useTransform(rail, value => place(value).x);
    const y = useTransform(rail, value => place(value).y);
    const width = useTransform(rail, value => place(value).width);
    const height = useTransform(rail, value => place(value).height);
    const rotate = useTransform(rail, value => place(value).rotate);
    // 臺線（這張卡垂到電臺帶上的那根線和末端的點）：長度逐幀從軌道算，端點始終落在電臺帶上；短到幾畫素以下就淡掉
    // （卡滑到正中、下沿越過電臺帶時）。只動 transform 和 opacity。
    const stationDrop = useTransform(rail, value => radioStationDrop(place(value), metrics));
    const stationOpacity = useTransform(stationDrop, drop => Math.min(1, drop / 6));
    // 停穩之後這張卡的外框：封面按它要清晰度，標題按它排版。
    const rest = radioCardRect(slot, metrics);
    // 已經正面朝上的卡升為正在播放時翻半圈：外面單獨一層（lattice-radio-card-spin）先轉到側立（±90°），
    // 再從另一側的側立轉回 0°。看著是翻了 180°，停下時仍是封面朝外，兩面不用交換。從右邊來的往左翻，從左邊來的
    // 往右翻。角色的變化按渲染時記（React 的「隨 props 調整 state」寫法）；還沒揭開的卡升上來時走下面那次揭開
    // （180° → 0°），不另翻。
    const [spin, setSpin] = useState<{ count: number; direction: 1 | -1 }>({ count: 0, direction: 1 });
    const [shown, setShown] = useState({ role, revealed });
    // 揭開分兩步：revealed 變 true 後先留在背面，讓塗黑條滑開、字顯出來（背面動畫播完），
    // 卡才翻到正面；翻過去之後封面再從模糊對焦到清晰。reduced-motion 或卡本來就正面朝上
    // （played → now 的半圈翻不經過背面）時直接翻，不等。
    // 揭開的階段：back = 留在背面跑顯字與對焦；flip = 正在翻面；done = 落定（背面的對焦層卸掉）。
    const [revealStage, setRevealStage] = useState<'back' | 'flip' | 'done'>(revealed ? 'done' : 'back');
    if (shown.role !== role || shown.revealed !== revealed) {
        setShown({ role, revealed });
        if (revealed && !shown.revealed && !reducedMotion) {
            // 從蓋著到揭開：先在背面跑塗黑條動畫，播完才放行翻面。
            setRevealStage('back');
        }
        if (role === 'now' && shown.role !== 'now' && shown.revealed) {
            setSpin(value => ({ count: value.count + 1, direction: shown.role === 'played' ? 1 : -1 }));
        }
    }
    useEffect(() => {
        if (!revealed || revealStage === 'done') return;
        // 減弱動效下直接落定：之後再關掉減弱動效，已揭開的卡也不會翻回背面重來一遍。
        const delay = reducedMotion ? 0 : revealStage === 'back' ? BACK_REVEAL_MS : FLIP_MS;
        const timer = setTimeout(() => setRevealStage(revealStage === 'back' && !reducedMotion ? 'flip' : 'done'), delay);
        return () => clearTimeout(timer);
    }, [reducedMotion, revealStage, revealed]);
    const flipReady = revealStage !== 'back' || reducedMotion;
    // 已經正面朝上的卡升為正在播放時翻半圈（不經過背面），放行條件直接滿足。
    const flipAngle = revealed && flipReady ? 0 : 180;
    const [spinScope, animateSpin] = useAnimate<HTMLDivElement>();
    useEffect(() => {
        if (spin.count === 0 || reducedMotion) return;
        const element = spinScope.current;
        const edge = 90 * spin.direction;
        const run = { stopped: false, current: animateSpin(element, { rotateY: edge }, { duration: 0.26, ease: 'easeIn' }) };
        void run.current.then(() => {
            if (run.stopped) return;
            run.current = animateSpin(element, { rotateY: [-edge, 0] }, { duration: 0.3, ease: 'easeOut' });
        });
        // 翻到一半被打斷（又換了一首、卡被卸下）：停下並擺正，不讓卡停在側立看不見的角度。
        return () => {
            run.stopped = true;
            run.current.stop();
            element.style.transform = '';
        };
    }, [animateSpin, reducedMotion, spin, spinScope]);
    // Metro 式的傾斜按壓：指標所在的那一點往裡壓。正中那張大卡上有歌詞和控制條，壓得淺一些。
    const tilt = useRadioCardTilt({
        maxDeg: expanded ? 2.5 : 7,
        hoverScale: expanded ? 0.995 : 0.98,
        pressScale: expanded ? 0.99 : 0.97,
        disabled: reducedMotion,
    });
    // 一開始拖動瀏覽，指標就不歸這張卡了：按下去的傾斜收回來。
    const releaseTilt = tilt.handlers.onPointerLeave;
    useEffect(() => {
        if (dragging) releaseTilt();
    }, [dragging, releaseTilt]);
    // 從左邊補回來的卡（往回退時）背面朝上進場，落位時翻開；只在掛上時讀。
    const entersFaceDown = !reducedMotion && entry.kind === 'deal' && offset < 0 && revealed;
    // 歌詞是按卡的大小排版的 Pixi 場景：等開啟時的浮入結束、軌道也停穩了再掛，不在卡變大的每一幀重排。
    const [settled, onAnimationComplete] = useLatticeExpansionSettled(expanded, reducedMotion);
    // 卡長大不再是這張卡自己的動畫（是軌道在動）：軌道從動到停的那一刻也算長完。只認「動 → 停」，開啟時軌道本來
    // 就是停著的，那時仍等浮入動畫結束。
    // 開啟時那一波跑完之前也算沒停穩：歌詞場景（WebGL、著色器、量字）留到它之後再掛。
    const rests = resting && !entering;
    const restedRef = useRef(rests);
    useEffect(() => {
        if (rests && !restedRef.current) onAnimationComplete();
        restedRef.current = rests;
    }, [onAnimationComplete, rests]);
    const showsLyrics = expanded && settled && rests && !dragging;
    const coverUrl = useWallPosterArtwork(tile.coverUrl, Math.max(rest.width, rest.height) * pixelRatio);
    // 背面：取樣回來之前是中性色，回來後顏色過渡過去，不硬切；取不到時退回按 id 算的顏色、沒有模糊封面。
    const cover = useRadioCoverTint(tile.coverUrl, { deferred: entering });
    const tint = cover.settled ? cover.color ?? fallbackTint(tile.id) : null;
    const redaction = radioRedactionWidths(tile.title, tile.artist);

    // 進場、離場只動這一層（位置在外層，由軌道管）。
    const poseInitial: TargetAndTransition | false = reducedMotion
        ? false
        : entry.kind === 'opening'
            ? { y: 48, opacity: 0, scale: 0.92 }
            : entry.kind === 'deal' ? { opacity: 0 } : false;
    const poseExit: TargetAndTransition = reducedMotion
        ? { opacity: 0, transition: { duration: 0 } }
        : {
            rotateY: offset < 0 ? -180 : 180,
            scale: 0.82,
            opacity: [1, 1, 0],
            transition: { duration: 0.5, ease: [0.4, 0, 0.2, 1], opacity: { duration: 0.5, times: [0, 0.6, 1] } },
        };
    const poseTransition = reducedMotion
        ? { duration: 0 }
        : {
            ...DEAL_SPRING,
            delay: entry.kind === 'opening' ? entry.delay : 0,
            opacity: { duration: 0.28, delay: entry.kind === 'opening' ? entry.delay : 0 },
        };

    // 和佇列牆的海報一樣（LatticePoster 的 handleClick / handleDoubleClick，wallDoubleClick 的判定）：單擊只把卡
    // 帶到正中，雙擊才播放，而且兩下都要點在同一張卡上。雙擊的第一下點在不在正中的卡上時只記一個空記號：這一下把卡
    // 帶到正中，這次雙擊不播放（第二下多半落在滑過來的別的卡上，也不播放）；在正中的卡上雙擊才播放。
    const pressKey = `lattice-radio:${tile.id}`;
    const handleClick = (event: MouseEvent<HTMLElement>) => {
        const onControl = event.target instanceof Element && Boolean(event.target.closest('button, input'));
        noteWallPress(event, onControl || !focused ? '' : pressKey);
        if (onControl) return;
        // 連擊的後幾下落在了別的卡上（第一下讓這一行滑動了）：不算點這張，不把這一行又帶走。
        if (event.detail > 1 && !isWallDoubleClickOn(pressKey)) return;
        if (expanded) chrome.toggleTouch();
        else if (!focused) onBrowse(offset);
        // 讀屏器、語音控制的「啟用」不是指標點下去的（detail 為 0），沒有雙擊可用：正中這張就當回車，播放它。
        else if (event.detail === 0) onPlay(tile);
    };
    const handleDoubleClick = (event: MouseEvent<HTMLElement>) => {
        if (event.target instanceof Element && event.target.closest('button, input')) return;
        // 記號可能是早先在正中時留下的（之後點了空白處、或兩下之間切了歌把它挪走）：此刻也得在正中。
        if (focused && isWallDoubleClickOn(pressKey)) onPlayFromWall(tile);
    };
    const handleKeyDown = (event: KeyboardEvent<HTMLElement>) => {
        if (event.target !== event.currentTarget || event.repeat) return;
        // 卡只用回車（和佇列牆的海報一樣：第一下帶到正中，第二下播放這一首 / 暫停繼續正在播放的）。空格留給全域性的
        // 播放 / 暫停：點過一張卡之後焦點停在卡上，卡要是把空格吃掉，空格就暫停不了了。
        if (event.key === 'Enter') {
            event.preventDefault();
            event.stopPropagation();
            if (expanded) onTogglePlayback();
            else if (focused) onPlay(tile);
            else onBrowse(offset);
        }
    };

    const label = revealed
        ? `${tile.title} · ${tile.artist}`
        : t('home.latticeRadioHidden');

    return (
        <motion.div
            className={`lattice-radio-card ${isNow ? 'is-now' : `is-${role}`} ${revealed ? 'is-revealed' : ''} ${focused ? 'is-focused' : ''}`}
            data-radio-card={offset}
            {...(isNow ? { [RADIO_NOW_ATTR]: '' } : {})}
            style={{ x, y, width, height, rotate, zIndex: 20 - Math.min(19, Math.abs(slot) * 4) }}
            onClick={handleClick}
            onDoubleClick={handleDoubleClick}
            onKeyDown={handleKeyDown}
            onPointerEnter={(event: PointerEvent<HTMLElement>) => { if (expanded) prewarmLatticeLyrics(); chrome.onPointerEnter(event); }}
            onPointerLeave={() => { chrome.onPointerLeave(); tilt.handlers.onPointerLeave(); }}
            onPointerDownCapture={chrome.onPointerDownCapture}
            onPointerMove={tilt.handlers.onPointerMove}
            onPointerDown={tilt.handlers.onPointerDown}
            onPointerUp={tilt.handlers.onPointerUp}
            onPointerCancel={tilt.handlers.onPointerCancel}
            onFocusCapture={chrome.onFocusCapture}
            onBlurCapture={chrome.onBlurCapture}
            role={expanded ? 'group' : 'button'}
            tabIndex={0}
            aria-label={label}
        >
            <motion.div
                className="lattice-radio-card-pose"
                initial={poseInitial}
                animate={{ y: 0, opacity: 1, scale: 1, rotateY: 0 }}
                exit={poseExit}
                transition={poseTransition}
                style={{ transformPerspective: PERSPECTIVE_PX }}
                onAnimationComplete={onAnimationComplete}
            >
                <motion.div className="lattice-radio-card-tilt" style={{ ...tilt.style, transformPerspective: TILT_PERSPECTIVE_PX }}>
                    <div ref={spinScope} className="lattice-radio-card-spin">
                        <motion.div
                            className="lattice-radio-card-inner"
                            initial={entersFaceDown ? { rotateY: flipAngle + 180 } : false}
                            animate={{ rotateY: flipAngle }}
                            transition={reducedMotion ? { duration: 0 } : FLIP_TRANSITION}
                        >
                            <article
                                ref={chrome.articleRef}
                                className={`lattice-poster lattice-radio-face is-front ${isNow ? 'is-current' : ''} ${expanded ? 'is-expanded' : ''}`}
                                style={{ backgroundImage: coverUrl ? `url("${coverUrl}")` : undefined }}
                                aria-hidden={!revealed}
                            >
                                {/* 揭開那一下：封面疊一層高斯模糊、略放大的自己，落定後對焦到清晰。
                                    只在揭開（背面 → 正面）時跑這一次；reduced-motion 下不疊。 */}
                                {revealed && revealStage === 'flip' && !reducedMotion && coverUrl && (
                                    <span
                                        key={`focus-${tile.id}`}
                                        className="lattice-radio-focus"
                                        style={{ backgroundImage: `url("${coverUrl}")` }}
                                        aria-hidden
                                    />
                                )}
                                <span className="lattice-poster-shade" />
                                <span className="lattice-poster-lights-out" />
                                <span className="lattice-poster-tint" />
                                {revealed && <LatticeQuickActions tile={tile} width={rest.width} expanded={expanded} />}
                                {showsLyrics ? (
                                    <Suspense fallback={<span className="lattice-poster-copy"><WallTitle title={tile.title} expanded targetPosterWidth={rest.width} {...EXPANDED_TITLE} /><small>{tile.artist}</small></span>}>
                                        <LatticeLyrics key={tile.id} tile={tile} reducedMotion={reducedMotion} />
                                    </Suspense>
                                ) : (
                                    <span className="lattice-poster-copy">
                                        <WallTitle title={tile.title} expanded={expanded} targetPosterWidth={rest.width} {...(expanded ? EXPANDED_TITLE : {})} />
                                        <small>{tile.artist}</small>
                                    </span>
                                )}
                                {focused && !isNow && revealed && (
                                    // 瀏覽到正中的別的歌：右下角一枚播放按鈕，點一下就播放（和佇列牆展開海報上的播放鍵對應）；
                                    // 雙擊整張卡、按回車也播放。
                                    <button type="button" className="lattice-radio-play-hint" aria-label={t('player.play')}
                                        title={t('player.play')} onClick={event => { if (event.detail < 2) onPlay(tile); }}><Play /></button>
                                )}
                                {expanded && (
                                    <div className="lattice-poster-controls">
                                        <LatticePlaybackControls
                                            revealed={chrome.revealed}
                                            tile={tile}
                                            onPlay={onPlay}
                                            onTogglePlayback={onTogglePlayback}
                                            onSeek={onSeek}
                                            onOpenPlayer={onOpenPlayer}
                                        />
                                    </div>
                                )}
                            </article>
                            <div
                                className={`lattice-radio-face is-back ${tint ? 'is-tinted' : ''}`}
                                style={{
                                    ...(tint ? { '--lattice-radio-tint': tint } : {}),
                                    ...(cover.veil ? { '--lattice-radio-veil': `url("${cover.veil}")` } : {}),
                                } as CSSProperties}
                                aria-hidden
                            >
                                {cover.veil && <span className="lattice-radio-veil" />}
                                {/* 揭開那一下，真封面在模糊封面上淡入：隔著稜紋玻璃慢慢看清的是真正的封面
                                    內容，不是一團顏色。翻到正面時已經清晰，正面的對焦層只收尾。
                                    只走 opacity，不掛濾鏡（卡逐幀變尺寸，濾鏡每幀都要重算）。 */}
                                {revealed && !reducedMotion && coverUrl && (
                                    <span
                                        key={`unveil-${tile.id}`}
                                        className="lattice-radio-unveil"
                                        style={{ backgroundImage: `url("${coverUrl}")` }}
                                        aria-hidden
                                    />
                                )}
                                <span className="lattice-radio-reeds" />
                                <span className="lattice-radio-redaction">
                                    {/* 每條：塗黑條壓在字上。揭開（.is-revealed）時條朝右滑走、字從左顯出來。 */}
                                    <i className="lattice-radio-redaction-line" style={{ width: `${redaction.title}%` }}>
                                        <b className="lattice-radio-redaction-text">{tile.title}</b>
                                        <b className="lattice-radio-redaction-bar" />
                                    </i>
                                    <i className="lattice-radio-redaction-line" style={{ width: `${redaction.artist}%` }}>
                                        <b className="lattice-radio-redaction-text">{tile.artist}</b>
                                        <b className="lattice-radio-redaction-bar" />
                                    </i>
                                </span>
                            </div>
                        </motion.div>
                    </div>
                </motion.div>
                {/* 四角的對位標記（代替卡面的髮絲線外框），在傾斜層外面：按下時卡往裡壓，框不動。 */}
                <span className="lattice-radio-card-marks" aria-hidden />
                <motion.span className="lattice-radio-station" style={{ opacity: stationOpacity }} aria-hidden>
                    <motion.i className="lattice-radio-station-line" style={{ scaleY: stationDrop }} />
                    <motion.i className="lattice-radio-station-dot" style={{ y: stationDrop }} />
                </motion.span>
            </motion.div>
        </motion.div>
    );
}

// 每次渲染 RadioWall 都重算磁貼（佇列、當前曲目一變就是新物件），按值比，不按物件比；entry 只在掛上時讀。
const sameProps = (previous: RadioCardProps, next: RadioCardProps) => {
    for (const key of Object.keys(next) as (keyof RadioCardProps)[]) {
        if (key === 'tile' || key === 'entry') continue;
        if (!Object.is(previous[key], next[key])) return false;
    }
    const tileA = previous.tile;
    const tileB = next.tile;
    return tileA.id === tileB.id && tileA.song === tileB.song && tileA.title === tileB.title
        && tileA.artist === tileB.artist && tileA.coverUrl === tileB.coverUrl && tileA.section === tileB.section;
};

export default memo(RadioCard, sameProps);
