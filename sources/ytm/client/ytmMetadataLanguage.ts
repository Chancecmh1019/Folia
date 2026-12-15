import type { FoliumClientApi, FoliumSettingAccess } from '@folia/folium';

export type YtmMetadataLanguage = 'auto' | 'ja';

export const metadataLanguageOf = (value: unknown): YtmMetadataLanguage => value === 'ja' ? 'ja' : 'auto';

export function registerYtmMetadataLanguage(folium: FoliumClientApi): FoliumSettingAccess {
    return folium.registries.settingsSections.register({
        id: 'metadata',
        label: { en: 'YouTube Music metadata', 'zh-TW': 'YouTube Music 曲目資料', 'zh-CN': 'YouTube Music 曲目资料', ja: 'YouTube Music の曲情報', ko: 'YouTube Music 곡 정보' },
        settings: [{
            key: 'language',
            type: 'select',
            label: { en: 'Metadata language', 'zh-TW': '曲目資料語言', 'zh-CN': '曲目资料语言', ja: '曲情報の言語', ko: '곡 정보 언어' },
            description: {
                en: 'Prefers Japanese titles and artist names when YouTube Music provides them. Does not change the app language or playback.',
                'zh-TW': '優先顯示 YouTube Music 提供的日文歌名與歌手名稱。不會改變介面語言或播放方式。',
                'zh-CN': '优先显示 YouTube Music 提供的日文歌名与歌手名称。不会改变界面语言或播放方式。',
                ja: 'YouTube Music が提供する日本語の曲名やアーティスト名を優先します。画面表示の言語や再生には影響しません。',
                ko: 'YouTube Music에서 제공하는 일본어 곡명과 아티스트 이름을 우선 표시합니다. 앱 언어와 재생에는 영향을 주지 않습니다.',
            },
            defaultValue: 'auto',
            options: [
                { value: 'auto', label: { en: 'Follow app language', 'zh-TW': '跟隨介面語言', 'zh-CN': '跟随界面语言', ja: 'アプリの言語に合わせる', ko: '앱 언어 따르기' } },
                { value: 'ja', label: { en: 'Japanese', 'zh-TW': '日文', 'zh-CN': '日语', ja: '日本語', ko: '일본어' } },
            ],
        }],
    }).settings;
}

// Serialize changes so a slow write cannot undo the listener's latest choice.
// A failed write rejects metadata reads until a later choice is saved; it never
// blocks audio, lyrics, authentication or account writes.
export function connectYtmMetadataLanguage(settings: FoliumSettingAccess, apply: (value: YtmMetadataLanguage) => Promise<unknown>) {
    let revision = 0;
    let pending = Promise.resolve();
    let selected = metadataLanguageOf(settings.get().language);
    const sync = (value: YtmMetadataLanguage) => {
        revision += 1;
        pending = pending.catch(() => undefined).then(async () => { await apply(value); });
        void pending.catch(() => undefined);
    };
    // The host and desktop both store an explicit preference. Reapply a selected
    // Japanese preference on activation; a new/default install stays on auto.
    if (selected === 'ja') sync(selected);
    settings.onChange(() => {
        const next = metadataLanguageOf(settings.get().language);
        if (next === selected) return;
        selected = next;
        sync(next);
    });
    return {
        selected: () => selected,
        revision: () => revision,
        async ready() {
            let current;
            do { current = pending; await current; } while (pending !== current);
        },
    };
}
