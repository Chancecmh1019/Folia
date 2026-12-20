import type { TFunction } from 'i18next';
import type { HifiSignalFormat, HifiSignalPath, HifiSignalStageId, HifiSystemCheck, HifiSystemCheckId } from '../../types/hifi';
import { OWN_STREAM_MARK, SYSTEM_DEVICE_UNKNOWN, isSystemDeviceUnknown, listsOwnStream } from '../../services/hifi/signalPathSystem';
import { formatChannels, formatSampleRate } from './hifiSignalText';

// src/components/hifi/hifiSystemText.ts
// 訊號鏈路面板裡 PipeWire 那一級（Linux）的文字：每項檢查一行，PipeWire 沒把裝置切到 mpv 的取樣率時按報來的資料推的原因，
// 和要放進 PipeWire 配置的那一行（issue #835）或要在終端執行的命令。這些只複述 PipeWire 報的狀態，從不說逐位直通。

const stageFormat = (path: HifiSignalPath, id: HifiSignalStageId): HifiSignalFormat | null => (
    path.stages.find(stage => stage.id === id)?.format ?? null
);

const findCheck = (path: HifiSignalPath, id: HifiSystemCheckId): HifiSystemCheck | null => (
    path.system?.checks.find(check => check.id === id) ?? null
);

/** 一路 Folia 自己的流的名字：本來就叫 Folia 的（Chromium 報的是應用名）照寫，別的名字後面註明來自 Folia。 */
const ownStreamName = (name: string, t: TFunction) => (/folia/i.test(name) ? name : t('hifi.signal.system.ownStream', { name }));

/** 「同裝置上別的流」那串名字：Folia 自己的流（signalPathSystem 在名字後面標了 OWN_STREAM_MARK）換成翻譯過的說法。 */
const streamNames = (detail: string | null, t: TFunction): string => (detail ?? '')
    .split(', ')
    .filter(Boolean)
    .map(name => (name.endsWith(OWN_STREAM_MARK) ? ownStreamName(name.slice(0, -OWN_STREAM_MARK.length), t) : name))
    .join(', ');

/**
 * PipeWire 那一級的一項檢查寫成一行，ok 時說沒問題的那一面，不 ok 時說它改了什麼。
 * 取樣率和聲道用 mpv 交出的（輸出級）和裝置的（system 級）格式寫，別的項把檢查裡不翻譯的補充（節點名、百分比）嵌進去。
 */
export const describeSystemCheck = (check: HifiSystemCheck, path: HifiSignalPath, t: TFunction, locale: string): string => {
    const output = stageFormat(path, 'output');
    const device = stageFormat(path, 'system');
    switch (check.id) {
        case 'rate': {
            // 鏈路停在虛擬裝置上：說到那裡為止，不說裝置以什麼取樣率執行。
            if (check.detail === SYSTEM_DEVICE_UNKNOWN) {
                return t('hifi.signal.system.rateVirtual', { name: path.stages.find(stage => stage.id === 'system')?.detail ?? '' });
            }
            const from = formatSampleRate(output?.sampleRate, t, locale);
            const to = formatSampleRate(path.system?.deviceRate ?? device?.sampleRate, t, locale);
            if (check.ok) return t('hifi.signal.system.rateOk', { rate: to ?? from ?? '' });
            return to && from ? t('hifi.signal.system.rateWarn', { from, to }) : t('hifi.signal.system.rateUnknown');
        }
        case 'filters':
            return check.ok ? t('hifi.signal.system.filtersOk') : t('hifi.signal.system.filtersWarn', { names: check.detail ?? '' });
        case 'streamVolume':
            return check.ok ? t('hifi.signal.system.streamVolumeOk') : t('hifi.signal.system.streamVolumeWarn', { volume: check.detail ?? '' });
        case 'deviceVolume':
            return check.ok ? t('hifi.signal.system.deviceVolumeOk') : t('hifi.signal.system.deviceVolumeWarn', { volume: check.detail ?? '' });
        case 'otherStreams':
            return check.ok ? t('hifi.signal.system.otherStreamsOk') : t('hifi.signal.system.otherStreamsWarn', { names: streamNames(check.detail, t) });
        case 'channels': {
            if (check.ok) return t('hifi.signal.system.channelsOk');
            const from = formatChannels(output?.channels, t);
            const to = formatChannels(device?.channels, t);
            return from && to ? t('hifi.signal.system.channelsWarn', { from, to }) : t('hifi.signal.system.channelsWarnPlain');
        }
    }
};

