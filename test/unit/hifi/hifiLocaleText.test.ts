import { describe, expect, it } from 'vitest';
import en from '../../../src/i18n/locales/en';
import zhTW from '../../../src/i18n/locales/zh-TW';

// test/unit/hifi/hifiLocaleText.test.ts
// The HiFi texts that state facts, read from the shipped locales: the DoP warning says what a DAC
// without DoP really plays (a quiet hiss, not full-scale noise), the busy-device error holds on every
// platform, the engine choice says it only applies to local files and Navidrome and what mpv turns
// off, exclusive mode says it takes the system media controls away, and the per-platform advice and
// the labels the player surfaces and the settings page ask for exist in all three languages. The PipeWire texts say only what
// PipeWire reports, never bit-perfect, say Folia cannot confirm what the DAC receives, and send the reader
// to the DAC's own indicator or their ears.

const LOCALES = { en, 'zh-TW': zhTW } as const;

/** A dotted key read without the locale's type, so a key the type does not know yet reads as undefined. */
const read = (locale: object, key: string): unknown => key.split('.').reduce<unknown>(
    (node, part) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[part] : undefined),
    locale,
);

const KEYS = [
    'hifi.player.badgeChip',
    'hifi.signal.verdictDesc.sharedMixer',
    'hifi.signal.verdictDesc.sharedMixerExclusiveOn',
    'hifi.signal.verdictDesc.sharedMixerLinux',
    'hifi.signal.verdictDesc.notLoaded',
    'hifi.signal.outputDirect',
    'hifi.settings.deviceLinuxHint',
    'hifi.settings.deviceDirect',
    'hifi.settings.engine',
    'hifi.settings.engineDesc',
    'hifi.settings.engineWeb',
    'hifi.settings.engineMpv',
    'hifi.settings.engineMpvNotice',
    'hifi.signal.verdictShort.ratePassthrough',
    'hifi.signal.verdict.ratePassthrough',
    'hifi.signal.verdictDesc.ratePassthrough',
    'hifi.signal.verdictDesc.sharedMixerPipewire',
    'hifi.signal.verdictDesc.sharedMixerVirtual',
    'hifi.signal.stage.system',
    'hifi.signal.conversion.filter',
    'hifi.signal.conversion.filterPlain',
    'hifi.signal.conversion.volumePipewire',
    'hifi.signal.conversion.volumePipewirePlain',
    'hifi.signal.systemReported',
    ...[
        'checksLabel', 'rateOk', 'rateWarn', 'rateUnknown', 'rateVirtual', 'filtersOk', 'filtersWarn', 'streamVolumeOk', 'streamVolumeWarn',
        'deviceVolumeOk', 'deviceVolumeWarn', 'otherStreamsOk', 'otherStreamsWarn', 'ownStream', 'channelsOk', 'channelsWarn',
        'channelsWarnPlain', 'hintForced', 'hintNotAllowed', 'hintBusy', 'hintBusyOwn', 'hintJoin', 'hintNoSwitch', 'snippetLabel',
        'commandLabel', 'footnote',
    ].map(key => `hifi.signal.system.${key}`),
] as const;

/** One key in each locale. */
const textsOf = (key: string) => Object.fromEntries(Object.entries(LOCALES).map(([name, locale]) => [name, String(read(locale, key))])) as Record<keyof typeof LOCALES, string>;

