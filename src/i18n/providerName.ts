import type { TFunction } from 'i18next';

// src/i18n/providerName.ts
// 平臺在介面上的名字。平臺只宣告名字的 i18n key（OnlineMusicProvider.shortNameKey），介面上由這裡翻譯；
// 沒有宣告的（mod 加進來的平臺、探針裡的假平臺）用它自己給的名字。

type ProviderNameSource = {
    shortNameKey?: string;
    shortName?: string;
    displayName?: string;
};

export const providerDisplayName = (t: TFunction, provider: ProviderNameSource, fallback = ''): string => {
    const literal = provider.shortName || provider.displayName || fallback;
    return provider.shortNameKey ? t(provider.shortNameKey, { defaultValue: literal }) : literal;
};
