// Autonyms: user-selectable language names must not change with the current interface language.
export const APP_LANGUAGE_LABELS = {
    'zh-TW': '繁體中文',
    en: 'English',
    ja: '日本語',
    ko: '한국어',
} as const;

export type AppCopyLanguage = keyof typeof APP_LANGUAGE_LABELS;

/** Map platform/legacy variants to the four bundled UI copies, without enabling a locale in settings. */
export const resolveAppCopyLanguage = (language: string | null | undefined): AppCopyLanguage => {
    switch (language?.trim().toLowerCase().split(/[-_]/u)[0]) {
        case 'zh': return 'zh-TW';
        case 'ja': return 'ja';
        case 'ko': return 'ko';
        default: return 'en';
    }
};
