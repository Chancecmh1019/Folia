import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Check, Smartphone, User } from 'lucide-react';
import type { OnlineProviderId, ProviderUser } from '../../../types/onlineMusic';
import { settingsTokens, useSettingsKitTheme } from '../../modal/settings/kit/kitTheme';
import { AccountPicture, PlatformMark, platformMarkOf } from '../PlatformMark';
import { loginDoneFrame, type LoginDoneFrame } from './loginDoneFrame';
import { platformShades } from './platformShades';

// src/components/login/done/LoginDone.tsx
// 登入成功的動畫畫出來的三樣：那一塊畫裡的一層（顏色長滿它，手機，人，圈和弧），鋪滿視窗的那一面
// 顏色（頭像、兩行字、水印、圈和對勾），和飛向切換器的頭像。每一幀畫什麼不在這裡定：一個 rAF 迴圈
// 拿「離掃碼、確認、讀到賬號各過了多久」去問 loginDoneFrame，把回來的數寫到這些元素的 style 上
// （不經 React 的 state，一幀不重畫一次元件）。動效關著的時候這三樣都不掛。

/** 畫的人要寫 style 的那些元素，按名字記著。 */
export type LoginDoneParts = Record<string, HTMLElement | SVGElement | null>;

const TILE = 200;
const PICTURE = 88;
/** 切換器上頭像的大小：飛過去的頭像縮到這麼大。 */
const PILL_PICTURE = 40;
const mix = (a: number, b: number, k: number): number => a + (b - a) * k;

type Geometry = {
    /** 視窗的大小，和那一塊畫的中心在窗口裡的位置。 */
    width: number; height: number; x: number; y: number;
    /** 飛的那一段：頭像在螢幕上從哪到哪。切換器不在螢幕上、或者它畫的是別的平臺，就是 null，頭像不飛。 */
    flight: { fromX: number; fromY: number; toX: number; toY: number } | null;
};

/**
 * 頭像要飛去的地方：切換器上畫頭像的那一格，只在它畫的就是這個平臺的時候（它在 data-login-pill 上寫著自己
 * 畫的是誰）。登入了卻沒有切過去（切換被拒了），切換器上還是原來那個平臺的賬號：沒有地方可去。
 */
export const loginDonePill = (providerId: OnlineProviderId): HTMLElement | null => {
    const pill = document.querySelector<HTMLElement>('[data-login-pill]');
    return pill?.dataset.loginPill === providerId ? pill : null;
};

const style = (parts: LoginDoneParts, name: string, values: Record<string, string | number>): void => {
    const element = parts[name];
    if (element) Object.assign(element.style, values);
};

