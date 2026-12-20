import React from 'react';
import { BadgeCheck, BadgeInfo, CircleHelp, Merge, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { HifiSignalVerdict } from '../../types/hifi';
import { openHifiSignalPath } from './hifiPanelStore';
import { formatHifiBadge, isValuePreservingPath, signalPathTone, type HifiVerdictTone } from './hifiSignalText';
import { useHifiSignalPath, useHifiTrackDeferred } from './useHifiSignalPath';

// src/components/hifi/HifiBadge.tsx
// 播放膠囊進度條旁的 HiFi 小牌子：結論加輸出格式，如「HiFi · 原生直通 · 96 kHz / 24 bit」，點一下開啟訊號鏈路面板。
// 只在 HiFi 路線上出現。膠囊在面板外面，--st-* 到不了這裡，顏色只用根變數。

type HifiBadgeProps = {
    isDaylight?: boolean;
    disabled?: boolean;
};

// 日間膠囊是半透明白底，底色要深一點才看得出。
const TONE_CLASS: Record<HifiVerdictTone, { day: string; night: string }> = {
    accent: {
        day: 'text-[color:var(--text-accent)] bg-[color-mix(in_srgb,var(--text-accent)_18%,transparent)] enabled:hover:bg-[color-mix(in_srgb,var(--text-accent)_26%,transparent)]',
        night: 'text-[color:var(--text-accent)] bg-[color-mix(in_srgb,var(--text-accent)_14%,transparent)] enabled:hover:bg-[color-mix(in_srgb,var(--text-accent)_22%,transparent)]',
    },
    muted: {
        day: 'text-[color:var(--text-secondary)] bg-[color-mix(in_srgb,var(--text-secondary)_14%,transparent)] enabled:hover:bg-[color-mix(in_srgb,var(--text-secondary)_22%,transparent)]',
        night: 'text-[color:var(--text-secondary)] bg-[color-mix(in_srgb,var(--text-secondary)_12%,transparent)] enabled:hover:bg-[color-mix(in_srgb,var(--text-secondary)_20%,transparent)]',
    },
};

/**
 * 最窄的小牌子只寫 HiFi，結論靠這個圖示（和訊號鏈路面板頂上的同一套）。取樣率直通的圖示和逐位直通不同：
 * 那只是 PipeWire 報的取樣率對得上，不是逐位直通。已轉換但只有數值不變的格式轉換（isValuePreservingPath）用同一個提示圖示，不用警告。顏色見 signalPathTone：PipeWire 那一級每項都過時和逐位直通同為強調色，
 * 有一項沒過（濾波器、音量、別的流、聲道）就用次要色。
 */
const VERDICT_ICON: Record<HifiSignalVerdict, LucideIcon> = {
    'bit-perfect': BadgeCheck,
    dop: BadgeCheck,
    'rate-passthrough': BadgeInfo,
    converted: TriangleAlert,
    'shared-mixer': Merge,
    unknown: CircleHelp,
};

/**
 * 小牌子按所在那一行（@container）有多寬換長短，不看視窗寬度：膠囊最寬也就 32rem，視窗再寬這一行也只有三百來畫素。
 * 不到 24rem 只寫圖示加 HiFi，24–28rem 寫「HiFi · 結論」，28rem 起才帶上格式。讀屏軟體總是聽到全稱。
 */
const HifiBadge: React.FC<HifiBadgeProps> = ({ isDaylight = false, disabled = false }) => {
    const { t, i18n } = useTranslation();
    const path = useHifiSignalPath();
    const deferred = useHifiTrackDeferred();

    if (!path) {
        return null;
    }

    const { text, shortText, chipText } = formatHifiBadge(path, t, i18n.language, { deferred });
    const tone = TONE_CLASS[signalPathTone(path)][isDaylight ? 'day' : 'night'];
    // 還沒載入的曲目沒有結論可畫。
    const Icon = deferred ? null : isValuePreservingPath(path) ? BadgeInfo : VERDICT_ICON[path.verdict];

    return (
        <button
            type="button"
            aria-haspopup="dialog"
            aria-label={t('hifi.player.badgeAria', { badge: text })}
            disabled={disabled}
            onClick={(event) => {
                // 膠囊本身點一下會去播放頁。
                event.stopPropagation();
                openHifiSignalPath();
            }}
            className={`flex min-w-0 items-center gap-1 overflow-hidden whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold leading-4 tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-45 ${tone}`}
        >
            {Icon && <Icon size={11} strokeWidth={2.4} aria-hidden className="shrink-0 @sm:hidden" />}
            <span className="truncate @sm:hidden">{chipText}</span>
            <span className="hidden truncate @sm:block @md:hidden">{shortText}</span>
            <span className="hidden truncate @md:block">{text}</span>
        </button>
    );
};

type HifiProgressRowProps = {
    /** 這一行在膠囊網格里的位置，和 Web 路線那一行一樣。 */
    className: string;
    isDaylight?: boolean;
    disabled?: boolean;
    /** 進度條（兩頭的時間加中間的條）。 */
    children: React.ReactNode;
};

/**
 * HiFi 路線上膠囊的進度行：進度條在前、小牌子在後。這一行是小牌子量寬度的容器；進度條至少留 10rem（兩頭的時間
 * 共 88px，條本身至少 72px），小牌子在更窄的地方自己截斷，擠不掉進度條。
 */
export const HifiProgressRow: React.FC<HifiProgressRowProps> = ({ className, isDaylight, disabled, children }) => (
    <div className={`${className} @container flex items-center gap-2`}>
        <div className="min-w-40 flex-1">{children}</div>
        <HifiBadge isDaylight={isDaylight} disabled={disabled} />
    </div>
);

export default HifiBadge;
