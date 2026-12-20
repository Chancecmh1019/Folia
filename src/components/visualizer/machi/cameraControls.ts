import { times } from '../panelRows';
import {
    MACHI_APERTURE_STOPS,
    type MachiCameraMode,
    type MachiCameraView,
    type MachiFocusMode,
} from './types';

// src/components/visualizer/machi/cameraControls.ts
// 町景鏡頭與景深那幾項控制元件的定義：設定面板（MachiSettingsPanel）和播放頁的取景控制條（MachiCameraBar）共用一套
// 文案、讀數格式和光圈的檔。

export const MACHI_CAMERA_LABEL_KEYS: Record<MachiCameraMode, string> = {
    default: 'options.machiCameraDefault',
    custom: 'options.machiCameraCustom',
};

export const MACHI_FOCUS_LABEL_KEYS: Record<MachiFocusMode, string> = {
    center: 'options.machiFocusCenter',
    lyrics: 'options.machiFocusLyrics',
    manual: 'options.machiFocusManual',
};

/** 帶正負號的讀數：+12°、−0.5 m。 */
export const signedReadout = (unit: string, digits = 0) => (value: number) => {
    const text = Math.abs(value).toFixed(digits);
    const sign = Number(text) === 0 ? '' : value > 0 ? '+' : '−';
    return `${sign}${text}${unit}`;
};

/** 自定義視角的五個滑塊：轉角、俯仰（度）、遠近（倍數）、左右與前後平移（米）。 */
export const MACHI_VIEW_SLIDERS: { key: keyof MachiCameraView; labelKey: string; step: number; format: (value: number) => string }[] = [
    { key: 'azimuth', labelKey: 'options.machiViewAzimuth', step: 1, format: signedReadout('°') },
    { key: 'elevation', labelKey: 'options.machiViewElevation', step: 1, format: signedReadout('°') },
    { key: 'zoom', labelKey: 'options.machiViewZoom', step: 0.05, format: times },
    { key: 'panX', labelKey: 'options.machiViewPanX', step: 0.1, format: signedReadout(' m', 1) },
    { key: 'panZ', labelKey: 'options.machiViewPanZ', step: 0.1, format: signedReadout(' m', 1) },
];

/** 光圈滑塊往右光圈越大：第 0 格是 f/16，最後一格是 f/1.4。 */
const APERTURE_TRACK = [...MACHI_APERTURE_STOPS].reverse();

/** 光圈滑塊的格數上限（下限是 0）。 */
export const MACHI_APERTURE_TRACK_MAX = APERTURE_TRACK.length - 1;

/** 光圈（f 值）在滑塊上的格：不在檔上的取最近的一檔。 */
export const machiApertureToTrack = (aperture: number) => APERTURE_TRACK.reduce((best, stop, index) => (
    Math.abs(Math.log(stop / aperture)) < Math.abs(Math.log(APERTURE_TRACK[best]! / aperture)) ? index : best
), 0);

/** 滑塊的格 → 光圈（f 值）。 */
export const machiApertureFromTrack = (index: number) => APERTURE_TRACK[Math.min(MACHI_APERTURE_TRACK_MAX, Math.max(0, Math.round(index)))]!;

/** 光圈讀數：f/2.8。 */
export const apertureReadout = (aperture: number) => `f/${aperture}`;