describe('HiFi locale texts', () => {
    it.each(Object.keys(LOCALES))('has the HiFi texts the surfaces ask for in %s', (name) => {
        const locale = LOCALES[name as keyof typeof LOCALES];
        expect(KEYS.filter(key => typeof read(locale, key) !== 'string' || !(read(locale, key) as string).trim())).toEqual([]);
    });

    it('warns that a DAC without DoP plays a hiss, not full-scale noise', () => {
        // The DoP marker byte reads as about -27 dBFS at fs/2 and the DSD bits as about -48 dBFS of hiss.
        const warnings = Object.fromEntries(Object.entries(LOCALES).map(([name, locale]) => [name, String(read(locale, 'hifi.settings.dopWarning'))]));
        expect(warnings.en).not.toMatch(/full[- ]scale|loud/i);
        expect(warnings.en).toMatch(/hiss/i);
        expect(warnings['zh-TW']).not.toMatch(/滿幅|巨響|很響/);
        expect(warnings['zh-TW']).toMatch(/沙沙/);
    });

    it('says what holds a busy device on every platform, and does not offer exclusive mode as the way out', () => {
        // On Linux a busy ALSA hw: device is usually held by PipeWire, and the exclusive switch does not free it.
        const busy = Object.fromEntries(Object.entries(LOCALES).map(([name, locale]) => [name, String(read(locale, 'hifi.errors.DEVICE_BUSY'))]));
        expect(busy.en).not.toMatch(/exclusive/i);
        expect(busy.en).toMatch(/sound server/i);
        expect(busy.en).toMatch(/playback engine settings/);
        expect(busy['zh-TW']).not.toMatch(/獨佔/);
        expect(busy['zh-TW']).toMatch(/音訊服務/);
        expect(busy['zh-TW']).toMatch(/播放引擎設定/);
    });

    it('says the engine choice only applies to local files and Navidrome, and what mpv turns off', () => {
        const scope = textsOf('hifi.settings.engineDesc');
        expect(scope.en).toMatch(/only to local files and Navidrome/);
        expect(scope['zh-TW']).toMatch(/只對本地檔案和 Navidrome/);
        for (const text of Object.values(scope)) expect(text).toMatch(/Web Audio/);
        const notice = textsOf('hifi.settings.engineMpvNotice');
        for (const word of ['equalizer', 'ReplayGain', 'smart transitions', 'lyric video export']) expect(notice.en).toContain(word);
        for (const word of ["等化器", 'ReplayGain', "智慧過渡", "歌詞影片匯出"]) expect(notice['zh-TW']).toContain(word);
        expect(textsOf('hifi.settings.engineWeb')).toEqual({ en: 'Web Audio', 'zh-TW': 'Web Audio' });
        for (const text of Object.values(textsOf('hifi.settings.engineMpv'))) expect(text).toMatch(/^mpv/);
    });

    it('says exclusive mode takes the system media controls away (Windows and macOS: Linux has no switch)', () => {
        const exclusive = textsOf('hifi.settings.exclusiveDesc');
        expect(exclusive.en).toMatch(/system media controls are unavailable/);
        expect(exclusive['zh-TW']).toMatch(/系統媒體控制也不可用/);
        // The Linux note and the known-limits group are gone from the settings.
        for (const key of ['exclusiveLinuxNote', 'limitMediaControls', 'limitPipewireRateFoot', 'enable']) {
            expect(read(en, `hifi.settings.${key}`), key).toBeUndefined();
        }
    });

    it('names the direct mark as the device list shows it, at the front of a device name', () => {
        // HifiOutputGroup writes "<mark> · <name>"; the hints quote the mark as it reads there.
        const mark = textsOf('hifi.settings.deviceDirect');
        expect(mark.en).toBe('Direct');
        for (const key of ['hifi.settings.deviceLinuxHint', 'hifi.settings.deviceDirectNote', 'hifi.signal.verdictDesc.sharedMixerLinux']) {
            const texts = textsOf(key);
            expect(texts.en).toContain('marked Direct');
            expect(texts['zh-TW']).toContain(`「${mark['zh-TW']}」`);
        }
    });

    it('no longer tells Linux to turn on exclusive mode for a shared output', () => {
        expect(String(read(en, 'hifi.signal.verdictDesc.sharedMixer'))).not.toMatch(/linux|hw:/i);
        expect(String(read(en, 'hifi.signal.verdictDesc.sharedMixerLinux'))).not.toMatch(/exclusive/i);
    });
});

