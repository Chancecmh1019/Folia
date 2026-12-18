import { describe, expect, it } from 'vitest';
import en from '@/i18n/locales/en';
import zhTW from '@/i18n/locales/zh-TW';
import { APP_LANGUAGE_LABELS } from '@/i18n/languageLabels';
import { flattenLocale } from '@/i18n/config';
import { compareLocaleCoverage } from '../../../dev/i18n/localeCoverage.mjs';
import { toTaiwanRaw, toTaiwanTraditional, toFormalTaiwanTraditional } from '../../../dev/i18n/localeTextRewrite.mjs';
import { TRADITIONAL_TERM_OVERRIDES } from '../../../dev/i18n/traditionalTerms.mjs';

const flat = flattenLocale(zhTW);
const values = Object.values(flat);

describe('Traditional Chinese catalog', () => {
    it('matches the English key set and preserves every interpolation variable', () => {
        const result = compareLocaleCoverage(en, zhTW);
        expect({ missing: result.missing, extra: result.extra, placeholders: result.placeholders, blank: result.blank })
            .toEqual({ missing: [], extra: [], placeholders: [], blank: [] });
    });

    it('does not display simplified-only glyphs in first-party interface copy', () => {
        const simplifiedOnly = /[为这来说时国东门马鸟见贝车书长开关语应题让种样绝对级别单双击务员实现运]/;
        expect(Object.entries(flat).filter(([, value]) => simplifiedOnly.test(value)).map(([key]) => key)).toEqual([]);
    });

    it('uses Taiwan terminology and an autonym in the language menu', () => {
        expect(TRADITIONAL_TERM_OVERRIDES.map(([from]) => from).filter(from => values.some(value => value.includes(from)))).toEqual([]);
        expect(APP_LANGUAGE_LABELS['zh-TW']).toBe('繁體中文');
    });
});

describe('Traditional Chinese conversion for imported material', () => {
    it('converts Simplified text and applies formal terms without changing them twice', () => {
        expect(toTaiwanRaw('简体中文')).toBe('簡體中文');
        expect(toFormalTaiwanTraditional('请检查你的网络设置')).toBe('請檢查您的網路設定');
        const once = toTaiwanTraditional('播放列表与曲目列表');
        expect(once).toBe('播放清單與曲目清單');
        expect(toTaiwanTraditional(once)).toBe(once);
    });

    it.each(['Folia', 'Now Playing', 'Sync Server', 'v{{version}}', ''])('keeps technical text %j', text => {
        expect(toTaiwanTraditional(text)).toBe(text);
    });
});
