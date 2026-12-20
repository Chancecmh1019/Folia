import { create } from 'zustand';
import type { HifiDsdMode, HifiEngineConfig } from '../types/hifi';
import { getStoredBoolean, getStoredString, removeStoredKey, setStoredBoolean, setStoredString } from './storagePrimitives';

// src/stores/useHifiSettingsStore.ts
// HiFi（mpv）後端的設定：開關、mpv 路徑、輸出裝置、獨佔、DSD 方式、Navidrome 是否走 HiFi、軟體音量。
// 主程序不讀這些鍵：渲染端用 selectHifiEngineConfig 拼出 HifiEngineConfig，經 window.electron.hifi.configure 下發。

export const HIFI_ENABLED_KEY = 'folia_hifi_enabled';

/** 手動指定的 mpv 執行檔；空表示自動檢測。 */
export const HIFI_MPV_PATH_KEY = 'folia_hifi_mpv_path';

/** mpv 的 audio-device 值，'auto' 跟隨系統預設裝置。 */
export const HIFI_AUDIO_DEVICE_KEY = 'folia_hifi_audio_device';

/** 選裝置時的顯示名，裝置拔掉後設定頁仍能說出之前選的是哪個。 */
export const HIFI_AUDIO_DEVICE_LABEL_KEY = 'folia_hifi_audio_device_label';

export const HIFI_EXCLUSIVE_KEY = 'folia_hifi_exclusive';

/** 'pcm' 或 'dop'。預設 pcm：不支援 DoP 的 DAC 收到 DoP 放出的是沙沙的噪聲而不是音樂，MPD 也預設關。 */
export const HIFI_DSD_MODE_KEY = 'folia_hifi_dsd_mode';

/** Navidrome 歌曲是否也走 HiFi（以 format=raw 拉原始文件）。 */
export const HIFI_NAVIDROME_KEY = 'folia_hifi_navidrome';

/** 開啟後 mpv 跟隨應用音量，代價是這一路不再 bit-perfect。 */
export const HIFI_SOFTWARE_VOLUME_KEY = 'folia_hifi_software_volume';

/** “HiFi 下音量固定 100%” 的確認已經點過一次。 */
export const HIFI_VOLUME_CONFIRMED_KEY = 'folia_hifi_volume_confirmed';

const DEFAULT_AUDIO_DEVICE = 'auto';

const readStoredDsdMode = (): HifiDsdMode => (
    getStoredString(HIFI_DSD_MODE_KEY, 'pcm') === 'dop' ? 'dop' : 'pcm'
);

export type HifiSettingsState = {
    /** 關時所有歌都走 Web 引擎。 */
    enabled: boolean;
    /** 空串表示自動檢測。 */
    mpvPath: string;
    audioDevice: string;
    audioDeviceLabel: string;
    exclusive: boolean;
    dsdMode: HifiDsdMode;
    navidrome: boolean;
    softwareVolume: boolean;
    volumeConfirmed: boolean;
    setEnabled: (enabled: boolean) => void;
    /** null 或空串回到自動檢測。 */
    setMpvPath: (path: string | null) => void;
    /** 空的 name 回到 'auto'。 */
    setAudioDevice: (name: string, label: string) => void;
    setExclusive: (exclusive: boolean) => void;
    setDsdMode: (mode: HifiDsdMode) => void;
    setNavidrome: (enabled: boolean) => void;
    setSoftwareVolume: (enabled: boolean) => void;
    setVolumeConfirmed: (confirmed: boolean) => void;
};

