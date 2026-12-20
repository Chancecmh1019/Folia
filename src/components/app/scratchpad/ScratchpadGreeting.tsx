import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Coffee, Moon, MoonStar, Sun, Sunrise, Sunset, Utensils, type LucideIcon } from 'lucide-react';
import { GREETING_SHORT_VARIANTS, historyGreetingSlot, msUntilNextGreetingSlot, pickGreetingVariant, type HistoryGreetingSlot } from './historyGreeting';

// src/components/app/scratchpad/ScratchpadGreeting.tsx
// 速記簿的那一句問候（三頁共用，都是放大的 headline）：左緣面板裡寫在資訊條下面，用短版（幾個字，使用者定 2026-11-06）；
// 展開整頁寫在右上角的黑三角里，用長版（窄屏的三角小，換短版，見 ScratchpadSheet）。不帶 headline 時是一行帶時段圖示的眉批。

/** 每一段前面的小圖示。 */
const SLOT_ICONS: Record<HistoryGreetingSlot, LucideIcon> = {
    lateNight: MoonStar,
    dawn: Sunrise,
    morning: Sun,
    noon: Utensils,
    afternoon: Coffee,
    evening: Sunset,
    night: Moon,
};

type GreetingPick = { slot: HistoryGreetingSlot; short: string; long: string };

const pickNow = (): GreetingPick => ({
    slot: historyGreetingSlot(new Date()),
    short: pickGreetingVariant(Math.random, GREETING_SHORT_VARIANTS),
    long: pickGreetingVariant(),
});

/**
 * 掛上時兩種長度各隨機挑一句；跨過一段（比如過了晚上十點）時換成新一段裡隨機的。
 * headline：左緣面板裡那種放大的寫法（不帶圖示，最多兩行），見 ScratchpadPanel。
 */
const ScratchpadGreeting: React.FC<{ long: boolean; headline?: boolean; className?: string }> = ({ long, headline = false, className }) => {
    const { t } = useTranslation();
    const [pick, setPick] = useState(pickNow);
    // 每次到點都重掛下一個（tick 每次都變）：時鐘被往回調過、算出來還是同一段時也不會停下。
    const [tick, setTick] = useState(0);
    useEffect(() => {
        const timer = window.setTimeout(() => {
            setPick(pickNow());
            setTick(current => current + 1);
        }, msUntilNextGreetingSlot(new Date()));
        return () => window.clearTimeout(timer);
    }, [tick]);
    const text = long
        ? t(`scratchpad.greeting.${pick.slot}.${pick.long}`)
        : t(`scratchpad.greetingShort.${pick.slot}.${pick.short}`);
    const Icon = SLOT_ICONS[pick.slot];
    return (
        <p className={`scratchpad-greeting${headline ? ' is-headline' : ''}${className ? ` ${className}` : ''}`} data-testid="scratchpad-greeting">
            {!headline && <Icon aria-hidden="true" />}
            <span>{text}</span>
        </p>
    );
};

export default ScratchpadGreeting;
