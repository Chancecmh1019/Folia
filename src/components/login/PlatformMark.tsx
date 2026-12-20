import React from 'react';
import { omni } from '../../services/onlineMusic/omni';
import type { OnlineProviderId, ProviderUser } from '../../types/onlineMusic';
import { onAccentColor } from '../modal/settings/kit/kitTheme';
import { resolvePlatformMark } from './resolvePlatformMark';

// src/components/login/PlatformMark.tsx
// 平臺的記號和賬號的頭像，登入視窗、主頁的登入按鈕、切換器和控制面板的賬號頁都畫這兩樣。
// 記號上的黃點是「這個平臺的登入失效了」。角上的小記號和黃點外面那一圈，顏色取所在表面的
// `--login-edge`（沒有設就是卡片的顏色）。

const EDGE = '0 0 0 2px var(--login-edge, var(--st-card))';

/** 一個平臺的記號的字和顏色，連同畫在這種顏色上的字的顏色。 */
export const platformMarkOf = (providerId: OnlineProviderId, label?: string) => {
    const mark = resolvePlatformMark(omni.getProviderMark(providerId), label ?? omni.getProviderLabel(providerId));
    return { ...mark, onColor: onAccentColor(mark.color) };
};

type PlatformMarkProps = {
    providerId: OnlineProviderId;
    /** 平臺的短名；沒有宣告記號的平臺從它取字。 */
    label?: string;
    size: number;
    ranOut?: boolean;
    className?: string;
};

export const PlatformMark: React.FC<PlatformMarkProps> = ({ providerId, label, size, ranOut, className }) => {
    const mark = platformMarkOf(providerId, label);
    return (
        <span
            aria-hidden
            className={`relative inline-grid shrink-0 place-items-center rounded-full font-bold leading-none ${className ?? ''}`}
            style={{ width: size, height: size, background: mark.color, color: mark.onColor, fontSize: Math.round(size * 0.42) }}
        >
            {mark.letter}
            {ranOut && (
                <i className="absolute -right-px -top-px h-2.5 w-2.5 rounded-full bg-[var(--st-warn)]" style={{ boxShadow: EDGE }} />
            )}
        </span>
    );
};

/**
 * 賬號頭像的地址。網頁端把 http 的地址換成 https（https 的頁面不讓載 http 的圖）；桌面端原樣用，
 * 有的平臺的頭像只在 http 上。
 */
export const accountPictureSrc = (avatarUrl: string, inDesktopApp: boolean): string => (
    inDesktopApp ? avatarUrl : avatarUrl.replace(/^http:/, 'https:')
);

type AccountPictureProps = {
    user: ProviderUser;
    size: number;
    /** 給了就在角上畫這個平臺的記號。 */
    providerId?: OnlineProviderId;
    ranOut?: boolean;
    /** 角上那個記號的元素：登入成功的動畫讓它一路顯出來。 */
    cornerRef?: React.Ref<HTMLSpanElement>;
};

export const AccountPicture: React.FC<AccountPictureProps> = ({ user, size, providerId, ranOut, cornerRef }) => {
    const corner = Math.max(14, Math.round(size * 0.44));
    return (
        <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
            {user.avatarUrl ? (
                <img
                    src={accountPictureSrc(user.avatarUrl, typeof window !== 'undefined' && Boolean(window.electron))}
                    alt=""
                    draggable={false}
                    className="h-full w-full rounded-full bg-[var(--st-fill)] object-cover"
                />
            ) : (
                <span
                    aria-hidden
                    className="grid h-full w-full place-items-center rounded-full bg-[var(--st-fill2)] font-semibold leading-none text-[color:var(--st-t1)]"
                    style={{ fontSize: Math.round(size * 0.42) }}
                >
                    {[...user.nickname.trim()][0] ?? ''}
                </span>
            )}
            {providerId && (
                <span ref={cornerRef} className="absolute -bottom-[3px] -right-[3px] inline-flex rounded-full" style={{ boxShadow: EDGE }}>
                    <PlatformMark providerId={providerId} size={corner} ranOut={ranOut} />
                </span>
            )}
        </span>
    );
};
