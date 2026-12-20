import React from 'react';

// src/library/suites/grid/artist/ArtistHeaderPillButton.tsx
// 網格歌手頁左上角返回鍵旁的一顆膠囊按鈕（「加入熱門歌曲」「全部歌曲」）：窄屏只剩圖示，寬屏帶字；
// 不可用時照樣畫、變淡、點不動（能力的 enabled）。底色跟返回鍵走，由呼叫方給。

type ArtistHeaderPillButtonProps = {
    icon: React.ReactNode;
    label: string;
    onClick: () => void;
    disabled?: boolean;
    /** 返回鍵同一套底色與文字色（ArtistGridView 的 closeBtnBg）。 */
    toneClassName: string;
    /** 讓思索與測試認出它。 */
    dataAction?: string;
};

export const ArtistHeaderPillButton: React.FC<ArtistHeaderPillButtonProps> = ({
    icon,
    label,
    onClick,
    disabled = false,
    toneClassName,
    dataAction,
}) => (
    <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        data-grid-action={dataAction}
        className={`h-10 w-10 sm:w-auto sm:px-4 rounded-full ${toneClassName} flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors backdrop-blur-md cursor-pointer disabled:opacity-40 disabled:cursor-default`}
        style={{ color: 'var(--text-primary)' }}
        title={label}
        aria-label={label}
    >
        {icon}
        <span className="hidden sm:inline">{label}</span>
    </button>
);
