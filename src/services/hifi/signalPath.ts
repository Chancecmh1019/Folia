import type {
    HifiDsdMode,
    HifiEngineState,
    HifiMpvAudioParams,
    HifiOutputProbe,
    HifiSignalConversion,
    HifiSignalFormat,
    HifiSignalPath,
    HifiSignalStage,
    HifiSignalStageStatus,
    HifiSignalVerdict,
    HifiSourceSpec,
} from '../../types/hifi';
import { isPipewireOutputDriver } from './hifiEngineRules';
import { buildSystemFindings } from './signalPathSystem';

// src/services/hifi/signalPath.ts
// 把源格式、mpv 解碼後的格式和實際送進音效卡的格式逐級比對，判斷這一路是不是逐位直通（bit-perfect）。
// Linux 上經 PipeWire 輸出、有 pw-dump 的探測結果時，再比 mpv 交出的格式和 PipeWire 報的裝置格式（system 一級，
// 在 signalPathSystem.ts）。那一級只是 PipeWire 自己報的狀態：DAC 實際收到什麼要在實機上由人確認，這裡從不據此判逐位直通。

export type SignalPathEngineState = Pick<
    HifiEngineState,
    'sourceKind' | 'audioParams' | 'audioOutParams' | 'currentAo' | 'audioDevice' | 'exclusive' | 'spdif' | 'volume' | 'track'
>;

export type SignalPathSettings = {
    exclusive: boolean;
    dsdMode: HifiDsdMode;
    softwareVolume: boolean;
    volume: number;
};

type SampleFormatKind = 'int' | 'float' | 'spdif' | 'other';

type SampleFormatInfo = {
    kind: SampleFormatKind;
    /** 去掉平面（planar）字尾後的名字：'s16p' → 's16'。 */
    base: string;
    /** 每個取樣的容器位寬。 */
    width: number | null;
};

const INTEGER_FORMAT = /^[su](8|16|24|32|64)$/;
const FLOAT_WIDTH: Record<string, number> = { float: 32, double: 64 };
/** DSD64/128/256/512 打成 DoP 後的 PCM 取樣率（44.1k 和 48k 兩族），位速率未知時用來認 DoP。 */
const DOP_SAMPLE_RATES = new Set([176400, 352800, 705600, 1411200, 192000, 384000, 768000, 1536000]);

/** 解析 mpv 的取樣格式名：s16 / s32 / float / double / u8，加 p 是平面版，spdif-* 是透傳碼流。 */
const parseSampleFormat = (format: string): SampleFormatInfo => {
    const name = format.trim().toLowerCase();
    if (name.startsWith('spdif')) return { kind: 'spdif', base: name, width: null };
    const base = name.endsWith('p') && (INTEGER_FORMAT.test(name.slice(0, -1)) || name.slice(0, -1) in FLOAT_WIDTH)
        ? name.slice(0, -1)
        : name;
    const integer = INTEGER_FORMAT.exec(base);
    if (integer) return { kind: 'int', base, width: Number(integer[1]) };
    if (base in FLOAT_WIDTH) return { kind: 'float', base, width: FLOAT_WIDTH[base] };
    return { kind: 'other', base, width: null };
};

const positiveOrNull = (value: number | null | undefined): number | null => (
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
);

const formatOfParams = (params: HifiMpvAudioParams, dsdRate: number | null = null): HifiSignalFormat => ({
    sampleRate: positiveOrNull(params.samplerate),
    bitDepth: parseSampleFormat(params.format).width,
    sampleFormat: params.format,
    channels: positiveOrNull(params.channelCount),
    dsdRate,
});

const stageStatus = (conversions: HifiSignalConversion[]): HifiSignalStageStatus => (
    conversions.some(conversion => conversion !== 'dop') ? 'converted' : 'passthrough'
);

const isDsdSource = (spec: HifiSourceSpec | null, state: SignalPathEngineState) => (
    Boolean(spec?.isDsd) || /^dsd/i.test(state.track?.codec ?? '')
);

/** 位速率：源格式裡有就用；否則 mpv 的 demux-samplerate 是按位元組計的（DSD64 為 352800），乘 8。 */
const dsdRateOf = (spec: HifiSourceSpec | null, state: SignalPathEngineState): number | null => {
    const fromSpec = positiveOrNull(spec?.dsdRate);
    if (fromSpec !== null) return fromSpec;
    const demuxRate = positiveOrNull(state.track?.demuxSamplerate);
    return demuxRate === null ? null : demuxRate * 8;
};