/** 把一幀寫到元素上。 */
const paint = (parts: LoginDoneParts, frame: LoginDoneFrame, at: Geometry | null): void => {
    // 那一塊畫裡。
    const grown = TILE / 2 * frame.cover;
    style(parts, 'source', { opacity: frame.source });
    style(parts, 'colour', { clipPath: `inset(${TILE / 2 - grown}px round ${mix(grown, 12, frame.cover)}px)` });
    style(parts, 'tile', { background: frame.cover >= 1 ? 'var(--login-pc)' : '', borderRadius: frame.gather > 0 ? `${mix(12, TILE / 2, frame.gather)}px` : '' });
    style(parts, 'disc', { opacity: frame.disc, transform: `scale(${mix(0.8, 1, frame.disc)})` });
    style(parts, 'phone', { opacity: frame.phone, transform: `scale(${mix(0.86, 1, frame.phone)})` });
    style(parts, 'person', { opacity: frame.person, transform: `scale(${mix(0.86, 1, frame.person)})` });
    frame.rings.forEach((ring, index) => {
        parts[`ring${index}`]?.setAttribute('r', String(mix(44, 94, ring.at)));
        style(parts, `ring${index}`, { opacity: ring.opacity });
    });
    style(parts, 'arc', { opacity: frame.arc.opacity, transform: `rotate(${frame.arc.turn}deg)` });

    // 鋪滿視窗的那一面。
    const flooding = frame.front !== null && at !== null;
    style(parts, 'flood', { visibility: flooding ? 'visible' : 'hidden' });
    if (!flooding || frame.front === null || !at) return;
    const reach = Math.hypot(Math.max(at.x, at.width - at.x), Math.max(at.y, at.height - at.y)) + 8;
    const radius = mix(TILE / 2, reach, frame.front);
    const centre = `circle at ${at.x}px ${at.y}px`;
    const mask = frame.front < 1 ? `radial-gradient(${centre}, #000 ${radius - 3}px, transparent ${radius}px)` : '';
    style(parts, 'surface', { maskImage: mask, webkitMaskImage: mask });
    style(parts, 'light', {
        opacity: frame.front < 1 ? 1 : 0,
        background: `radial-gradient(${centre}, transparent ${radius - 30}px, rgba(255, 255, 255, ${frame.light}) ${radius - 11}px, transparent ${radius - 1}px)`,
    });
    const { picture } = frame;
    // 飛向切換器的頭像：量到了那一段路才飛。切換器不在螢幕上就不飛，窗口裡的那一個留著，跟視窗一起淡出。
    const path = at.flight;
    const flying = frame.flight !== null && path !== null;
    style(parts, 'picture', {
        opacity: flying ? 0 : picture.opacity,
        transform: `translateY(${(at.y - at.height / 2) * picture.lift}px) scale(${picture.scale})`,
        boxShadow: `0 0 0 3px #fff, 0 ${mix(30, 14, picture.settle)}px ${mix(56, 30, picture.settle)}px -8px rgba(0, 0, 0, ${mix(0.2, 0.4, picture.settle)})`,
    });
    style(parts, 'ping', { opacity: frame.ping.opacity, transform: `scale(${frame.ping.scale})` });
    style(parts, 'tick', { opacity: frame.tick * frame.words, transform: `scale(${mix(0.5, 1, frame.tick)})` });
    style(parts, 'line1', { opacity: frame.line1 * frame.words, transform: `translateY(${10 * (1 - frame.line1)}px)` });
    style(parts, 'line2', { opacity: frame.line2 * frame.words, transform: `translateY(${12 * (1 - frame.line2)}px)` });
    style(parts, 'watermark', {
        opacity: frame.watermark.opacity * frame.words,
        transform: `translateX(${30 * frame.watermark.drift}px) scale(${mix(1, 1.08, frame.watermark.drift)})`,
    });

    style(parts, 'flight', { visibility: flying ? 'visible' : 'hidden' });
    if (!frame.flight || !path) return;
    style(parts, 'flight', {
        opacity: frame.flight.opacity,
        transform: `translate(${mix(path.fromX, path.toX, frame.flight.across)}px, ${mix(path.fromY, path.toY, frame.flight.down)}px) scale(${mix(1, PILL_PICTURE / PICTURE, frame.flight.across)})`,
    });
    style(parts, 'flightRing', { boxShadow: `0 0 0 3px rgba(255, 255, 255, ${frame.flight.ring}), 0 14px 30px -8px rgba(0, 0, 0, ${0.4 * frame.flight.ring})` });
    style(parts, 'flightMark', { opacity: frame.flight.mark });
};

/** 螢幕上一個元素的框；沒有這個元素、或者它沒有大小（沒畫出來）是 null。 */
const boxOf = (element: Element | null | undefined): DOMRect | null => {
    const box = element?.getBoundingClientRect();
    return box && box.width > 0 && box.height > 0 ? box : null;
};

/**
 * 放動畫：`playing` 的時候每一幀問一次 loginDoneFrame 並畫出來。三個時刻從 `scanned`、`confirmed`、`read`
 * 第一次變成 true 的那一刻記起。動畫說視窗該走了調 `onLeave`，放完了調 `onEnd`。`providerId` 是登入的
 * 那個平臺：頭像只飛向畫著它的切換器。回的 `parts` 交給下面三個部件，它們把自己的元素記進去。
 */