describe('HiFi PipeWire texts', () => {
    it('names rate passthrough after PipeWire and never as bit-perfect', () => {
        const title = textsOf('hifi.signal.verdict.ratePassthrough');
        expect(title.en).toBe('Sample rate passthrough (via PipeWire)');
        expect(title['zh-TW']).toBe("取樣率直通（經 PipeWire）");
        for (const key of ['hifi.signal.verdict.ratePassthrough', 'hifi.signal.verdictShort.ratePassthrough']) {
            const texts = textsOf(key);
            expect(texts.en).not.toMatch(/bit-perfect/i);
            expect(texts['zh-TW']).not.toMatch(/原生直通/);
        }
        // The sentence under it reads as PipeWire's report and says outright that this is not a bit-perfect check.
        const desc = textsOf('hifi.signal.verdictDesc.ratePassthrough');
        expect(desc.en).toMatch(/^According to PipeWire, /);
        expect(desc['zh-TW']).toMatch(/^按 PipeWire 的報告，/);
        expect(desc.en).toMatch(/not a bit-perfect check/);
        expect(desc['zh-TW']).toMatch(/不是對原生直通的確認/);
    });

    it('says the PipeWire step is only what PipeWire reports, that Folia cannot confirm what the DAC receives, and points at the DAC or the ears', () => {
        const footnote = textsOf('hifi.signal.system.footnote');
        expect(footnote.en).toBe("This is what PipeWire reports. Folia can only read what PipeWire reports and cannot confirm what your DAC receives: check your DAC's sample-rate indicator, or listen.");
        expect(footnote['zh-TW']).toBe("以上是 PipeWire 報告的狀態。Folia 只讀得到 PipeWire 報的內容，確認不了 DAC 實際收到的取樣率：請看 DAC 的取樣率指示，或者用耳朵聽。");
    });

    it('names the setting and the folder the config line goes in, and why a busy device does not switch', () => {
        const notAllowed = textsOf('hifi.signal.system.hintNotAllowed');
        for (const text of Object.values(notAllowed)) {
            expect(text).toContain('{{rate}}');
            expect(text).toContain('default.clock.allowed-rates');
            expect(text).toContain('~/.config/pipewire/pipewire.conf.d/');
        }
        expect(notAllowed.en).toMatch(/^PipeWire is not allowed to switch to \{\{rate\}\}: add it to default\.clock\.allowed-rates/);
        const busy = textsOf('hifi.signal.system.hintBusy');
        expect(busy.en).toMatch(/^PipeWire only switches rates while the device is idle; other streams are playing on it/);
        for (const text of Object.values(busy)) expect(text).toContain('{{names}}');
        // Linux has no media-controls keep-alive any more (main registers MPRIS): Folia's own stream is its web engine.
        for (const text of Object.values(textsOf('hifi.signal.system.hintBusyOwn'))) {
            expect(text).toMatch(/web/i);
            expect(text).not.toMatch(/MPRIS/);
        }
        // Two sentences in a row: a space between them, none in Chinese.
        const join = textsOf('hifi.signal.system.hintJoin');
        expect(join).toEqual({ en: '{{first}} {{second}}', 'zh-TW': '{{first}}{{second}}' });
    });

    it('names clock.force-rate and both rates in the forced hint, and the virtual device in its lines', () => {
        for (const text of Object.values(textsOf('hifi.signal.system.hintForced'))) {
            expect(text).toContain('clock.force-rate');
            expect(text).toContain('{{forced}}');
            expect(text).toContain('{{rate}}');
        }
        for (const text of Object.values(textsOf('hifi.signal.system.rateVirtual'))) {
            expect(text).toContain('{{name}}');
            expect(text).toMatch(/EasyEffects/);
        }
        for (const text of Object.values(textsOf('hifi.signal.verdictDesc.sharedMixerVirtual'))) {
            expect(text).toMatch(/EasyEffects/);
            expect(text).toMatch(/ALSA hw:/);
        }
        for (const text of Object.values(textsOf('hifi.signal.conversion.volumePipewire'))) expect(text).toContain('{{volume}}');
        // A virtual device is not said to resample, nor to be confirmed.
        const virtualTexts = [...Object.values(textsOf('hifi.signal.system.rateVirtual')), ...Object.values(textsOf('hifi.signal.verdictDesc.sharedMixerVirtual'))];
        for (const text of virtualTexts) expect(text).not.toMatch(/resampl|重取樣|confirm|確認|memastikan/i);
    });

    it('never words a PipeWire text as confirmed, verified or bit-perfect beyond saying it is not', () => {
        const keys = KEYS.filter(key => key.startsWith('hifi.signal.system.') || key.includes('atePassthrough') || key.includes('Pipewire') || key.includes('Virtual'));
        for (const key of keys) {
            const texts = textsOf(key);
            expect(texts.en, key).not.toMatch(/\bverified\b|\bconfirmed\b/i);
            expect(texts['zh-TW'], key).not.toMatch(/已確認|已驗證|逐位直通/);
            expect(texts.en.replace(/not a bit-perfect check|For bit-perfect output/g, ''), key).not.toMatch(/bit-perfect/i);
        }
    });
});