/**
 * DSD 以 DoP 送出：輸出格式名本身帶 dsd/dop/spdif；或者 audio-spdif=dsd 時，mpv 把 DSD 打進 24/32 位整數 PCM，
 * 取樣率是位速率的 1/16（DSD64 → 176400）。
 * 只看整數輸出會誤認：解碼端出浮點（floatp）說明 DSD 已經被轉成了 PCM；DoP 幀也不會再被重取樣，
 * 所以還要求解碼端和輸出端的取樣率相同。
 */
const isDopOutput = (
    input: HifiMpvAudioParams | null,
    out: HifiMpvAudioParams,
    spdif: string | null,
    dsdRate: number | null,
) => {
    if (/dsd|dop|spdif/i.test(out.format)) return true;
    if (spdif !== 'dsd') return false;
    if (!input || parseSampleFormat(input.format).kind === 'float') return false;
    if (input.samplerate !== out.samplerate) return false;
    const format = parseSampleFormat(out.format);
    if (format.kind !== 'int' || format.width === null || format.width < 24) return false;
    return dsdRate === null ? DOP_SAMPLE_RATES.has(out.samplerate) : out.samplerate * 16 === dsdRate;
};

/**
 * 整數格式只是在低位補零（s16→s24/s32、s24→s32）不改變任何一個取樣值，算直通。
 * 輸入的有效位寬取原始檔的位深：24 位 FLAC 被 mpv 解成 s32，送出 s24 也沒丟東西。
 */
const isLosslessFormatChange = (input: HifiMpvAudioParams, out: HifiMpvAudioParams, spec: HifiSourceSpec | null) => {
    const from = parseSampleFormat(input.format);
    const to = parseSampleFormat(out.format);
    if (from.base === to.base) return true;
    if (from.kind !== 'int' || to.kind !== 'int' || from.width === null || to.width === null) return false;
    const sourceBits = spec && !spec.isDsd ? positiveOrNull(spec.bitDepth) : null;
    const effectiveWidth = sourceBits !== null && sourceBits <= from.width ? sourceBits : from.width;
    return to.width >= effectiveWidth;
};

/**
 * 32 位浮點轉 s32：float32 只有 24 位有效數字，±1.0 以內乘 2³¹ 都落在整數上，數值不變；超過 0 dBFS 的截頂，
 * 低於約 -186 dBFS 的舍入。很多 USB DAC 獨佔時只收整數 PCM，mpv 只能這樣轉。轉 s24 / s16 會丟精度，不算這一種。
 */
const isFloatToS32 = (input: HifiMpvAudioParams, out: HifiMpvAudioParams) => (
    parseSampleFormat(input.format).base === 'float' && parseSampleFormat(out.format).base === 's32'
);

/** 浮點格式能原樣裝下的整數位數：float32 的尾數連隱含位 24 位，double 53 位。 */
const FLOAT_EXACT_BITS: Record<number, number> = { 32: 24, 64: 53 };

/**
 * 轉成浮點而每個取樣的數值不變：整數（源的有效位數不超過浮點的尾數，16 / 24 bit 轉 float、32 bit 轉 double）
 * 除以 2 的冪、float 轉 double，都落在浮點上，不捨入。資料格式變了，仍不算位元完美。
 */
const isExactToFloat = (input: HifiMpvAudioParams, out: HifiMpvAudioParams, spec: HifiSourceSpec | null) => {
    const from = parseSampleFormat(input.format);
    const to = parseSampleFormat(out.format);
    const exactBits = to.kind === 'float' && to.width !== null ? FLOAT_EXACT_BITS[to.width] : undefined;
    if (exactBits === undefined || from.width === null) return false;
    if (from.kind === 'float') return to.width! > from.width;
    if (from.kind !== 'int') return false;
    const sourceBits = spec && !spec.isDsd ? positiveOrNull(spec.bitDepth) : null;
    const effectiveWidth = sourceBits !== null && sourceBits <= from.width ? sourceBits : from.width;
    return effectiveWidth <= exactBits;
};