export const useLoginDone = ({ playing, providerId, scanned, confirmed, read, onLeave, onEnd }: {
    playing: boolean;
    providerId: OnlineProviderId | null;
    scanned: boolean;
    confirmed: boolean;
    read: boolean;
    onLeave: () => void;
    onEnd: () => void;
}): React.RefObject<LoginDoneParts> => {
    const parts = useRef<LoginDoneParts>({});
    const moments = useRef<{ scan: number | null; confirm: number | null; read: number | null }>({ scan: null, confirm: null, read: null });
    const ends = useRef({ onLeave, onEnd, providerId });
    ends.current = { onLeave, onEnd, providerId };

    useLayoutEffect(() => {
        const now = performance.now();
        const at = moments.current;
        if (!playing) {
            moments.current = { scan: null, confirm: null, read: null };
            return;
        }
        if (scanned && at.scan === null) at.scan = now;
        if ((confirmed || read) && at.confirm === null) at.confirm = now;
        if (read && at.read === null) at.read = now;
    }, [playing, scanned, confirmed, read]);

    useEffect(() => {
        if (!playing) return undefined;
        let request = 0;
        let geometry: Geometry | null = null;
        let left = false;
        const step = (now: number): void => {
            const at = moments.current;
            const since = (moment: number | null) => (moment === null ? null : Math.max(0, now - moment));
            const frame = loginDoneFrame({ scan: since(at.scan), confirm: since(at.confirm), read: since(at.read) }, now);
            const { tile, flood, picture } = parts.current;
            // 顏色離開那一塊畫的那一刻量一次：視窗多大，那一塊畫的中心在哪。
            if (frame.front !== null && !geometry) {
                const frameBox = boxOf(flood);
                const tileBox = boxOf(tile);
                if (frameBox && tileBox) {
                    geometry = { width: frameBox.width, height: frameBox.height, x: tileBox.left + tileBox.width / 2 - frameBox.left, y: tileBox.top + tileBox.height / 2 - frameBox.top, flight: null };
                }
            }
            // 視窗要走的那一刻、它還沒有放大之前量一次：頭像在哪，切換器在哪。然後讓視窗走。
            if (frame.leaving && !left) {
                left = true;
                const from = boxOf(picture);
                const to = boxOf(ends.current.providerId ? loginDonePill(ends.current.providerId) : null);
                if (geometry && from && to) {
                    geometry.flight = { fromX: from.left, fromY: from.top, toX: to.left + to.width / 2 - PICTURE / 2, toY: to.top + to.height / 2 - PICTURE / 2 };
                }
                ends.current.onLeave();
            }
            paint(parts.current, frame, geometry);
            if (frame.ended) {
                ends.current.onEnd();
                return;
            }
            request = requestAnimationFrame(step);
        };
        request = requestAnimationFrame(step);
        return () => {
            cancelAnimationFrame(request);
            // 那一塊畫是視窗自己的，動畫只是借它：還回去時把寫在它上面的顏色和圓角拿掉。
            style(parts.current, 'tile', { background: '', borderRadius: '' });
        };
    }, [playing]);

    return parts;
};

const keep = (parts: React.RefObject<LoginDoneParts>, name: string) => (element: HTMLElement | SVGElement | null): void => {
    parts.current[name] = element;
};

type TileLayerProps = {
    parts: React.RefObject<LoginDoneParts>;
    /** 這一面顏色（platformShades 的 surface）。 */
    surface: string;
    /** 顏色長出來之前那一塊畫裡的東西：二維碼，或者瀏覽器的小畫。 */
    source: React.ReactNode;
    /** 底下是二維碼：它有一張白底，和它一起淡掉。 */
    onPaper: boolean;
};