export const useHifiSettingsStore = create<HifiSettingsState>((set) => ({
    enabled: getStoredBoolean(HIFI_ENABLED_KEY, false),
    mpvPath: getStoredString(HIFI_MPV_PATH_KEY, ''),
    audioDevice: getStoredString(HIFI_AUDIO_DEVICE_KEY, DEFAULT_AUDIO_DEVICE),
    audioDeviceLabel: getStoredString(HIFI_AUDIO_DEVICE_LABEL_KEY, ''),
    exclusive: getStoredBoolean(HIFI_EXCLUSIVE_KEY, true),
    dsdMode: readStoredDsdMode(),
    navidrome: getStoredBoolean(HIFI_NAVIDROME_KEY, true),
    softwareVolume: getStoredBoolean(HIFI_SOFTWARE_VOLUME_KEY, false),
    volumeConfirmed: getStoredBoolean(HIFI_VOLUME_CONFIRMED_KEY, false),

    setEnabled: (enabled) => {
        setStoredBoolean(HIFI_ENABLED_KEY, enabled);
        set({ enabled });
    },
    setMpvPath: (path) => {
        const mpvPath = path?.trim() ? path : '';
        if (mpvPath) {
            setStoredString(HIFI_MPV_PATH_KEY, mpvPath);
        } else {
            removeStoredKey(HIFI_MPV_PATH_KEY);
        }
        set({ mpvPath });
    },
    setAudioDevice: (name, label) => {
        const audioDevice = name || DEFAULT_AUDIO_DEVICE;
        const audioDeviceLabel = audioDevice === DEFAULT_AUDIO_DEVICE ? '' : label;
        setStoredString(HIFI_AUDIO_DEVICE_KEY, audioDevice);
        if (audioDeviceLabel) {
            setStoredString(HIFI_AUDIO_DEVICE_LABEL_KEY, audioDeviceLabel);
        } else {
            removeStoredKey(HIFI_AUDIO_DEVICE_LABEL_KEY);
        }
        set({ audioDevice, audioDeviceLabel });
    },
    setExclusive: (exclusive) => {
        setStoredBoolean(HIFI_EXCLUSIVE_KEY, exclusive);
        set({ exclusive });
    },
    setDsdMode: (mode) => {
        const dsdMode: HifiDsdMode = mode === 'dop' ? 'dop' : 'pcm';
        setStoredString(HIFI_DSD_MODE_KEY, dsdMode);
        set({ dsdMode });
    },
    setNavidrome: (enabled) => {
        setStoredBoolean(HIFI_NAVIDROME_KEY, enabled);
        set({ navidrome: enabled });
    },
    setSoftwareVolume: (enabled) => {
        setStoredBoolean(HIFI_SOFTWARE_VOLUME_KEY, enabled);
        set({ softwareVolume: enabled });
    },
    setVolumeConfirmed: (confirmed) => {
        setStoredBoolean(HIFI_VOLUME_CONFIRMED_KEY, confirmed);
        set({ volumeConfirmed: confirmed });
    },
}));

/** 0–1 之間；非有限數按 0 算：軟體音量下寧可無聲，也不要滿音量。 */
const clampUnit = (value: number) => (Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0);

/**
 * 把設定拼成下發給主程序的 HifiEngineConfig。
 *
 * appVolume 是應用音量（useAudioSettingsStore.volume），0–1，Web 引擎把它直接當線性增益用。mpv 的 volume 卻按三次方
 * 曲線換成增益（50 → 0.125）：下發的是它的立方根乘 100、不取整，mpv 那邊的增益就和 Web 引擎一樣等於應用音量。
 * 超出 0–1 的夾回來。muted 是應用裡的靜音，單獨下發，不折進音量：不開軟體音量時它也要能讓 mpv 靜音。
 */
export const selectHifiEngineConfig = (
    state: Pick<HifiSettingsState, 'mpvPath' | 'audioDevice' | 'exclusive' | 'dsdMode' | 'softwareVolume'>,
    appVolume: number,
    muted: boolean,
): HifiEngineConfig => ({
    mpvPath: state.mpvPath.trim() ? state.mpvPath : null,
    audioDevice: state.audioDevice || DEFAULT_AUDIO_DEVICE,
    exclusive: state.exclusive,
    dsdMode: state.dsdMode === 'dop' ? 'dop' : 'pcm',
    softwareVolume: state.softwareVolume,
    volume: Math.cbrt(clampUnit(appVolume)) * 100,
    muted: muted === true,
});
