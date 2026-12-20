import type { TFunction } from 'i18next';
import type {
    HifiSignalConversion,
    HifiSignalFormat,
    HifiSignalPath,
    HifiSignalStage,
    HifiSignalStageId,
    HifiSignalStageStatus,
    HifiSignalVerdict,
    HifiSystemCheck,
    HifiSystemCheckId,
} from '../../types/hifi';
import { isSystemDeviceUnknown } from '../../services/hifi/signalPathSystem';

// src/components/hifi/hifiSignalText.ts
// 訊號鏈路的文字：徽標上那一行、面板裡每一級的格式和改動。PipeWire 那一級的逐項檢查和「為什麼沒切取樣率」在 hifiSystemText.ts。
// 數字按介面語言寫，單位和措辭都走 i18n（hifi.signal.* / hifi.player.*）。

/**
 * accent：取樣原樣到達 DAC（逐位直通或 DoP），或者 PipeWire 報告它沒換取樣率（取樣率直通，圖示和逐位直通不同；
 * 徽標在 PipeWire 那一級有一項沒過時改用 muted，見 signalPathTone）；muted：別的情況。
 */
export type HifiVerdictTone = 'accent' | 'muted';

const VERDICT_KEY: Record<HifiSignalVerdict, string> = {
    'bit-perfect': 'bitPerfect',
    dop: 'dop',
    'rate-passthrough': 'ratePassthrough',
    converted: 'converted',
    'shared-mixer': 'sharedMixer',
    unknown: 'unknown',
};

const STAGE_KEY: Record<HifiSignalStageId, string> = {
    source: 'source',
    transport: 'transport',
    decode: 'decode',
    process: 'process',
    output: 'output',
    system: 'system',
};

const STATUS_KEY: Record<HifiSignalStageStatus, string> = {
    passthrough: 'passthrough',
    converted: 'converted',
    bypassed: 'bypassed',
    unknown: 'unknown',
};

const FLOAT_FORMAT = /^(float|double)p?$/i;
/** PipeWire 的浮點格式名：F32LE、F32P、F64… */
const PIPEWIRE_FLOAT_FORMAT = /^F(32|64)(LE|BE|P)?$/i;

/** 只換了取樣格式、每個取樣的數值不變的改動。 */
const VALUE_PRESERVING_CONVERSIONS: ReadonlySet<HifiSignalConversion> = new Set<HifiSignalConversion>(['float-to-int', 'to-float']);

/** mpv 一路（PipeWire 那一級之外）有改動，而且每一項都合 test。 */
const onlyMpvConversions = (path: HifiSignalPath, test: (conversion: HifiSignalConversion) => boolean) => {
    const conversions = path.stages.filter(stage => stage.id !== 'system').flatMap(stage => stage.conversions);
    return conversions.length > 0 && conversions.every(test);
};

/**
 * 「途中經過轉換」裡只有數值不變的格式轉換：mpv 一路的改動都是 float 轉 s32 或轉成浮點，PipeWire 那一級（有的話）也沒改動。
 * 結論仍是已轉換（格式和檔案不同，不算位元完美），但徽標和麵板頂上用提示圖示，不用警告圖示。
 */
export const isValuePreservingPath = (path: HifiSignalPath) => {
    if (path.verdict !== 'converted') return false;
    const systemConversions = path.stages.find(stage => stage.id === 'system')?.conversions ?? [];
    return onlyMpvConversions(path, conversion => VALUE_PRESERVING_CONVERSIONS.has(conversion)) && systemConversions.length === 0;
};

export const verdictTone = (verdict: HifiSignalVerdict): HifiVerdictTone => (
    verdict === 'bit-perfect' || verdict === 'dop' || verdict === 'rate-passthrough' ? 'accent' : 'muted'
);

/**
 * 徽標的顏色：按結論（verdictTone）；只有數值不變的格式轉換時和取樣率直通一樣用強調色（isValuePreservingPath）。
 * 這兩種情況下 PipeWire 那一級還有一項沒過（濾波器、音量、別的流、聲道），就不用強調色：聲音照樣可能被 PipeWire 改了。
 */
export const signalPathTone = (path: HifiSignalPath): HifiVerdictTone => {
    const valuePreserving = isValuePreservingPath(path);
    if ((path.verdict === 'rate-passthrough' || valuePreserving) && path.system?.checks.some(check => !check.ok)) return 'muted';
    return valuePreserving ? 'accent' : verdictTone(path.verdict);
};

/** 徽標和格子用的短說法：原生直通、原生 DSD、已轉換… */
export const verdictLabel = (verdict: HifiSignalVerdict, t: TFunction) => t(`hifi.signal.verdictShort.${VERDICT_KEY[verdict]}`);

