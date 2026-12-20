import type {
    HifiMpvAudioParams,
    HifiOutputProbe,
    HifiPipewireFormat,
    HifiPipewireVolume,
    HifiSignalConversion,
    HifiSignalFormat,
    HifiSignalStage,
    HifiSystemCheck,
    HifiSystemReport,
} from '../../types/hifi';

// src/services/hifi/signalPathSystem.ts
// 訊號鏈路裡 mpv 之後的 PipeWire 那一級（system）：拿 Linux 上 pw-dump 的探測結果（HifiOutputProbe）和 mpv 交出的格式比，
// 逐項列出裝置取樣率、濾波鏈、流和裝置的軟體音量、同裝置上別的流、聲道。只照 PipeWire 報的原樣比，不推斷；
// 鏈路停在虛擬裝置（EasyEffects 這類）時只說到那裡為止，不替看不見的音效卡說什麼。
// DAC 實際收到什麼取樣率，要在實機上由人看 DAC 的指示確認。結論怎麼判在 signalPath.ts。

const positiveOrNull = (value: number | null | undefined): number | null => (
    typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
);

/** 音量算不算 100%：PipeWire 的音量是浮點，存取一次會有很小的誤差。 */
const UNITY_TOLERANCE = 1e-4;

const isUnity = (value: number) => Number.isFinite(value) && Math.abs(value - 1) <= UNITY_TOLERANCE;

/** 幾個線性音量寫成百分比，相同的只寫一次：[0.87, 0.87] → '87%'，[1, 0.5] → '100% / 50%'。 */
const percentText = (values: number[]): string => {
    const percents = [...new Set(values.filter(Number.isFinite).map(value => `${Math.round(value * 100)}%`))];
    return percents.join(' / ');
};

/**
 * rate 一項的 detail 為它時：鏈路停在沒有 link-group 的虛擬 sink（EasyEffects 這類）或沒接上音效卡的濾波鏈，
 * PipeWire 報不出聲音最後到了哪塊音效卡、以什麼取樣率執行。
 */
export const SYSTEM_DEVICE_UNKNOWN = 'unknown';

/** PipeWire 那一級是不是停在了虛擬裝置上、不知道真正的音效卡。 */
export const isSystemDeviceUnknown = (report: HifiSystemReport | null | undefined): boolean => Boolean(
    report?.checks.some(check => check.id === 'rate' && check.detail === SYSTEM_DEVICE_UNKNOWN),
);

/** 別的流裡來自 Folia 自己程序的那幾路，在說明裡這樣標出來（名字後面）。 */
export const OWN_STREAM_MARK = ' (Folia)';

/** 一條「同裝置上別的流」的說明裡有沒有 Folia 自己的流（Web 引擎的；Linux 上系統媒體控制不再放靜音保活）。 */
export const listsOwnStream = (detail: string | null) => Boolean(detail?.split(', ').some(name => name.endsWith(OWN_STREAM_MARK)));

/** PipeWire 的格式名 → 有效位寬：S16LE → 16、S24_32LE → 24、S32LE → 32、F32P → 32；認不出時為 null。 */
const pipewireFormatWidth = (format: string | null): number | null => {
    const match = /^[SUF](8|16|24|32|64)(?:_|LE|BE|P|$)/i.exec(format?.trim() ?? '');
    return match ? Number(match[1]) : null;
};

const formatOfPipewire = (format: HifiPipewireFormat): HifiSignalFormat => ({
    sampleRate: positiveOrNull(format.rate),
    bitDepth: pipewireFormatWidth(format.format),
    sampleFormat: format.format,
    channels: positiveOrNull(format.channels),
    dsdRate: null,
});

/**
 * 流上的音量：總音量、每聲道音量、軟體音量都要是 100%，也沒靜音，PipeWire 才沒在這路流上縮放取樣。
 * 流沒有 Props（讀不到音量）時不出這一項，不替它說沒縮放。
 */
const streamVolumeCheck = (volume: HifiPipewireVolume | null): HifiSystemCheck | null => {
    if (!volume) return null;
    const values = [
        ...(volume.volume === null ? [] : [volume.volume]),
        ...volume.channelVolumes,
        ...(volume.softVolumes ?? []),
    ];
    const muted = volume.mute || volume.softMute === true;
    const ok = !muted && values.every(isUnity);
    // 說明裡寫聽得出的那個數：每聲道音量乘總音量；它是 100% 而軟體音量不是時寫軟體音量。
    const effective = volume.channelVolumes.map(channel => channel * (volume.volume ?? 1));
    const shown = [effective, volume.softVolumes ?? [], values].find(list => list.some(value => !isUnity(value))) ?? values;
    return { id: 'streamVolume', ok, detail: ok ? null : muted ? '0%' : percentText(shown) };
};

/**
 * 裝置上的軟體音量：音效卡的硬體音量調不到的那部分由 PipeWire 在軟體里乘上去（softVolumes），那才改了取樣值；
 * 硬體音量（channelVolumes）是音效卡自己的事，不算。沒有 softVolumes 時也不出這一項。
 */
const deviceVolumeCheck = (volume: HifiPipewireVolume | null): HifiSystemCheck | null => {
    if (!volume || volume.softVolumes === null) return null;
    const muted = volume.softMute === true;
    const ok = !muted && volume.softVolumes.every(isUnity);
    return { id: 'deviceVolume', ok, detail: ok ? null : muted ? '0%' : percentText(volume.softVolumes) };
};

const filterName = (filter: HifiOutputProbe['filters'][number]) => filter.description || filter.name;

