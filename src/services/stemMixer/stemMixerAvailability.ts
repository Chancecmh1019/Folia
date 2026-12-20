import { gpuStemsOnScreenUsable, gpuStemsUsable } from '../analysis/beatThisGpu';
import { modelCanRun } from '../analysis/modelAvailability';
import type { StemMixerBlock } from '../../stores/useStemMixerStore';

// src/services/stemMixer/stemMixerAvailability.ts
// 分軌調音臺能不能在這臺機器上用：只走 GPU（htdemucs_gpu + WebGPU），不退到 CPU——CPU 版能跑但會持續佔滿
// 幾個核，第一版不做。音效視窗置灰、命令面板的可用性與播放端是同一個判斷。

/** 這臺機器的 GPU 分不了，或本次會話裡屏上分離太慢（beatThisGpu.ts）；能用時為 null。 */
export const stemMixerDeviceBlock = (): StemMixerBlock | null => {
    const canRun = typeof window !== 'undefined'
        && typeof window.electron?.getHtdemucsGpuWeights === 'function'
        && typeof navigator !== 'undefined' && 'gpu' in navigator
        && modelCanRun('htdemucs_gpu')
        && gpuStemsUsable();
    if (!canRun) return 'noGpu';
    return gpuStemsOnScreenUsable() ? null : 'tooSlow';
};

/** 此刻為什麼不能用（先看機器，再看 automix 與播放路線）；能用時為 null。 */
export const stemMixerBlock = ({ automix, hifi, external }: { automix: boolean; hifi: boolean; external: boolean }): StemMixerBlock | null => (
    stemMixerDeviceBlock() ?? (automix ? 'automix' : hifi ? 'hifi' : external ? 'external' : null)
);