/** 認 --audio-exclusive 的驅動：開了獨佔就繞過系統混音器。Core Audio 開獨佔時 mpv 會改用 coreaudio_exclusive。 */
const EXCLUSIVE_CAPABLE_DRIVERS = new Set(['wasapi', 'coreaudio']);

/**
 * 輸出會不會經過系統混音器。Linux 上只有 ALSA 的 hw: 直連不經過：PulseAudio、PipeWire、JACK 不管獨佔與否都混音
 * （mpv 的 pipewire 輸出沒有獨佔，--audio-exclusive 對它不起作用，PipeWire 照樣重取樣到自己的工作取樣率再混音）。
 * 只有 WASAPI 和 Core Audio 看是否獨佔；別的有名字的驅動都算經過混音器；驅動還沒回報時先按是否獨佔推斷。
 */
const isSharedOutput = (ao: string | null, device: string | null, exclusive: boolean) => {
    const driver = (ao ?? '').trim().toLowerCase();
    if (driver === 'alsa') return !/^(alsa\/)?hw:/i.test(device ?? '');
    if (driver === 'coreaudio_exclusive') return false;
    if (!driver || EXCLUSIVE_CAPABLE_DRIVERS.has(driver)) return !exclusive;
    return true;
};

/**
 * mpv 的 volume 按三次方曲線換成增益，下發的是應用音量的立方根乘 100（selectHifiEngineConfig）：應用 50% 時 mpv 是 79.37。
 * 鏈路上顯示的是聽的人調的應用音量，即 (v/100)³·100，取整。
 */
const appVolumePercent = (mpvVolume: number) => Math.round(((mpvVolume / 100) ** 3) * 100);

const outputDetail = (ao: string | null, device: string | null): string | null => {
    if (!ao) return device;
    if (!device || device === 'auto') return ao;
    return device.startsWith(`${ao}/`) ? device : `${ao} ${device}`;
};

/**
 * 按 source → transport → decode → process → output 五級給出每一級的格式和改動，並給出整體結論。
 * probe 是 Linux 上 PipeWire 的探測結果：mpv 走 pipewire / pulse 輸出、探測找到了裝置（或鏈路停在虛擬裝置上）時，
 * output 之後再加一級 system，結論按 PipeWire 報的裝置取樣率判取樣率直通（rate-passthrough）或經過系統混音器；
 * 停在虛擬裝置上時不知道裝置的取樣率，判經過系統混音器。沒有 probe、或者 probe 讀的是 mpv 換格式之前的流時和以前完全一樣。
 */