const filtersCheck = (probe: HifiOutputProbe): HifiSystemCheck => ({
    id: 'filters',
    ok: probe.filters.length === 0,
    detail: probe.filters.length === 0 ? null : probe.filters.map(filterName).join(', '),
});

/**
 * 探測讀到的 mpv 那路流的格式（PipeWire 報的取樣率、聲道）和 mpv 現在交出的對不上：那是 mpv 換格式之前的探測，
 * 拿它比會把舊的裝置取樣率說成一次重取樣。PipeWire 沒報的那一項不比。
 */
const isStaleProbe = (out: HifiMpvAudioParams, probe: HifiOutputProbe) => {
    const rate = positiveOrNull(probe.stream.format.rate);
    const channels = positiveOrNull(probe.stream.format.channels);
    return (rate !== null && rate !== out.samplerate) || (channels !== null && channels !== out.channelCount);
};

export type SystemFindings = {
    /** status 由 signalPath 按 conversions 定，和別的級同一條規則。 */
    stage: Omit<HifiSignalStage, 'status'>;
    report: HifiSystemReport;
    /** 裝置的取樣率和 mpv 交出的一樣。 */
    ratePasses: boolean;
};

/**
 * 鏈路停在虛擬 sink 或沒接上音效卡的濾波鏈（device 為 null、filters 不空）：聲音進了 EasyEffects 這類音效程式或虛擬裝置，
 * 之後到了哪塊音效卡、以什麼取樣率執行，PipeWire 的連線裡看不出來。取樣率一項記成不知道（不通過，結論是經過系統混音器），
 * 不替看不見的裝置說取樣率、聲道、裝置音量和別的流；流上的音量照報。
 */
const buildUnknownDeviceFindings = (probe: HifiOutputProbe): SystemFindings => {
    const checks: HifiSystemCheck[] = [
        { id: 'rate', ok: false, detail: SYSTEM_DEVICE_UNKNOWN },
        filtersCheck(probe),
    ];
    const streamVolume = streamVolumeCheck(probe.stream.volume);
    if (streamVolume) checks.push(streamVolume);
    const conversions: HifiSignalConversion[] = ['filter'];
    if (streamVolume && !streamVolume.ok) conversions.push('volume');
    return {
        stage: {
            id: 'system',
            conversions,
            format: null,
            detail: filterName(probe.filters[probe.filters.length - 1]),
        },
        report: {
            backend: 'pipewire',
            checks,
            deviceName: null,
            deviceRate: null,
            deviceFormat: null,
            allowedRates: probe.graph.allowedRates,
            forceRate: positiveOrNull(probe.graph.forceRate),
        },
        ratePasses: false,
    };
};

/**
 * mpv 之後 PipeWire 那一段：裝置的取樣率、聲道和 mpv 交出的對不對得上，途中有沒有濾波鏈，流和裝置上有沒有軟體音量，
 * 同一裝置上還有沒有別的流在放。只用在 mpv 走 pipewire / pulse 輸出的時候。探測找到了裝置時逐項比；鏈路停在虛擬裝置時
 * 只說到那裡（buildUnknownDeviceFindings）；沒連上任何地方、或者探測讀的是 mpv 換格式之前的流時為 null。
 */
export const buildSystemFindings = (out: HifiMpvAudioParams, probe: HifiOutputProbe): SystemFindings | null => {
    if (isStaleProbe(out, probe)) return null;
    const device = probe.device;
    if (!device) return probe.filters.length > 0 ? buildUnknownDeviceFindings(probe) : null;
    const deviceRate = positiveOrNull(device.format.rate);
    const deviceChannels = positiveOrNull(device.format.channels);
    const ratePasses = deviceRate !== null && deviceRate === out.samplerate;
    const checks: HifiSystemCheck[] = [
        { id: 'rate', ok: ratePasses, detail: ratePasses ? null : `${out.samplerate} → ${deviceRate ?? '?'}` },
        filtersCheck(probe),
    ];
    const streamVolume = streamVolumeCheck(probe.stream.volume);
    if (streamVolume) checks.push(streamVolume);
    const deviceVolume = deviceVolumeCheck(device.volume);
    if (deviceVolume) checks.push(deviceVolume);
    checks.push({
        id: 'otherStreams',
        ok: probe.otherStreams.length === 0,
        detail: probe.otherStreams.length === 0
            ? null
            : probe.otherStreams.map(stream => (stream.own ? `${stream.name}${OWN_STREAM_MARK}` : stream.name)).join(', '),
    });
    const channelsPass = deviceChannels === null || deviceChannels === out.channelCount;
    if (deviceChannels !== null) {
        checks.push({ id: 'channels', ok: channelsPass, detail: channelsPass ? null : `${out.channelCount} → ${deviceChannels}` });
    }

    const conversions: HifiSignalConversion[] = [];
    // PipeWire 沒報裝置的取樣率時不說它重取樣了：只說不知道（verdictDescription / systemRateHints 照這個判斷）。
    if (!ratePasses && deviceRate !== null) conversions.push('resample');
    if (!channelsPass) conversions.push('channels');
    if (probe.filters.length > 0) conversions.push('filter');
    // PipeWire 在流或裝置上乘了軟體音量：每個取樣都被縮放，這一級算改過。
    if (streamVolume?.ok === false || deviceVolume?.ok === false) conversions.push('volume');

    return {
        stage: {
            id: 'system',
            conversions,
            format: formatOfPipewire(device.format),
            detail: device.description || device.name,
        },
        report: {
            backend: 'pipewire',
            checks,
            deviceName: device.description || device.name,
            deviceRate,
            deviceFormat: device.format.format,
            allowedRates: probe.graph.allowedRates,
            forceRate: positiveOrNull(probe.graph.forceRate),
        },
        ratePasses,
    };
};
