import notes from './distributionReleaseNotes.json';

type LocalizedNotes = { intro: string; items: readonly string[] };
type NoteLanguage = keyof typeof notes.unavailable;
const entries: Readonly<Record<string, Partial<Record<NoteLanguage, LocalizedNotes>>>> = notes.byVersion;

const noteLanguage = (language?: string | null): NoteLanguage => {
    const value = language?.toLowerCase() ?? '';
    if (/^zh(?:-|$)/.test(value)) {
        return /(?:^|-)(?:tw|hk|mo|hant)(?:-|$)/.test(value) ? 'zh-TW' : 'zh-CN';
    }
    if (/^ja(?:-|$)/.test(value)) return 'ja';
    if (/^ko(?:-|$)/.test(value)) return 'ko';
    return 'en';
};

/** Match the complete embedded version; a beta is not its stable counterpart. */
export const getReleaseNotes = (version: string | null | undefined, language?: string | null): LocalizedNotes | null => {
    if (!version || !Object.hasOwn(entries, version)) return null;
    const entry = entries[version];
    return entry[noteLanguage(language)] ?? entry.en ?? null;
};

export const getMissingReleaseNotesMessage = (language?: string | null): string => notes.unavailable[noteLanguage(language)];
export const getInstalledReleaseVersion = (): string | null => typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null;
