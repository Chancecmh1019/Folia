import { describe, expect, it } from 'vitest';
import { VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS } from '@/components/visualizer/PreviewPlaceholder';
import { buildFixtureLines } from '@/components/perfCheck/perfCheckFixture';
import { buildMockLyrics } from '@/dev/mockSongAssets';
import { buildAiThemePrompt } from '@/components/modal/theme-park/aiThemeTransfer';
import { pickBuiltinThemeNames } from '@/utils/builtinTheme/themeNameTable';
import { pickBuiltinThemeDescriptions } from '@/utils/builtinTheme/themeDescriptionTable';
import type { CoverPalette } from '@/utils/builtinTheme/coverPaletteAnalysis';
import cinema from '@/components/scenes/cinema/entry';
import zhTW from '@/i18n/locales/zh-TW';
import { resolveFoliumLabel } from '@/mods/params/params';
import { resolveMarketCategoryLabel } from '@/mods/market/traditionalMarketText';

const simplified = /[编织实诗爱这场遥远梦为会测试词钟暂乐]/u;
const zhLine = '編織那沒有詩意，卻能將你帶到現實的神文之詩。';

describe('traditional Chinese in shipped visualizer demonstrations', () => {
    it('keeps the storyboard preview title, Chinese subtitle and backing vocals in Traditional Chinese', () => {
        const demo = VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS.default;
        expect(demo.title).toBe('神文之詩');
        expect(demo.lines[1].fullText).toBe('Weave that prosaic divine poem that leads you to reality.');
        expect(demo.lines[1].translation).toBe(zhLine);
        expect(demo.lines[1].backgroundVocal?.translation).toBe('當然，我依然愛你。');
        const Chinese = demo.lines[3];
        expect(Chinese.fullText).toBe(zhLine);
        expect(Chinese.words.map(word => word.text).join('')).toBe(zhLine);
        expect([Chinese.words[0].startTime, Chinese.words.at(-1)?.endTime]).toEqual([11.5, 14.4]);
        expect(demo.lines[0].fullText).toBe('詩情を持たずとも、あなたを現実へと導くその神文の詩を紡ぐ。');
    });

    it('never exposes the known Simplified Chinese glyphs in the two demos or benchmark', () => {
        for (const { title, lines } of Object.values(VIS_PLAYGROUND_PREVIEW_PLACEHOLDERS)) {
            expect(title).not.toMatch(simplified);
            for (const line of lines) {
                expect(line.translation ?? '').not.toMatch(simplified);
                expect(line.backgroundVocal?.translation ?? '').not.toMatch(simplified);
                if (!/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(line.fullText)) {
                    expect(line.fullText).not.toMatch(simplified);
                }
            }
        }
        expect(buildFixtureLines().map(line => line.translation ?? '').join('')).not.toMatch(simplified);
        expect(buildMockLyrics()).toContain('Folia 測試歌曲，完');
        expect(buildMockLyrics()).not.toMatch(simplified);
        expect(buildMockLyrics()).toContain('ひとつ');
    });

    it('localizes Simplified source labels in both market views and mod animation fallbacks', () => {
        const legacy = { 'zh-CN': '歌词动画', en: 'Lyric animation' };
        expect(resolveMarketCategoryLabel(legacy, 'zh-TW')).toBe('歌詞動畫');
        expect(resolveMarketCategoryLabel(legacy, 'zh')).toBe('歌詞動畫');
        expect(resolveMarketCategoryLabel(legacy, 'en')).toBe('Lyric animation');
        expect(resolveFoliumLabel(legacy, 'zh-TW', 'id')).toBe('歌詞動畫');
        expect(resolveFoliumLabel({ 'zh-CN': '歌词动画' }, 'en', 'id')).toBe('歌詞動畫');
        expect(resolveFoliumLabel({ ...legacy, ja: '図形アニメーション' }, 'ja-JP', 'id')).toBe('図形アニメーション');
    });

    it('uses 後 in both Traditional Chinese queue commands', () => {
        expect(zhTW.commandPalette.queueKeepOpen).toContain('切歌後');
        expect(zhTW.commandPalette.commands['queue-keep-open'].title).toContain('切歌後');
    });
});

it('uses Traditional Chinese for generated theme names, descriptions and prompt examples', () => {
    const palette = { baseHue: 15, baseSaturation: 0.5 } as CoverPalette;
    expect(pickBuiltinThemeNames(palette, () => 0).light).toBe('緋色破曉 Built-in');
    expect(pickBuiltinThemeDescriptions(palette, () => 0).light).toContain('陽光落在窗臺');
    const source = '一首使用者選擇的簡體歌詞：欢喜';
    const prompt = buildAiThemePrompt({ promptSourceText: source, isPureMusic: false, songTitle: '' });
    expect(prompt).toContain('Traditional Chinese (Taiwan)');
    expect(prompt).toContain('憂鬱破曉');
    expect(prompt).toContain('戴上耳機');
    expect(prompt).not.toContain('戴上耳机');
    expect(prompt).toContain(source);
});

it('ships cinema labels in the same four interface languages', () => {
    const { name, description, settings } = cinema.manifest;
    for (const label of [name, description, ...settings!.map(setting => setting.label)]) {
        if (!label || typeof label !== 'object') throw new Error('Cinema label is not a localized map');
        expect(Object.keys(label).sort()).toEqual(['en', 'ja', 'ko', 'zh-TW']);
    }
    expect(resolveFoliumLabel(name, 'zh-TW', 'cinema')).toBe('放映廳');
    expect(resolveFoliumLabel(settings![0].label, 'zh-TW', 'houseLights')).toBe('觀眾席照明');
});
