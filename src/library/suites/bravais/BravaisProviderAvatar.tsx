import React from 'react';
import { platformMarkOf } from '../../../components/login/PlatformMark';

// src/library/suites/bravais/BravaisProviderAvatar.tsx
// 已登入的賬戶顯示頭像，沒有頭像時退回平臺的記號。記號（字和顏色）是平臺自己宣告的，和登入視窗、grid 的切換器
// 同一個來源（components/login/PlatformMark 的 platformMarkOf）；mod 加的平臺沒有宣告就取名稱首字、中性的顏色。

/** 網頁版把 http 的頭像換成 https（與 grid 的切換器一致，避免混合內容被攔）；桌面版原樣。 */
const resolveAvatarSrc = (url: string) => (typeof window !== 'undefined' && window.electron ? url : url.replace(/^http:/, 'https:'));

/**
 * 頭像或平臺徽章（圓形，尺寸由 className 定）。裝飾性的：可訪問名由外面的按鈕給，這裡 aria-hidden。
 * `data-bravais-account-avatar` 標出畫的是哪一種（image / badge），用例按它判斷。
 */
const BravaisProviderAvatar: React.FC<{ providerId: string; name: string; avatarUrl: string | null; className?: string }> = ({
    providerId,
    name,
    avatarUrl,
    className,
}) => {
    if (avatarUrl) {
        return <img className={`bravais-account-avatar${className ? ` ${className}` : ''}`} src={resolveAvatarSrc(avatarUrl)} alt="" aria-hidden
            draggable={false} data-bravais-account-avatar="image" />;
    }
    const mark = platformMarkOf(providerId, name);
    return (
        <span className={`bravais-account-avatar is-badge${className ? ` ${className}` : ''}`} style={{ backgroundColor: mark.color, color: mark.onColor }} aria-hidden
            data-bravais-account-avatar="badge">
            {mark.letter}
        </span>
    );
};

export default BravaisProviderAvatar;