/** 面板頂上那行大字。 */
export const verdictTitle = (verdict: HifiSignalVerdict, t: TFunction) => t(`hifi.signal.verdict.${VERDICT_KEY[verdict]}`);

/**
 * 大字下面那句說明。經過系統混音器時按平臺給出辦法：Linux 上獨佔開關不起作用，只有選標著“直連”的 ALSA hw: 裝置才繞過
 * PipeWire / PulseAudio；Windows、macOS 上獨佔沒開就讓它開啟，開著還在混音說明這個輸出裝置不認獨佔，得換一個。
 * platform 是 window.electron.platform（'win32'、'darwin'、'linux'），不知道時為 null。
 */
export const verdictDescription = (path: HifiSignalPath, t: TFunction, platform: string | null = null) => {
    if (path.verdict === 'shared-mixer') {
        // 鏈路停在虛擬裝置（EasyEffects 這類）上：PipeWire 報不出最後接到哪塊音效卡，不說它重取樣了。
        if (isSystemDeviceUnknown(path.system)) return t('hifi.signal.verdictDesc.sharedMixerVirtual');
        // 有 PipeWire 的探測時知道得更多：是 PipeWire 把這首重取樣了，原因寫在 PipeWire 那一級。
        // PipeWire 沒報裝置的取樣率：不推斷它重取樣了。
        if (path.system && path.system.deviceRate === null) return t('hifi.signal.verdictDesc.sharedMixerUnknownRate');
        if (path.system) return t('hifi.signal.verdictDesc.sharedMixerPipewire');
        if (platform === 'linux') return t('hifi.signal.verdictDesc.sharedMixerLinux');
        if (path.output.exclusive) return t('hifi.signal.verdictDesc.sharedMixerExclusiveOn');
    }
    // mpv 一路只把 32 位浮點轉成了 s32，或只是轉成了浮點：仍是「已轉換」，但說清楚數值沒變。PipeWire 那一級的改動另由那一級說。
    if (path.verdict === 'converted') {
        if (onlyMpvConversions(path, conversion => conversion === 'float-to-int')) return t('hifi.signal.verdictDesc.convertedFloatToInt');
        if (onlyMpvConversions(path, conversion => conversion === 'to-float')) return t('hifi.signal.verdictDesc.convertedToFloat');
    }
    return t(`hifi.signal.verdictDesc.${VERDICT_KEY[path.verdict]}`);
};

export const stageLabel = (id: HifiSignalStageId, t: TFunction) => t(`hifi.signal.stage.${STAGE_KEY[id]}`);

export const stageStatusLabel = (status: HifiSignalStageStatus, t: TFunction) => t(`hifi.signal.status.${STATUS_KEY[status]}`);

const usableNumber = (value: number | null | undefined): value is number => (
    typeof value === 'number' && Number.isFinite(value) && value > 0
);

/** 按介面語言寫數字（印尼語用逗號作小數點）；語言程式碼 Intl 不認時退回英文寫法。 */
const formatNumber = (value: number, locale: string, maximumFractionDigits = 3) => {
    const options = { maximumFractionDigits, useGrouping: false };
    try {
        return new Intl.NumberFormat(locale || 'en', options).format(value);
    } catch {
        return new Intl.NumberFormat('en', options).format(value);
    }
};

/** 96000 → '96 kHz'，44100 → '44.1 kHz'。 */
export const formatSampleRate = (hz: number | null | undefined, t: TFunction, locale: string): string | null => (
    usableNumber(hz) ? t('hifi.signal.sampleRate', { value: formatNumber(hz / 1000, locale) }) : null
);

/** 位速率 → DSD64 / DSD128…（44.1k 和 48k 兩族都按倍數叫）；不是整倍數時寫成 MHz。 */
export const formatDsdRate = (rate: number | null | undefined, t: TFunction, locale: string): string | null => {
    if (!usableNumber(rate)) return null;
    if (rate % 44100 === 0) return t('hifi.signal.dsdRate', { multiple: rate / 44100 });
    if (rate % 48000 === 0) return t('hifi.signal.dsdRate', { multiple: rate / 48000 });
    return t('hifi.signal.dsdRateMhz', { value: formatNumber(rate / 1_000_000, locale) });
};

export const formatBitDepth = (bits: number | null | undefined, t: TFunction): string | null => (
    usableNumber(bits) ? t('hifi.signal.bitDepth', { bits }) : null
);