/** 那一塊畫裡的一層。顏色和視窗上鋪的那一面是同一幅畫的同一處，所以顏色離開這一塊時什麼都不跳。 */
export const LoginDoneTile: React.FC<TileLayerProps> = ({ parts, surface, source, onPaper }) => {
    const root = useRef<HTMLDivElement>(null);
    // 這一塊畫在窗口裡的位置，量出來給那一面顏色對齊用。
    useLayoutEffect(() => {
        const layer = root.current;
        const frame = boxOf(parts.current.flood);
        const box = boxOf(layer);
        if (!layer || !frame || !box) return;
        layer.style.setProperty('--login-done-size', `${frame.width}px ${frame.height}px`);
        layer.style.setProperty('--login-done-at', `${frame.left - box.left}px ${frame.top - box.top}px`);
    }, [parts]);

    return (
        <div ref={root} className="absolute inset-0 text-[color:var(--login-on-pc)]">
            <div ref={keep(parts, 'source')} className="absolute inset-0">
                {onPaper && <i className="absolute inset-0 bg-white" />}
                <div className="absolute inset-0 grid place-items-center">{source}</div>
            </div>
            <i
                ref={keep(parts, 'colour')}
                className="absolute inset-0"
                style={{ background: surface, backgroundRepeat: 'no-repeat', backgroundSize: 'var(--login-done-size, 100% 100%)', backgroundPosition: 'var(--login-done-at, 0 0)', clipPath: `inset(${TILE / 2}px)` }}
            />
            <svg className="absolute inset-0" width={TILE} height={TILE} viewBox={`0 0 ${TILE} ${TILE}`} fill="none" stroke="currentColor">
                <circle ref={keep(parts, 'ring0')} cx="100" cy="100" r="44" strokeWidth="1.25" style={{ opacity: 0 }} />
                <circle ref={keep(parts, 'ring1')} cx="100" cy="100" r="44" strokeWidth="1.25" style={{ opacity: 0 }} />
                <circle ref={keep(parts, 'arc')} cx="100" cy="100" r="52" pathLength="1" strokeWidth="2" strokeLinecap="round" strokeDasharray="0.7 0.3" style={{ opacity: 0, transformOrigin: '100px 100px' }} />
            </svg>
            <i ref={keep(parts, 'disc')} className="absolute left-[56px] top-[56px] h-[88px] w-[88px] rounded-full bg-[color-mix(in_srgb,var(--login-on-pc)_13%,transparent)]" style={{ opacity: 0 }} />
            <span ref={keep(parts, 'phone')} className="absolute inset-0 grid place-items-center" style={{ opacity: 0 }}><Smartphone size={36} strokeWidth={1.6} /></span>
            <span ref={keep(parts, 'person')} className="absolute inset-0 grid place-items-center" style={{ opacity: 0 }}><User size={36} strokeWidth={1.6} /></span>
        </div>
    );
};

type DoneProps = {
    parts: React.RefObject<LoginDoneParts>;
    providerId: OnlineProviderId;
    /** 平臺的名字：讀到的賬號沒有資料時寫它。 */
    label: string;
    /** 讀到的賬號。 */
    user: ProviderUser | null;
};

// 頭像外面的圈和對勾的底在每一種平臺的顏色上都是白的（樣機定的），只有字跟著「深色還是白色」的規則走。
const WHITE_RING = '0 0 0 3px #fff, 0 14px 30px -8px rgba(0, 0, 0, 0.4)';

const DonePicture: React.FC<Pick<DoneProps, 'providerId' | 'label' | 'user'> & { cornerRef?: React.Ref<HTMLSpanElement> }> = ({ providerId, label, user, cornerRef }) => (
    user
        ? <AccountPicture user={user} size={PICTURE} providerId={cornerRef ? providerId : undefined} cornerRef={cornerRef} />
        : <PlatformMark providerId={providerId} label={label} size={PICTURE} />
);

type FloodProps = DoneProps & {
    surface: string;
    tickColour: string;
    /** 讀到了賬號：這一面的內容掛上。之前只有一個空框，給畫的人量視窗用。 */
    shown: boolean;
    title: string;
    /** 頭像那一行離視窗左邊多遠。 */
    left: number;
};

