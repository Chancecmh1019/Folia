import { describe, expect, it } from 'vitest';
import { flattenLocale } from '@/i18n/config';
import en from '@/i18n/locales/en';
import ja from '@/i18n/locales/ja';
import ko from '@/i18n/locales/ko';
import zhTW from '@/i18n/locales/zh-TW';
import { compareLocaleCoverage } from '../../../dev/i18n/localeCoverage.mjs';
import { APP_LANGUAGE_LABELS } from '@/i18n/languageLabels';

const placeholders = (text: string) => (text.match(/\{\{[^}]+\}\}/g) ?? []).sort();

// Sections claimed by these locale drafts must be complete in both languages.
describe.each([['ja', ja], ['ko', ko]] as const)('%s translated interface sections', (_language, bundle) => {
    const sections = ['search', 'player', 'queue', 'settings', 'perfCheck', 'account', 'login', 'failure',
        'lyricExport', 'lyricFile', 'lyricSegmentation', 'animation', 'listeningRank', 'lyricProvider', 'globalLyricOffset', 'lyricFilter', 'replayGain', 'playbackEntryView',
        'playlist', 'foliaPlaylist', 'foliaPlaylistOrder', 'localPlaylistOrder', 'localCollectionCover', 'localMusic', 'localFolderAccess', 'ui', 'home', 'status', 'notifications', 'remote', 'sourcesSettings', 'navidrome', 'sourcesOnboarding', 'externalSources', 'recommendationPreferences', 'userGuide', 'help', 'aiHelp', 'theme', 'personalFmMode', 'lyricStaff',
        'libraryBravais', 'libraryBravaisHome', 'libraryBravaisCollection', 'libraryTui', 'wallTools', 'foliaPlaylistFile', 'foliaTransfer',
        'libraryBravaisArtist', 'localLibrarySettings', 'artistGrid', 'librarySuiteOnboarding', 'libraryBravaisAlbum', 'libraryBravaisAccount', 'hifi', 'scratchpad', 'mods', 'qishuiRetired'] as const;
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

const visualTypographyKeys = ["lyricsRenderer", "lyricsRendererDesc", "lyricsAnimationAdjust", "lyricsStyleSettings", "lyricStyles", "lyricStyleNoOptions", "lyricsStyleSettingsDesc", "backgroundOpacity", "visualizerOpacity", "coverColorBackgroundDesc", "fontFamily", "fontSize", "fontWeight", "fontWeightAuto", "fontWeightAutoDesc", "fontWeightThin", "fontWeightRegular", "fontWeightBold", "fontPreview", "fontSans", "fontSerif", "fontMono", "fontFallbackFamilies", "fontFallbackEmpty", "fontFallbackFamiliesPlaceholder", "customFont", "systemFont", "systemFontDesc", "systemFontActive", "systemFontInactive", "systemFontUnsupported", "systemFontEmpty", "systemFontPermissionDenied", "systemFontNoResults", "chooseSystemFont", "chooseSystemFontDesc", "searchSystemFont", "loadingSystemFonts", "clearSystemFont", "currentFont", "uploadCustomFont", "uploadCustomFontDesc", "uploadingCustomFont", "uploadFontFailed", "subtitleOverlayOpacity", "subtitleOverlayBackground", "subtitleOverlayBackgroundDesc", "subtitleUpcomingLyricsBlur", "showHarmonySubtitle", "showHarmonySubtitleDesc", "harmonySubtitleBackground", "harmonySubtitleBackgroundDesc", "harmonySubtitleSettings", "showSubtitleTranslation", "showSubtitleTranslationDesc", "subtitleContentMode", "subtitleContentTranslation", "subtitleContentRomanization", "subtitleContentBoth", "subtitleContentNone", "subtitleContentModeDesc", "subtitleOverlayRows", "subtitleOverlayRowsDesc", "subtitleOverlayRowsOne", "subtitleOverlayRowsTwo", "subtitleOverlayRowsThree", "subtitleOverlayRow1", "subtitleOverlayRow2", "subtitleOverlayRow3", "subtitleOverlaySourceCurrent", "subtitleOverlaySourceNext", "subtitleOverlayUpcomingFallback", "subtitleOverlayUpcomingFallbackDesc", "subtitleFontInheritsLyrics", "subtitleFontInheritsLyricsDesc", "subtitleFontScale", "subtitleFontFamily", "subtitleFontWeight", "subtitlePrimaryFont", "subtitlePrimaryFontPlaceholder", "subtitleFontFallbackFamilies", "subtitleFontFallbackFamiliesPlaceholder", "previewVisualizerSettings", "previewVisualizerGroup", "previewVisualizerHotspot", "previewSubtitleSettings", "previewSubtitleHotspot"] as const;

describe.each([['ja', ja], ['ko', ko]] as const)('%s visual typography and subtitle controls', (_language, bundle) => {
    it.each(visualTypographyKeys)('translates %s while preserving placeholders', key => {
        expect(bundle.options[key].trim()).not.toBe('');
        expect(placeholders(bundle.options[key])).toEqual(placeholders(en.options[key]));
    });
});

const visualAppearanceKeys = ["nativeBlurBackgroundNotice", "disableVisualizerVignette", "visualizerVignette", "disableVisualizerVignetteDesc", "latticeWallForm", "latticeWallFormDesc", "latticeWallForm_poster", "latticeWallForm_radio", "disableVisualizerGeometricBackground", "disableVisualizerGeometricBackgroundDesc", "modVisualizerSettingsDesc", "modVisualizerSettingsReset", "modVisualizerSettingsOn", "modVisualizerSettingsOff", "previewBackgroundSettings", "previewBackgroundGroup", "previewBackgroundHotspot", "visualizerBackgroundMode", "visualizerBackgroundModeCommon", "visualizerBackgroundModeMonet", "visualizerBackgroundModeNomand", "visualizerBackgroundModeLatent", "visualizerBackgroundModeUrl", "visualizerBackgroundModeSora", "urlBackgroundSettings", "urlBackgroundSettingsDesc", "urlBackgroundNotePlaceholder", "urlBackgroundAdd", "urlBackgroundEdit", "urlBackgroundDelete", "urlBackgroundEmpty", "previewCoverBackgroundSettings", "previewCoverBackgroundOpacity", "fumeGeometricBackground", "fumeBackgroundObjectOpacity", "sonnetFontSizeAutoNotice", "sonnetShowBackgroundMg", "sonnetShowBackgroundDecor", "temperaFontSizeAutoNotice", "lumiereFontSizeAutoNotice", "hanabiFontSizeAutoNotice", "machiFontSizeAutoNotice", "dioramaBackgroundParticleDensity", "metaphorFontSizeAutoNotice", "themePresets", "themePresetsDefault", "openThemePark", "themeParkDesc", "themeName", "aiThemeQuickEditTitle", "themeQuickEditUnavailable", "customThemeQuickEditTitle", "aiThemeQuickEditRecommendedColors", "aiThemeQuickEditSave", "customThemeQuickEditSave", "themeGenerationSource", "themeGenerationSourceAi", "themeGenerationSourceCover", "themeGenerationSourceAiDesc", "themeGenerationSourceAiUnavailable", "themeGenerationSourceCoverDesc", "themeParkPickerDesc", "soraBackgroundSettings", "visualizerMode"] as const;

describe.each([['ja', ja], ['ko', ko]] as const)('%s visual appearance controls', (_language, bundle) => {
    it.each(visualAppearanceKeys)('translates %s while preserving placeholders', key => {
        expect(bundle.options[key].trim()).not.toBe('');
        expect(placeholders(bundle.options[key])).toEqual(placeholders(en.options[key]));
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s command palette interaction', (_language, bundle) => {
    it('covers all scalar labels and preserves executable options', () => {
        const pattern = /^(placeholder$|showAllCommands$|allCommands$|backToSearch$|destination$|close$|runPinnedCommand$|empty$|syncNotConfigured$|obsCssNoAsset$|run$|recognized$|preview|search|source|picker|queue|volume|sleepTimer|latticePosterTintPlaceholder$|subtitleSettings|gridViewCardsPlaceholder$|reduceMotionPlaceholder$|lyricExportPlaceholder$|fmMode|recommendationPreferencesPlaceholder$|group)/;
        const translated = bundle.commandPalette as Readonly<Record<string, unknown>>;
        for (const [key, label] of Object.entries(en.commandPalette)) {
            if (!pattern.test(key) || typeof label !== 'string') continue;
            const value = translated[key];
            expect(typeof value === 'string' && value.trim(), key).toBeTruthy();
            expect(placeholders(value as string), key).toEqual(placeholders(label));
            const syntax = (text: string) => (text.match(/--[a-z]+/g) ?? []).sort();
            expect(syntax(value as string), key).toEqual(syntax(label));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s library and execute-mode palette help', (_language, bundle) => {
    it.each(['idlePlaceholders', 'librarySuitePicker', 'libraryWallPicker', 'executeMode', 'syntax'] as const)('covers %s with the same interpolation variables', key => {
        const base = flattenLocale(en.commandPalette[key]);
        const translated = flattenLocale(bundle.commandPalette[key]);
        expect(Object.keys(translated).sort()).toEqual(Object.keys(base).sort());
        for (const [id, text] of Object.entries(base)) {
            expect(translated[id].trim(), id).not.toBe('');
            expect(placeholders(translated[id]), id).toEqual(placeholders(text));
        }
    });
    it('covers all search, navigation and library-wall controls', () => {
        const commands = bundle.commandPalette.commands as Readonly<Record<string, { title: string; description: string }>>;
        for (const [id, command] of Object.entries(en.commandPalette.commands)) {
            if (!/^(search-(current|local|navidrome)$|navigate-|library-suite|library-wall)/.test(id)) continue;
            expect(commands[id]?.title.trim(), id).toBeTruthy();
            expect(commands[id]?.description.trim(), id).toBeTruthy();
            expect(placeholders(commands[id].title)).toEqual(placeholders(command.title));
            expect(placeholders(commands[id].description)).toEqual(placeholders(command.description));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s visualizer picker and renderer controls', (_language, bundle) => {
    it('translates each picker explanation without changing its structure', () => {
        const base = flattenLocale(en.commandPalette.pickerDescription);
        const actual = flattenLocale(bundle.commandPalette.pickerDescription);
        expect(Object.keys(actual).sort()).toEqual(Object.keys(base).sort());
        for (const key of Object.keys(base)) {
            expect(actual[key].trim(), key).not.toBe('');
            expect(placeholders(actual[key]), key).toEqual(placeholders(base[key]));
        }
    });
    it('covers every Classic, Partita, Fume, Cappella, Tilt, Claddagh, Pendolo, Sonnet, Diorama, Lumiere, Tempera, Hanabi, Metaphor, Machi and Nebbia option', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        for (const [key, value] of Object.entries(en.options)) {
            if (!/^(classic|partita|fume|cappella|tilt|claddagh|pendolo|sonnet|diorama|lumiere|tempera|hanabi|metaphor|machi|nebbia)/.test(key) || typeof value !== 'string') continue;
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(value));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s player controls and tile-wall appearance', (_language, bundle) => {
    it('covers pointer visibility, tile-wall appearance and grid cards', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        for (const [key, value] of Object.entries(en.options)) {
            if (!/^(nativeBlurConfirmAction|autoHidePlayerChrome|autoHideCursorWithPlayerChrome|hideCursorWhenIdle|lattice|gridView)/.test(key) || typeof value !== 'string') continue;
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(value));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s connected playback settings', (_language, bundle) => {
    it('covers Stage, Now Playing, PlayerCap, Discord and OBS without changing connection instructions', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        for (const [key, value] of Object.entries(en.options)) {
            if (!/^(stage|enableStage|enableNowPlaying|nowPlaying|playerCap|regenerateStage|clearStage|discord|obs|regenerateObs)/.test(key) || typeof value !== 'string') continue;
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(value));
            for (const address of value.match(/(?:ws:\/\/)?localhost:\d+(?:\/api\/ws\/lyric)?/g) ?? []) {
                expect(translated, key).toContain(address);
            }
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s mod and Smart Beat settings', (_language, bundle) => {
    it('has localized mod permission and Smart Beat availability notices', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        const keys = [
            'enableModSystemDescSub', 'enableCommunityModsDesc', 'modSecretSessionOnly',
            'foliumMissingSelection', 'smartBeatDesc_on', 'smartBeatDesc_cached', 'smartBeatDesc_off',
            'beatFxUnavailable_noGpu', 'beatFxUnavailable_desktopOnly', 'beatEffectNeedsDrums',
        ] as const;
        for (const key of keys) {
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(en.options[key]));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s individual Smart Beat effects', (_language, bundle) => {
    it('covers each effect name, description and strength control', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        for (const [key, value] of Object.entries(en.options)) {
            if (!/^beatEffect(?:_|Part_)/.test(key) || typeof value !== 'string') continue;
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(value));
            for (const engine of ['beat_this', 'HTDemucs']) {
                if (value.includes(engine)) expect(translated, key).toContain(engine);
            }
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s Tune appearance and theme preferences', (_language, bundle) => {
    it('keeps font attribution, service names and distinct theme choices localized', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        const keys = [
            'tuneCharacter', 'tuneFontCredit', 'tuneSceneHint', 'tuneKeywordColorsHint', 'manualImportAiTheme',
            'invalidJsonFormat', 'preferCustomThemeDesc', 'autoSwitchSongThemeDesc', 'confirmClearAll',
            'useSystemProxyAIDesc', 'geminiApiKey',
        ] as const;
        for (const key of keys) {
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(en.options[key]));
        }
        for (const credit of ['Fusion Pixel Font', 'Ark Pixel', 'Galmuri', 'BoutiqueBitmap9x9', 'SIL Open Font License 1.1']) {
            expect(options.tuneFontCredit).toContain(credit);
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s video layer settings', (_language, bundle) => {
    it('covers all controls and distinguishes session-only file access and OBS limitations', () => {
        const options = bundle.options as Readonly<Record<string, unknown>>;
        for (const [key, value] of Object.entries(en.options)) {
            if (!/^(soraBlank|videoLayer)/.test(key) || typeof value !== 'string') continue;
            const translated = options[key];
            expect(typeof translated === 'string' && translated.trim(), key).toBeTruthy();
            expect(placeholders(translated as string), key).toEqual(placeholders(value));
        }
        expect(options.videoLayerLocalFileDesc).not.toEqual(options.videoLayerLocalFileSessionDesc);
        expect(options.videoLayerNotInExport).toContain('OBS');
    });
});

describe.each([["ja", ja], ["ko", ko]] as const)("%s module market localization", (_language, bundle) => {
    it("covers all market controls and permission disclosures without changing parameters", () => {
        const original = flattenLocale(en.mods.view);
        const localized = flattenLocale(bundle.mods.view);
        expect(Object.keys(localized).sort()).toEqual(Object.keys(original).sort());
        for (const [key, text] of Object.entries(original)) {
            expect(localized[key].trim(), key).not.toBe("");
            expect(placeholders(localized[key]), key).toEqual(placeholders(text));
            expect(localized[key].match(/@[a-z]+/g), key).toEqual(text.match(/@[a-z]+/g));
        }
    });
});

describe.each([["ja", ja], ["ko", ko]] as const)("%s Ponder interface", (_language, bundle) => {
    it.each(["navigation", "categories", "legend", "actions", "targets", "summaries"] as const)("covers all %s strings", section => {
        const original = flattenLocale(en.ponder[section]);
        const localized = flattenLocale(bundle.ponder[section]);
        expect(Object.keys(localized).sort()).toEqual(Object.keys(original).sort());
        for (const [key, text] of Object.entries(original)) {
            expect(localized[key].trim(), key).not.toBe("");
            expect(placeholders(localized[key]), key).toEqual(placeholders(text));
        }
    });
});

describe.each([['ja', ja], ['ko', ko]] as const)('%s performance test wording', (_language, bundle) => {
    it('uses the same benchmark name in first-run onboarding, the command palette, Settings and the benchmark window', () => {
        const name = bundle.perfCheck.title;
        const action = bundle.options.perfCheckRun;
        expect(bundle.options.perfCheck).toBe(name);
        expect(action).toContain(name);
        expect(bundle.ponder.onboarding.perfAction).toBe(action);
        expect(bundle.commandPalette.commands['perf-check-run'].title).toBe(action);
    });
});

it.each([['zh-TW', zhTW], ['ja', ja], ['ko', ko]] as const)(
    'matches every shipped renderer string for %s without falling back to English',
    (_language, bundle) => {
        const result = compareLocaleCoverage(en, bundle);
        expect(result).toMatchObject({
            translated: result.total,
            complete: true,
            missing: [],
            extra: [],
            blank: [],
            placeholders: [],
        });
    },
);