/** issue #835 裡那份 PipeWire 配置要列的取樣率；mpv 交出的不在裡面時（DSD 轉出的 352.8 kHz 這類）補上。 */
const SNIPPET_RATES = [44100, 48000, 88200, 96000, 176400, 192000];

/** 放進 ~/.config/pipewire/pipewire.conf.d/ 的那一行，讓 PipeWire 可以把裝置切到這些取樣率。 */
export const pipewireAllowedRatesSnippet = (rate: number | null = null): string => {
    const rates = typeof rate === 'number' && Number.isFinite(rate) && rate > 0 && !SNIPPET_RATES.includes(rate) ? [...SNIPPET_RATES, rate].sort((a, b) => a - b) : SNIPPET_RATES;
    return `context.properties = { default.clock.allowed-rates = [ ${rates.join(' ')} ] }`;
};

/** 取消 clock.force-rate 的命令：0 表示不強制。 */
export const PIPEWIRE_UNFORCE_RATE_COMMAND = 'pw-metadata -n settings 0 clock.force-rate 0';

export type HifiSystemHint = {
    /**
     * forced：clock.force-rate 把取樣率固定在了別的值上；notAllowed：allowed-rates 裡沒有 mpv 的取樣率；
     * busy：允許，但裝置上還有別的流在放（PipeWire 只在裝置空閒時切）；noSwitch：看不出原因（允許、也沒別的流，
     * 或者讀不到 allowed-rates）。
     */
    id: 'forced' | 'notAllowed' | 'busy' | 'noSwitch';
    text: string;
    /** 要使用者放進 PipeWire 配置的那一行；沒有時為 null。 */
    snippet: string | null;
    /** 要使用者在終端執行的命令；沒有時為 null。 */
    command: string | null;
};

/**
 * PipeWire 沒把裝置切到 mpv 的取樣率時，從報來的資料推一個最可能的原因和辦法。取樣率對上了、或者沒有探測時為空。
 * 只給一條：先是 clock.force-rate 強制了別的取樣率（不取消它別的都沒用），再是配置不允許，再是別的流佔著裝置，
 * 最後是看不出原因。鏈路停在虛擬裝置上時只看 force-rate：別的幾條要看裝置，而裝置看不見。
 */
export const systemRateHints = (path: HifiSignalPath, t: TFunction, locale: string): HifiSystemHint[] => {
    const report = path.system;
    const rateCheck = report ? findCheck(path, 'rate') : null;
    if (!report || !rateCheck || rateCheck.ok) return [];
    const mpvRate = stageFormat(path, 'output')?.sampleRate ?? null;
    const rate = formatSampleRate(mpvRate, t, locale) ?? '';
    if (mpvRate !== null && report.forceRate !== null && report.forceRate !== mpvRate) {
        return [{
            id: 'forced',
            text: t('hifi.signal.system.hintForced', { forced: formatSampleRate(report.forceRate, t, locale) ?? '', rate }),
            snippet: null,
            command: PIPEWIRE_UNFORCE_RATE_COMMAND,
        }];
    }
    // 鏈路停在虛擬裝置上，或 PipeWire 沒報裝置的取樣率：不知道裝置以什麼取樣率執行，不猜原因。
    if (isSystemDeviceUnknown(report) || report.deviceRate === null) return [];
    if (mpvRate !== null && report.allowedRates.length > 0 && !report.allowedRates.includes(mpvRate)) {
        return [{ id: 'notAllowed', text: t('hifi.signal.system.hintNotAllowed', { rate }), snippet: pipewireAllowedRatesSnippet(mpvRate), command: null }];
    }
    const others = findCheck(path, 'otherStreams');
    if (others && !others.ok) {
        const busy = t('hifi.signal.system.hintBusy', { names: streamNames(others.detail, t) });
        return [{
            id: 'busy',
            text: listsOwnStream(others.detail)
                ? t('hifi.signal.system.hintJoin', { first: busy, second: t('hifi.signal.system.hintBusyOwn') })
                : busy,
            snippet: null,
            command: null,
        }];
    }
    return [{
        id: 'noSwitch',
        text: t('hifi.signal.system.hintNoSwitch', { rate }),
        // 讀不到 allowed-rates 時不知道配置允不允許：把配置也給出來。
        snippet: report.allowedRates.length === 0 ? pipewireAllowedRatesSnippet(mpvRate) : null,
        command: null,
    }];
};
