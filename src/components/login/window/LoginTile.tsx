import React from 'react';
import { AppWindow, Ban, CircleHelp, Clock, ListChecks, RefreshCw, ServerOff, Smartphone, User, UserX, WifiOff, type LucideIcon } from 'lucide-react';
import type { LoginCaseKind } from '../../../types/loginFailure';
import type { OnlineProviderId, ProviderUser } from '../../../types/onlineMusic';
import { AccountPicture, PlatformMark } from '../PlatformMark';
import type { LoginScene } from './loginView';

// src/components/login/window/LoginTile.tsx
// 登入發生的地方：200 畫素見方的一塊，每一種樣子一幅畫。二維碼；過期的二維碼淡淡地留在原地，
// 上面一個重新整理的圓鈕；瀏覽器登入是一幅瀏覽器視窗的小畫；失敗是一個代表類別的圖形（A 類沒有出錯，
// 是灰的，其餘是黃的或紅的）；還沒有選平臺是一個空框。畫每換一幅，新的那幅彈進來。

const KIND_GLYPH: Record<LoginCaseKind, { icon: LucideIcon; tone: 'calm' | 'warn' | 'err' }> = {
    A: { icon: Clock, tone: 'calm' },
    B: { icon: WifiOff, tone: 'warn' },
    C: { icon: Ban, tone: 'err' },
    D: { icon: ServerOff, tone: 'warn' },
    E: { icon: AppWindow, tone: 'warn' },
    F: { icon: UserX, tone: 'err' },
    G: { icon: CircleHelp, tone: 'err' },
};

const TONE_CLASS = {
    calm: 'bg-[var(--st-fill)] text-[color:var(--st-t2)]',
    warn: 'bg-[color-mix(in_srgb,var(--st-warn)_14%,transparent)] text-[color:var(--st-warn)]',
    err: 'bg-[color-mix(in_srgb,var(--st-err)_13%,transparent)] text-[color:var(--st-err)]',
} as const;

const Disc: React.FC<{ tone: keyof typeof TONE_CLASS; arc?: boolean; children: React.ReactNode }> = ({ tone, arc, children }) => (
    <span className={`relative grid h-[88px] w-[88px] place-items-center rounded-full ${TONE_CLASS[tone]} ${arc ? 'login-arc' : ''}`}>{children}</span>
);

/** 一幅瀏覽器視窗的小畫，裡面是平臺的記號；等待的時候標題條下面有一道滑動的細條。 */
const BrowserDrawing: React.FC<{ providerId: OnlineProviderId; label: string; waiting: boolean }> = ({ providerId, label, waiting }) => (
    <span className="login-browser relative grid h-[98px] w-[132px] place-items-center rounded-[10px] pt-5 shadow-[inset_0_0_0_1.5px_var(--st-line2)]">
        {waiting && <span className="login-browser-bar absolute left-[1.5px] right-[1.5px] top-[21.5px] h-0.5 overflow-hidden" />}
        <PlatformMark providerId={providerId} label={label} size={30} />
    </span>
);

type LoginTileProps = {
    scene: LoginScene;
    providerId: OnlineProviderId | null;
    label: string;
    inBrowser: boolean;
    codeImage: string;
    /** 賬號那一幅畫的是誰。 */
    user: ProviderUser | null;
    /** 失敗的類別；失敗那一幅畫它的圖形。 */
    failedKind: LoginCaseKind | null;
    /** 失敗的是一張過期了的二維碼：它留在原地，點它或者圓鈕就重新整理。 */
    onRefreshCode?: () => void;
    refreshLabel: string;
    /** 選登入方式那一幅裡的那句話。 */
    pendingText: string;
    /** 這一塊的元素：登入成功的動畫要借它（讓它收成一個圓）。 */
    tileRef?: React.Ref<HTMLDivElement>;
    /**
     * 登入成功的動畫在這一塊裡的那一層。給了它（掃碼之後，到讀到賬號），這一塊就由它畫；交給它的是
     * 它底下原來的東西（二維碼，或者瀏覽器的小畫），和那是不是一張要白底的二維碼。
     */
    doneLayer?: (source: React.ReactNode, onPaper: boolean) => React.ReactNode;
};

