import { describe, expect, it } from 'vitest';
import { flattenLocale } from '@/i18n/config';
import en from '@/i18n/locales/en';
import ja from '@/i18n/locales/ja';
import ko from '@/i18n/locales/ko';
import { APP_LANGUAGE_LABELS } from '@/i18n/languageLabels';

const placeholders = (text: string) => (text.match(/\{\{[^}]+\}\}/g) ?? []).sort();

// Sections claimed by these locale drafts must be complete in both languages.
describe.each([['ja', ja], ['ko', ko]] as const)('%s translated interface sections', (_language, bundle) => {
    const sections = ['search', 'player', 'queue', 'settings', 'perfCheck', 'account', 'login', 'failure',
        'lyricExport', 'lyricFile', 'lyricSegmentation', 'animation', 'listeningRank', 'lyricProvider', 'globalLyricOffset', 'lyricFilter', 'replayGain', 'playbackEntryView',
        'playlist', 'foliaPlaylist', 'foliaPlaylistOrder', 'localPlaylistOrder', 'localCollectionCover', 'localMusic', 'localFolderAccess', 'ui', 'home', 'status', 'notifications', 'remote', 'sourcesSettings', 'navidrome', 'sourcesOnboarding', 'externalSources', 'recommendationPreferences', 'userGuide', 'help', 'aiHelp', 'theme', 'personalFmMode', 'lyricStaff',
        'libraryBravais', 'libraryBravaisHome', 'libraryBravaisCollection', 'libraryTui', 'wallTools', 'foliaPlaylistFile', 'foliaTransfer',
        'libraryBravaisArtist', 'localLibrarySettings', 'artistGrid', 'librarySuiteOnboarding', 'libraryBravaisAlbum', 'libraryBravaisAccount'] as const;
    it.each(sections)('has every %s label and preserves its interpolation variables', section => {
        const original = flattenLocale(en[section]);
        const translated = flattenLocale(bundle[section]);
        expect(Object.keys(translated).sort()).toEqual(Object.keys(original).sort());
        for (const key of Object.keys(original)) {
            if (original[key].trim()) expect(translated[key].trim(), key).not.toBe('');
            expect(placeholders(translated[key]), key).toEqual(placeholders(original[key]));
        }
    });
});

it('keeps all language menu labels in their own language', () => {
    expect(APP_LANGUAGE_LABELS).toEqual({ 'zh-TW': '繁體中文', en: 'English', ja: '日本語', ko: '한국어' });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s core settings controls', (_language, bundle) => {
    it('translates navigation, playback and lyrics controls, local library, storage and rendering settings', () => {
        const scopes = /^(settings(?:Group|Page|Heading|Search|NavMenu)|automaticLyricSource|audioOutput|localLibrary|cacheDirectory|chooseCacheDirectory|resetCacheDirectory|mediaCache|enableMediaCache|cachedSongs|cacheDetails|storageSettingsDesc|playlistData|analysisData|volumeBalanceData|r2Sync|syncVisualSettings|reduceMotion|backgroundThrottling|gpuPreference|visualizerFrameRate|lyricRender|lyricAntialias|perfCheck|glowBlurQuantize|globalShortcut|customShortcut|gridSlideTarget|gridPaletteHotkey|pinnedCommand|scratchpad|playerControl|playerBottomBar|alwaysShow|playerHeaderBlur|titlebarSide|hideFullscreen|useNativeMac|update|enableUpdate|enableAutoUpdate|manualUpdate|autoUpdate|openReleasePage|downloadChina|downloadSources|quarkDrive|baiduDrive|githubRelease|fullInstallerGithub|aurPackage|downloadUpdate|restartToInstall|newVersionFound|downloading|chinaDownload|goToGithubRelease|githubUnreachable|macManualUpdate|linuxManualUpdate|selfHostedBuildNotice|allSettings|import|export|copyJson|desktopSettingsDesc|desktopTray|uiZoom|minimizeToTray|closeToTray|hideTaskbar|remoteControl|remoteLyrics|remoteLyric|hideRemote|openPlayerOnLaunch|wallpaper|voiceInput|preventDisplaySleepDuringPlayback|autoPlayOnLaunch|randomVisualizer|previewGlobalSettings|randomPool|ponderHints|ponderTouchButton|refresh$|stageTrackPill|visualSettingsCardDesc|playbackSettingsDesc|interactionSettingsDesc|replayGainMode|transition(?:Settings|Enable|Mode|Crossfade|Automix|FellBack|Engine|Performance|Animation)|crossfade(?:MaxSeconds|SecondsValue)|alphaExport|copyObs|obsCss|obsUrl|obsTheme)/;
        for (const [key, original] of Object.entries(en.options)) {
            if (!scopes.test(key) || typeof original !== 'string') continue;
            const value = (bundle.options as Readonly<Record<string, string>>)[key];
            expect(value?.trim(), key).toBeTruthy();
            expect(placeholders(value), key).toEqual(placeholders(original));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s playback command translations', (_language, bundle) => {
    it('covers every playback command and preserves the title and description shape', () => {
        const expected = Object.entries(en.commandPalette.commands)
            .filter(([id]) => /^(playback-|settings-playback|provider-playback-setup)/.test(id));
        const translated = bundle.commandPalette.commands as Readonly<Record<string, Readonly<Record<string, string>>>>;
        for (const [id, command] of expected) {
            expect(translated[id], id).toBeDefined();
            expect(Object.keys(translated[id]).sort()).toEqual(Object.keys(command).sort());
            for (const [key, label] of Object.entries(command)) {
                expect(translated[id][key]?.trim(), id).toBeTruthy();
                expect(placeholders(translated[id][key]), id).toEqual(placeholders(label));
            }
        }
    });
});