/** mpv 的取樣格式寫成位寬：s32 → '32 bit'，floatp → '32 bit float'；認不出的格式名原樣給出。 */
export const formatSampleDepth = (format: HifiSignalFormat | null, t: TFunction): string | null => {
    if (!format) return null;
    const name = format.sampleFormat?.trim() ?? '';
    if (FLOAT_FORMAT.test(name)) {
        const bits = usableNumber(format.bitDepth) ? format.bitDepth : /^double/i.test(name) ? 64 : 32;
        return t('hifi.signal.floatDepth', { bits });
    }
    const pipewireFloat = PIPEWIRE_FLOAT_FORMAT.exec(name);
    if (pipewireFloat) return t('hifi.signal.floatDepth', { bits: Number(pipewireFloat[1]) });
    return formatBitDepth(format.bitDepth, t) ?? (name || null);
};

export const formatChannels = (count: number | null | undefined, t: TFunction): string | null => {
    if (!usableNumber(count)) return null;
    if (count === 1) return t('hifi.signal.channelsMono');
    if (count === 2) return t('hifi.signal.channelsStereo');
    return t('hifi.signal.channelsCount', { count });
};

/**
 * 一級的格式寫成一行，如 '96 kHz · 24 bit · Stereo'。原始檔這一級的位深來自檔案本身（sampleFormat 是編碼名），
 * DSD 源只寫 DSD64；解碼和輸出兩級按 mpv 的取樣格式寫位寬，DoP 時在前面加上 DSD 速率。
 */
export const formatStageFormat = (stage: HifiSignalStage, t: TFunction, locale: string): string | null => {
    const format = stage.format;
    if (!format) return null;
    const dsd = formatDsdRate(format.dsdRate, t, locale);
    const parts: (string | null)[] = stage.id === 'source'
        ? (dsd ? [dsd] : [formatSampleRate(format.sampleRate, t, locale), formatBitDepth(format.bitDepth, t)])
        : [dsd, formatSampleRate(format.sampleRate, t, locale), formatSampleDepth(format, t)];
    parts.push(formatChannels(format.channels, t));
    const text = parts.filter((part): part is string => Boolean(part)).join(' · ');
    return text || null;
};

const findStage = (path: HifiSignalPath, id: HifiSignalStageId) => path.stages.find(stage => stage.id === id) ?? null;

/**
 * 徽標裡的格式：取樣率取輸出級。位深只在 mpv 改過資料（已轉換）時取輸出級的取樣格式，那是 DAC 實際收到的；
 * 別的情況取原始檔的位深，原始檔的還不知道（沒讀完、讀不出、伺服器沒給）就不寫——mpv 解碼用的容器位寬不是檔案的位深，
 * 24 位 FLAC 會被解成 s32，寫出來就成了“32 bit”。DoP 寫 DSD64。什麼都不知道時為 null。
 */
export const formatBadgeFormat = (path: HifiSignalPath, t: TFunction, locale: string): string | null => {
    const source = findStage(path, 'source')?.format ?? null;
    const output = findStage(path, 'output')?.format ?? null;
    if (path.verdict === 'dop') {
        const dsd = formatDsdRate(output?.dsdRate ?? source?.dsdRate, t, locale);
        if (dsd) return dsd;
    }
    if (!output) return null;
    const rate = formatSampleRate(output.sampleRate, t, locale);
    const sourceBits = source && !usableNumber(source.dsdRate) && usableNumber(source.bitDepth) && source.bitDepth > 1
        ? formatBitDepth(source.bitDepth, t)
        : null;
    const depth = path.verdict === 'converted' ? formatSampleDepth(output, t) : sourceBits;
    const text = [rate, depth].filter((part): part is string => Boolean(part)).join(' / ');
    return text || null;
};

export type HifiBadgeText = {
    /** 地方夠時的全稱：'HiFi · 原生直通 · 96 kHz / 24 bit'。 */
    text: string;
    /** 放不下格式時的 'HiFi · 原生直通'。 */
    shortText: string;
    /** 最窄時的小牌子：只寫 'HiFi'，結論交給旁邊的圖示和顏色。 */
    chipText: string;
};

/**
 * 徽標的三種長短。deferred：恢復出來、還沒交給 mpv 載入的曲目，結論要等載入後才知道，三種都只寫 'HiFi'。
 */
export const formatHifiBadge = (
    path: HifiSignalPath,
    t: TFunction,
    locale: string,
    options: { deferred?: boolean } = {},
): HifiBadgeText => {
    const chipText = t('hifi.player.badgeChip');
    if (options.deferred) {
        return { text: chipText, shortText: chipText, chipText };
    }
    const verdict = verdictLabel(path.verdict, t);
    const format = formatBadgeFormat(path, t, locale);
    const shortText = t('hifi.player.badge', { verdict });
    return {
        text: format ? t('hifi.player.badgeWithFormat', { verdict, format }) : shortText,
        shortText,
        chipText,
    };
};

const findCheck = (path: HifiSignalPath, id: HifiSystemCheckId): HifiSystemCheck | null => (
    path.system?.checks.find(check => check.id === id) ?? null
);