export const LoginTile: React.FC<LoginTileProps> = ({
    scene, providerId, label, inBrowser, codeImage, user, failedKind, onRefreshCode, refreshLabel, pendingText, tileRef, doneLayer,
}) => {
    const live = Boolean(doneLayer) && providerId !== null;
    const expiredCode = scene === 'failed' && Boolean(onRefreshCode) && Boolean(codeImage);
    const onWhite = !live && ((scene === 'code' && Boolean(codeImage)) || expiredCode);
    const framed = scene === 'none' || scene === 'methods';
    let picture: React.ReactNode = null;
    if (live && doneLayer && providerId) {
        const source = codeImage
            ? <img src={codeImage} alt="" draggable={false} className="h-[176px] w-[176px]" />
            : inBrowser ? <BrowserDrawing providerId={providerId} label={label} waiting /> : null;
        picture = doneLayer(source, Boolean(codeImage));
    } else if (scene === 'none') {
        picture = <Disc tone="calm"><User size={38} className="opacity-[0.62]" /></Disc>;
    } else if (!providerId) {
        picture = null;
    } else if (scene === 'methods') {
        picture = <span className="px-6 text-center text-xs leading-[18px] text-[color:var(--st-t3)]">{pendingText}</span>;
    } else if (scene === 'account' && user) {
        picture = <AccountPicture user={user} size={88} providerId={providerId} />;
    } else if (scene === 'accountless' || scene === 'account') {
        // 不用登入的平臺，和沒有賬號資料可畫的賬號那一幅：平臺的記號。
        picture = <PlatformMark providerId={providerId} label={label} size={56} />;
    } else if (expiredCode) {
        picture = (
            <button type="button" onClick={onRefreshCode} aria-label={refreshLabel} className="relative grid h-full w-full place-items-center">
                <img src={codeImage} alt="" draggable={false} className="h-[176px] w-[176px] opacity-10" />
                {/* 二維碼底下的那一塊在兩種主題裡都是白的（碼要在白底上才掃得出來），所以它上面的圓鈕在兩種主題裡都是深色的，不跟主題的變數。 */}
                <span className="st-t-fast absolute grid h-14 w-14 place-items-center rounded-full bg-[#17171a] text-white transition-transform active:scale-95">
                    <RefreshCw size={22} />
                </span>
            </button>
        );
    } else if (scene === 'failed' && failedKind) {
        const { icon: Glyph, tone } = KIND_GLYPH[failedKind];
        picture = <Disc tone={tone}><Glyph size={34} /></Disc>;
    } else if (scene === 'code' && codeImage) {
        picture = <img src={codeImage} alt="" draggable={false} className="login-code h-[176px] w-[176px]" />;
    } else if (scene === 'browser-ready' || scene === 'browser' || (scene === 'preparing' && inBrowser)) {
        picture = <BrowserDrawing providerId={providerId} label={label} waiting={scene !== 'browser-ready'} />;
    } else if (scene === 'scanned') {
        picture = <Disc tone="calm"><Smartphone size={34} className="text-[color:var(--st-t1)]" /></Disc>;
    } else if (scene === 'reading') {
        picture = <Disc tone="calm" arc><User size={34} className="text-[color:var(--st-t1)]" /></Disc>;
    } else if (scene === 'checking') {
        // 賬號讀到了，正在做平臺的登入後檢查（動效開著時這一塊由登入成功的動畫畫，見 doneLayer）。
        picture = <Disc tone="calm" arc><ListChecks size={34} className="text-[color:var(--st-t1)]" /></Disc>;
    } else if (scene === 'setup') {
        // 配置清單：賬號的頭像（有的話），沒有就是平臺的記號。清單畫在下面。
        picture = user ? <AccountPicture user={user} size={88} providerId={providerId} /> : <PlatformMark providerId={providerId} label={label} size={56} />;
    } else if (scene === 'form') {
        // 表單式登入：靜態的平臺記號（沒有碼要等，也不轉圈）。
        picture = <PlatformMark providerId={providerId} label={label} size={56} />;
    } else {
        // 正在取二維碼：平臺的記號，外面一道轉著的弧。
        picture = <span className="login-arc relative grid h-[54px] w-[54px] place-items-center"><PlatformMark providerId={providerId} label={label} size={30} /></span>;
    }

    return (
        <div
            ref={tileRef}
            className={`st-t-move relative h-[200px] w-[200px] shrink-0 overflow-hidden rounded-xl transition-colors ${onWhite ? 'bg-white' : framed ? 'shadow-[inset_0_0_0_1px_var(--st-line2)]' : 'bg-[var(--st-card)] shadow-[0_0_0_1px_var(--st-line)]'}`}
            style={{ '--login-edge': 'var(--st-card)' } as React.CSSProperties}
        >
            <div key={live ? 'done' : `${scene}:${expiredCode}:${codeImage}`} className={`absolute inset-0 grid place-items-center ${scene === 'code' || live ? '' : 'login-pop'}`}>
                {picture}
            </div>
        </div>
    );
};

export default LoginTile;