/** 鋪滿視窗的那一面顏色：它帶著自己的頭像、兩行字和水印，底下的東西不用跟著變色。 */
export const LoginDoneFlood: React.FC<FloodProps> = ({ parts, providerId, label, user, surface, tickColour, shown, title, left }) => (
    <div ref={keep(parts, 'flood')} className="absolute inset-0 overflow-hidden text-[color:var(--login-on-pc)]" style={{ visibility: 'hidden' }}>
        {shown && (
            <div ref={keep(parts, 'surface')} className="absolute inset-0 shadow-[inset_0_0_0_1px_rgba(255,255,255,0.12),inset_0_1px_0_rgba(255,255,255,0.2)]" style={{ background: surface }}>
                <i ref={keep(parts, 'light')} className="absolute inset-0" style={{ opacity: 0 }} />
                <span
                    ref={keep(parts, 'watermark')}
                    className="login-done-watermark absolute -right-[92px] top-1/2 -mt-[170px] grid h-[340px] w-[340px] place-items-center rounded-full text-[196px] font-extrabold leading-none"
                    style={{ opacity: 0 }}
                >
                    {platformMarkOf(providerId, label).letter}
                </span>
                <div className="absolute top-1/2 flex -translate-y-1/2 items-center gap-[22px]" style={{ left }}>
                    <span ref={keep(parts, 'picture')} className="relative flex shrink-0 rounded-full" style={{ opacity: 0, boxShadow: WHITE_RING }}>
                        <DonePicture providerId={providerId} label={label} user={user} />
                        <i ref={keep(parts, 'ping')} className="absolute -inset-[3px] rounded-full shadow-[0_0_0_1.5px_#fff]" style={{ opacity: 0 }} />
                        <span
                            ref={keep(parts, 'tick')}
                            className="absolute -bottom-[3px] -right-[3px] grid h-[26px] w-[26px] place-items-center rounded-full bg-white shadow-[0_0_0_3px_var(--login-pc)]"
                            style={{ opacity: 0, color: tickColour }}
                        >
                            <Check size={14} strokeWidth={3} />
                        </span>
                    </span>
                    <div className="min-w-0">
                        <em ref={keep(parts, 'line1')} className="block text-[13px] font-medium not-italic leading-5 tracking-[0.02em]" style={{ opacity: 0 }}>{title}</em>
                        <b ref={keep(parts, 'line2')} className="mt-0.5 block max-w-[270px] truncate text-[28px] font-semibold leading-9 tracking-[-0.01em]" style={{ opacity: 0 }}>
                            {user?.nickname || label}
                        </b>
                    </div>
                </div>
            </div>
        )}
    </div>
);

/**
 * 飛向切換器的頭像：畫在視窗外面，視窗淡出之後它還在路上。白圈一路淡掉，角上平臺的記號一路出來。
 * 它在應用的顏色變數夠不著的地方，所以自己帶著（沒有頭像的賬號畫的那個字要用）。
 */
export const LoginDoneFlight: React.FC<DoneProps> = ({ parts, providerId, label, user }) => {
    const { isDaylight, theme } = useSettingsKitTheme();
    return createPortal(
        <div
            ref={keep(parts, 'flight')}
            className="pointer-events-none fixed left-0 top-0 z-[300] flex"
            style={{ ...settingsTokens(isDaylight, theme), visibility: 'hidden', '--login-edge': 'transparent' } as React.CSSProperties}
        >
            <span ref={keep(parts, 'flightRing')} className="relative flex rounded-full" style={{ boxShadow: WHITE_RING }}>
                <DonePicture providerId={providerId} label={label} user={user} cornerRef={keep(parts, 'flightMark')} />
            </span>
        </div>,
        document.body,
    );
};

/** 一個平臺的那一面顏色和對勾的顏色。 */
export const loginDoneColours = (providerId: OnlineProviderId, label: string) => {
    const shades = platformShades(platformMarkOf(providerId, label).color);
    return { surface: shades.surface, tick: shades.tick };
};
