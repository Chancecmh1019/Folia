import React from 'react';

// src/components/modal/playback-entry-view/OnboardingChoiceCards.tsx
// 首啟引導裡「一張示意圖 + 標題 + 一行說明」的選項卡片。兩頁（資料庫介面、播放後進入的檢視）與設定頁的
// 「播放後進入的檢視」共用這一份，卡片的邊框、底色、選中態才不會各寫各的、慢慢走樣。

export type OnboardingChoiceArt = React.FC<{ accentColor: string; className?: string }>;

export type OnboardingChoiceCard<Value extends string> = {
    value: Value;
    art: OnboardingChoiceArt;
    title: string;
    /** 標題旁的小標籤（例如「經典」「無限」），可選。 */
    tag?: string;
    description: string;
};

type OnboardingChoiceCardsProps<Value extends string> = {
    cards: ReadonlyArray<OnboardingChoiceCard<Value>>;
    value: Value | null;
    onChange: (value: Value) => void;
    isDaylight: boolean;
    accentColor: string;
    /** 每張卡片上帶的 data 屬性名（值是選項本身），測試與樣式按它定位，例如 `data-playback-entry-view`。 */
    dataAttribute: `data-${string}`;
    /** 柵格列數的類名；三張卡片是 `grid-cols-2 sm:grid-cols-3`，兩張是 `grid-cols-2`。 */
    gridClassName?: string;
};

export const OnboardingChoiceCards = <Value extends string>({
    cards,
    value,
    onChange,
    isDaylight,
    accentColor,
    dataAttribute,
    gridClassName = 'grid-cols-2 sm:grid-cols-3',
}: OnboardingChoiceCardsProps<Value>) => (
    <div className={`grid ${gridClassName} gap-3`}>
        {cards.map(({ value: optionValue, art: Art, title, tag, description }) => {
            const isSelected = value === optionValue;
            const frameClass = isSelected
                ? (isDaylight ? 'bg-white shadow-md' : 'bg-white/[0.07]')
                : (isDaylight ? 'bg-zinc-50 hover:bg-white' : 'bg-white/[0.03] hover:bg-white/[0.06]');

            return (
                <button
                    key={optionValue}
                    type="button"
                    onClick={() => onChange(optionValue)}
                    aria-pressed={isSelected}
                    {...{ [dataAttribute]: optionValue }}
                    className={`text-left rounded-2xl border p-3 transition-colors ${frameClass}`}
                    style={{
                        borderColor: isSelected
                            ? accentColor
                            : (isDaylight ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.08)'),
                    }}
                >
                    <Art
                        accentColor={accentColor}
                        className={`w-full h-auto rounded-lg ${isDaylight ? 'text-zinc-900' : 'text-zinc-100'}`}
                    />
                    <div className="mt-3 flex items-center gap-2 text-sm font-medium" style={{ color: 'var(--text-primary)' }}>
                        <span>{title}</span>
                        {tag && (
                            <span
                                className="rounded-full border px-1.5 py-px text-[10px] font-normal leading-4 opacity-70"
                                style={{ borderColor: isSelected ? accentColor : 'currentColor', color: isSelected ? accentColor : undefined }}
                            >
                                {tag}
                            </span>
                        )}
                    </div>
                    <div className="mt-1 text-[11px] leading-relaxed opacity-60" style={{ color: 'var(--text-secondary)' }}>
                        {description}
                    </div>
                </button>
            );
        })}
    </div>
);
