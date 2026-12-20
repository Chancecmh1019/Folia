import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

// src/library/suites/bravais/BravaisSeamBlurb.tsx
// 完整資訊條裡的一段說明文字：歌手頁的簡介、集合頁的描述（歌單簡介、專輯介紹）共用。預設收成 4 行，點一下展開 /
// 收起（只在縫裡，不彈浮層，沒有過渡：與歌手簡介一致）；展開後封頂 14em，再長就在這一塊裡滾動，並且這一塊在縫的
// 縱向空間不夠時先讓位（bravais.css），按鈕不會被擠出可視區。文本按純文本顯示、保留換行（white-space: pre-wrap）。
// 展開狀態跟著文本走：換了一段文字（換層、詳情到達）就回到收起。

type BravaisSeamBlurbProps = {
    text: string;
    className?: string;
    /** 額外掛上的 data-* 屬性（用例按它找這一塊），值是 expanded / collapsed。 */
    dataAttribute: `data-${string}`;
};

const BlurbButton: React.FC<BravaisSeamBlurbProps> = ({ text, className, dataAttribute }) => {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = useState(false);
    const state = isOpen ? 'expanded' : 'collapsed';
    return (
        <button
            type="button"
            className={`bravais-seam-blurb${className ? ` ${className}` : ''}${isOpen ? ' is-open' : ''}`}
            {...{ [dataAttribute]: state }}
            aria-expanded={isOpen}
            title={isOpen ? t('libraryTui.bioLess') : t('libraryTui.bioMore')}
            onClick={() => setIsOpen(open => !open)}
        >
            {text}
        </button>
    );
};

const BravaisSeamBlurb: React.FC<BravaisSeamBlurbProps> = props => <BlurbButton key={props.text} {...props} />;

export default BravaisSeamBlurb;