export const buildSignalPath = (
    sourceSpec: HifiSourceSpec | null,
    mpvState: SignalPathEngineState | null,
    settings: SignalPathSettings,
    probe: HifiOutputProbe | null = null,
): HifiSignalPath => {
    const sourceStage: HifiSignalStage = {
        id: 'source',
        status: sourceSpec ? 'passthrough' : 'unknown',
        conversions: [],
        format: sourceSpec
            ? {
                sampleRate: sourceSpec.sampleRate,
                bitDepth: sourceSpec.bitDepth,
                sampleFormat: sourceSpec.codec,
                channels: sourceSpec.channels,
                dsdRate: sourceSpec.dsdRate,
            }
            : null,
        detail: sourceSpec?.codec ?? sourceSpec?.container ?? null,
    };

    if (!mpvState) {
        return {
            verdict: 'unknown',
            stages: [
                sourceStage,
                { id: 'transport', status: 'unknown', conversions: [], format: null, detail: null },
                { id: 'decode', status: 'unknown', conversions: [], format: null, detail: null },
                { id: 'process', status: 'unknown', conversions: [], format: null, detail: null },
                { id: 'output', status: 'unknown', conversions: [], format: null, detail: null },
            ],
            conversions: [],
            output: { ao: null, device: null, exclusive: settings.exclusive },
            system: null,
        };
    }

    const input = mpvState.audioParams;
    const out = mpvState.audioOutParams;
    const dsd = isDsdSource(sourceSpec, mpvState);
    const dsdRate = dsd ? dsdRateOf(sourceSpec, mpvState) : null;
    // audio-spdif 還沒回報時按設定推斷。
    const spdif = mpvState.spdif ?? (settings.dsdMode === 'dop' ? 'dsd' : null);
    const dop = dsd && out !== null && isDopOutput(input, out, spdif, dsdRate);

    const transportStage: HifiSignalStage = {
        id: 'transport',
        status: mpvState.sourceKind ? 'passthrough' : 'unknown',
        conversions: [],
        format: null,
        detail: mpvState.sourceKind === 'navidrome' ? 'format=raw' : null,
    };

    const decodeConversions: HifiSignalConversion[] = dsd && !dop && input ? ['dsd-to-pcm'] : [];
    const decodeStage: HifiSignalStage = {
        id: 'decode',
        status: input ? stageStatus(decodeConversions) : 'unknown',
        conversions: decodeConversions,
        format: input ? formatOfParams(input, dop ? dsdRate : null) : null,
        detail: mpvState.track?.decoder ?? mpvState.track?.codec ?? null,
    };

    // DoP 是透傳碼流，mpv 不對它做軟體音量；別的情況下 mpv 音量不是 100 也一樣改了取樣值。
    const volumeApplied = !dop && (settings.softwareVolume || (Number.isFinite(mpvState.volume) && mpvState.volume !== 100));
    const processConversions: HifiSignalConversion[] = volumeApplied ? ['volume'] : [];
    const processStage: HifiSignalStage = {
        id: 'process',
        status: volumeApplied ? 'converted' : 'bypassed',
        conversions: processConversions,
        format: null,
        detail: volumeApplied ? `${appVolumePercent(mpvState.volume)}%` : null,
    };

    const outputConversions: HifiSignalConversion[] = [];
    const shared = out !== null && isSharedOutput(mpvState.currentAo, mpvState.audioDevice, mpvState.exclusive);
    if (out && dop) {
        outputConversions.push('dop');
    } else if (out && input) {
        if (input.samplerate !== out.samplerate) outputConversions.push('resample');
        if (input.channelCount !== out.channelCount) outputConversions.push('channels');
        if (!isLosslessFormatChange(input, out, sourceSpec)) {
            outputConversions.push(isFloatToS32(input, out) ? 'float-to-int' : isExactToFloat(input, out, sourceSpec) ? 'to-float' : 'format');
        }
    }
    // 有 PipeWire 的探測時，「可能被系統混音器改動」換成 system 一級裡 PipeWire 報的實情。
    const system = out && input && !dop && probe && isPipewireOutputDriver(mpvState.currentAo)
        ? buildSystemFindings(out, probe)
        : null;
    if (shared && !dop && !system) outputConversions.push('shared-mixer');
    const outputStage: HifiSignalStage = {
        id: 'output',
        status: out && (input || dop) ? stageStatus(outputConversions) : 'unknown',
        conversions: outputConversions,
        format: out ? formatOfParams(out, dop ? dsdRate : null) : null,
        detail: outputDetail(mpvState.currentAo, mpvState.audioDevice),
    };

    const mpvConversions = [...decodeConversions, ...processConversions, ...outputConversions];
    const conversions = [...mpvConversions, ...(system?.stage.conversions ?? [])];
    const resolveVerdict = (): HifiSignalVerdict => {
        // 沒有實際輸出格式，或者沒有解碼格式可比，就判斷不了。
        if (!out || (!input && !dop)) return 'unknown';
        if (dop) return 'dop';
        if (mpvConversions.some(conversion => conversion !== 'shared-mixer')) return 'converted';
        // PipeWire 報的裝置取樣率和 mpv 交出的一樣：只說取樣率沒被 PipeWire 換掉。濾波鏈、音量、別的流只作提醒，不改結論
        // （徽標在它們沒過時不用強調色，見 signalPathTone）。
        if (system) return system.ratePasses ? 'rate-passthrough' : 'shared-mixer';
        if (shared) return 'shared-mixer';
        return 'bit-perfect';
    };

    const stages = [sourceStage, transportStage, decodeStage, processStage, outputStage];
    if (system) stages.push({ ...system.stage, status: stageStatus(system.stage.conversions) });

    return {
        verdict: resolveVerdict(),
        stages,
        conversions,
        output: { ao: mpvState.currentAo, device: mpvState.audioDevice, exclusive: mpvState.exclusive },
        system: system?.report ?? null,
    };
};
