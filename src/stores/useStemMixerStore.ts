import { create } from 'zustand';

import { getStoredBoolean, getStoredString, setStoredBoolean, setStoredString } from './storagePrimitives';

// src/stores/useStemMixerStore.ts
// 分軌調音臺的設定與狀態：總開關、四條分軌（鼓、貝斯、其他、人聲）的強度 0.0–2.0×，以及播放端此刻的狀態
// （services/stemMixer/useStemMixer.ts 寫，音效視窗的「分軌調音臺」一節讀）。
//
// 開關與強度存著，換歌不復位：伴奏、只聽人聲這類用法是一整段時間的，不是一首歌的。狀態不存。
// 與 automix 互斥由播放端判斷（automix 開著時調音臺不接管，見 useStemMixer.ts），這裡不去改 automix 的開關。

const STEM_MIXER_ENABLED_KEY = 'folia_stem_mixer_enabled';
const STEM_MIXER_GAINS_KEY = 'folia_stem_mixer_gains';

export const STEM_MIXER_GAIN_MIN = 0;
export const STEM_MIXER_GAIN_MAX = 2;
export const STEM_MIXER_GAIN_DEFAULT = 1;
/** 順序同模型的四個音源。 */
export const STEM_MIXER_STEMS = ['drums', 'bass', 'other', 'vocals'] as const;
export type StemMixerStem = typeof STEM_MIXER_STEMS[number];
export type StemMixerGains = readonly [number, number, number, number];

export const DEFAULT_STEM_MIXER_GAINS: StemMixerGains = [1, 1, 1, 1];

export type StemMixerPreset = 'reset' | 'karaoke' | 'vocals';
export const STEM_MIXER_PRESETS: Record<StemMixerPreset, StemMixerGains> = {
    reset: DEFAULT_STEM_MIXER_GAINS,
    karaoke: [1, 1, 1, 0],
    vocals: [0, 0, 0, 1],
};

/**
 * 為什麼調音臺此刻不能用：automix 開著、HiFi 或外部播放器在放、這臺機器的 GPU 分不了（沒有 WebGPU 或模型、
 * 或本次會話裡屏上分離太慢）。
 */
export type StemMixerBlock = 'automix' | 'hifi' | 'external' | 'noGpu' | 'tooSlow';

export type StemMixerStatus =
    | { phase: 'off' }
    | { phase: 'blocked'; block: StemMixerBlock }
    /** 開著，還沒開始放（還沒播放過，或這首沒有可讀的音訊）。 */
    | { phase: 'waiting' }
    /** 正在分，播放頭這裡還沒有分軌（放的是原曲）。 */
    | { phase: 'separating' }
    /** 播放頭這裡有分軌，調音臺在起作用。 */
    | { phase: 'ready' }
    /** 分好了，但元素放的不是分離的那個音源（或不是 1.0× 速度）：放的是原曲。 */
    | { phase: 'notFollowing' }
    /** 超過調音臺的時長上限（services/stemMixer/stemMixerTask.ts 的 STEM_MIXER_MAX_SECONDS）：不分。 */
    | { phase: 'tooLong' }
    /** 這首讀不到或分不了，重試也沒成：放的是原曲（跳轉時再試）。`reason` 是最後一次失敗的原因。 */
    | { phase: 'failed'; reason: StemMixerFailure };

/**
 * 分軌調音臺分不了這首的原因（音效視窗按它說明）：
 * - notCached：讀不到音訊，線上歌沒快取、也沒有能讀的播放地址；
 * - unreadable：有地址或檔案，但讀不下來（請求失敗、回的不是音訊、檔案沒了）；
 * - preview：只有試聽片段，不是整首，不分；
 * - decode：讀到了，解碼不了；
 * - gpu：某段在 GPU 上沒分出來；
 * - player：播放端（worklet）沒載入上，或最後一次沒收下分好的塊。
 */
export type StemMixerFailure = 'notCached' | 'unreadable' | 'preview' | 'decode' | 'gpu' | 'player';

export const clampStemMixerGain = (value: number): number => (
    Number.isFinite(value) ? Math.min(STEM_MIXER_GAIN_MAX, Math.max(STEM_MIXER_GAIN_MIN, Math.round(value * 100) / 100)) : STEM_MIXER_GAIN_DEFAULT
);

const readStoredGains = (): StemMixerGains => {
    try {
        const parsed: unknown = JSON.parse(getStoredString(STEM_MIXER_GAINS_KEY, ''));
        if (Array.isArray(parsed) && parsed.length === 4 && parsed.every(v => typeof v === 'number')) {
            return parsed.map(clampStemMixerGain) as unknown as StemMixerGains;
        }
    } catch { /* 沒存過或壞了：預設 */ }
    return DEFAULT_STEM_MIXER_GAINS;
};

export type StemMixerState = {
    stemMixerEnabled: boolean;
    stemMixerGains: StemMixerGains;
    stemMixerStatus: StemMixerStatus;
    handleToggleStemMixer: (enable: boolean) => void;
    /** 拖動中：立刻聽到，不存；鬆手時 `handleCommitStemMixerGains` 存下。 */
    handleSetStemMixerGain: (stem: StemMixerStem, value: number) => void;
    handleCommitStemMixerGains: () => void;
    handleApplyStemMixerPreset: (preset: StemMixerPreset) => void;
    setStemMixerStatus: (status: StemMixerStatus) => void;
};

const writeGains = (gains: StemMixerGains) => setStoredString(STEM_MIXER_GAINS_KEY, JSON.stringify(gains));

export const useStemMixerStore = create<StemMixerState>((set, get) => ({
    stemMixerEnabled: getStoredBoolean(STEM_MIXER_ENABLED_KEY, false),
    stemMixerGains: readStoredGains(),
    stemMixerStatus: { phase: 'off' },
    handleToggleStemMixer: (enable) => {
        setStoredBoolean(STEM_MIXER_ENABLED_KEY, enable);
        set({ stemMixerEnabled: enable });
    },
    handleSetStemMixerGain: (stem, value) => {
        const index = STEM_MIXER_STEMS.indexOf(stem);
        if (index < 0) return;
        const next = [...get().stemMixerGains] as [number, number, number, number];
        next[index] = clampStemMixerGain(value);
        set({ stemMixerGains: next });
    },
    handleCommitStemMixerGains: () => writeGains(get().stemMixerGains),
    handleApplyStemMixerPreset: (preset) => {
        const next = STEM_MIXER_PRESETS[preset];
        writeGains(next);
        set({ stemMixerGains: next });
    },
    setStemMixerStatus: (status) => {
        const before = get().stemMixerStatus;
        if (JSON.stringify(before) === JSON.stringify(status)) return;
        set({ stemMixerStatus: status });
    },
}));
