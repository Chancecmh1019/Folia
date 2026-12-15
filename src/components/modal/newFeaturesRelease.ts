import notes from './distributionReleaseNotes.json';

type NoteLanguage = keyof typeof notes.unavailable;
type NoteKind = keyof typeof notes.sections;
type LocalizedText = Partial<Record<NoteLanguage, string>> & { en: string };
type Change = { id: string; kind: string; scope: string; summary: string; detail: LocalizedText };
type ReleaseEntry = { intro: LocalizedText; changes: readonly Change[] };
const entries: Readonly<Record<string, ReleaseEntry>> = notes.byVersion;
const categories: readonly NoteKind[] = ['feat', 'fix', 'scope'];

const noteLanguage = (language?: string | null): NoteLanguage => {
    const value = language?.toLowerCase() ?? '';
    if (/^zh(?:-|$)/.test(value)) {
        return /(?:^|-)(?:tw|hk|mo|hant)(?:-|$)/.test(value) ? 'zh-TW' : 'zh-CN';
    }
    if (/^ja(?:-|$)/.test(value)) return 'ja';
    if (/^ko(?:-|$)/.test(value)) return 'ko';
    return 'en';
};

/** Preserve the installed version and the shared English headings; localize the explanations. */
export const getReleaseNotes = (version: string | null | undefined, language?: string | null) => {
    if (!version || !Object.hasOwn(entries, version)) return null;
    const entry = entries[version];
    const locale = noteLanguage(language);
    const localize = (text: LocalizedText) => text[locale] ?? text.en;
    return {
        intro: localize(entry.intro),
        sections: categories.flatMap(kind => {
            const items = entry.changes.filter(change => change.kind === kind).map(change => ({
                id: change.id,
                code: `${change.kind}(${change.scope}):`,
                summary: change.summary,
                detail: localize(change.detail),
            }));
            return items.length ? [{ kind, title: notes.sections[kind][locale], items }] : [];
        }),
    };
};

export const getMissingReleaseNotesMessage = (language?: string | null): string => notes.unavailable[noteLanguage(language)];
export const getInstalledReleaseVersion = (): string | null => typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : null;