/**
 * 把一處改動說成人話；有前後兩端的數值就帶上，如「重取樣：44.1 kHz → 48 kHz」。
 * stageId 是這處改動所在的那一級：PipeWire 那一級（system）的兩端是 mpv 交出的格式和裝置的格式，別的級是解碼和輸出。
 */
export const describeConversion = (
    conversion: HifiSignalConversion,
    path: HifiSignalPath,
    t: TFunction,
    locale: string,
    stageId: HifiSignalStageId | null = null,
): string => {
    const inSystem = stageId === 'system';
    const decoded = findStage(path, inSystem ? 'output' : 'decode')?.format ?? null;
    const output = findStage(path, inSystem ? 'system' : 'output')?.format ?? null;
    const between = (key: string, from: string | null, to: string | null) => (
        from && to ? t(`hifi.signal.conversion.${key}`, { from, to }) : t(`hifi.signal.conversion.${key}Plain`)
    );
    switch (conversion) {
        case 'resample':
            return between('resample', formatSampleRate(decoded?.sampleRate, t, locale), formatSampleRate(output?.sampleRate, t, locale));
        case 'format':
            return between('format', formatSampleDepth(decoded, t), formatSampleDepth(output, t));
        case 'float-to-int':
            return t('hifi.signal.conversion.floatToInt');
        case 'to-float':
            return between('toFloat', formatSampleDepth(decoded, t), formatSampleDepth(output, t));
        case 'channels':
            return between('channels', formatChannels(decoded?.channels, t), formatChannels(output?.channels, t));
        case 'dsd-to-pcm':
            return t('hifi.signal.conversion.dsdToPcm');
        case 'dop':
            return t('hifi.signal.conversion.dop');
        case 'volume': {
            if (inSystem) {
                // PipeWire 那一級：流上和裝置上沒過的軟體音量（'87%'、'93%'）。
                const volume = (['streamVolume', 'deviceVolume'] as const)
                    .map(id => findCheck(path, id))
                    .filter((check): check is HifiSystemCheck => Boolean(check && !check.ok && check.detail))
                    .map(check => check.detail)
                    .join(', ');
                return volume ? t('hifi.signal.conversion.volumePipewire', { volume }) : t('hifi.signal.conversion.volumePipewirePlain');
            }
            const volume = findStage(path, 'process')?.detail ?? null;
            return volume ? t('hifi.signal.conversion.volume', { volume }) : t('hifi.signal.conversion.volumePlain');
        }
        case 'shared-mixer':
            return t('hifi.signal.conversion.sharedMixer');
        case 'filter': {
            const names = findCheck(path, 'filters')?.detail ?? null;
            return names ? t('hifi.signal.conversion.filter', { names }) : t('hifi.signal.conversion.filterPlain');
        }
    }
};

/**
 * DoP 打包原樣送達，32 位浮點轉 s32（只截超過 0 dBFS 的）和轉成浮點時數值不變，用不警示的顏色；別的改動都改了資料或交給了系統混音器。
 */
export const isConversionLossless = (conversion: HifiSignalConversion) => (
    conversion === 'dop' || VALUE_PRESERVING_CONVERSIONS.has(conversion)
);

/**
 * 每一級格式之外的一句說明：傳輸看來源（本機曲庫還是 Navidrome 原檔案），處理級說繞過了什麼，輸出級說獨佔還是共享。
 * 沒什麼可說時為 null。platform 同 verdictDescription。
 */
export const describeStage = (
    stage: HifiSignalStage,
    path: HifiSignalPath,
    origin: 'local' | 'navidrome' | null,
    t: TFunction,
    platform: string | null = null,
): string | null => {
    if (stage.id === 'transport' && origin) {
        return t(origin === 'navidrome' ? 'hifi.signal.transportNavidrome' : 'hifi.signal.transportLocal');
    }
    if (stage.id === 'process' && stage.status === 'bypassed') return t('hifi.signal.processBypassed');
    if (stage.id === 'output' && stage.status !== 'unknown') {
        // 只看這一級實際有沒有經過系統混音器，不看獨佔開關：PipeWire、PulseAudio 開著獨佔也照樣混音，
        // ALSA 的 hw: 直連關著獨佔也不經過混音器。Linux 上沒有獨佔這回事，不經過混音器就是直連了裝置。
        // 有 PipeWire 那一級時，混音器的事寫在那一級裡，這一級不再標改動，但輸出照樣是共享的。
        if (stage.conversions.includes('shared-mixer') || path.system) return t('hifi.signal.outputShared');
        return t(platform === 'linux' ? 'hifi.signal.outputDirect' : 'hifi.signal.outputExclusive');
    }
    if (stage.id === 'system') return t('hifi.signal.systemReported');
    return null;
};
