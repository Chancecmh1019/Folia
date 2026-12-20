import { visualizerHash01, hashVisualizerSeed } from '../../visualizerSeedHash';
import type { MachiTimeOfDay, MachiWeather } from '../types';

// src/components/visualizer/machi/engine/environment.ts
// 時間與天氣（純函式，三個場景共用）：設定 → 環境目標（白天程度、雨 / 雪 / 霧），再按真即時間阻尼地追過去，
// 所以換天氣、天黑天亮都是漸變的；地面的溼度和積雪比降水本身慢（雨停了路面過一陣才幹，雪積起來要一會兒）。
// 再由環境狀態推出燈光、後處理這些標量（日光強度與方向、人造光、bloom、雲量、星星、霧氣）。

export type MachiWeatherKind = Exclude<MachiWeather, 'auto'>;

/** 白天程度：0 夜，約 0.45 黃昏，1 白天。 */
export const MACHI_DAYLIGHT = { night: 0, dusk: 0.45, day: 1 } as const;

const smoothstep = (edge0: number, edge1: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
    return t * t * (3 - 2 * t);
};

/**
 * 本地時鐘 → 白天程度：05:00–06:30 天亮，06:30–16:30 白天，16:30–17:30 落到黃昏，17:30–18:30 入夜。
 * hour 是帶小數的小時（0..24）。
 */
export const resolveMachiDaylightAt = (hour: number) => {
    const h = ((hour % 24) + 24) % 24;
    if (h >= 5 && h < 6.5) return smoothstep(5, 6.5, h);
    if (h >= 6.5 && h < 16.5) return 1;
    if (h >= 16.5 && h < 17.5) return 1 - (1 - MACHI_DAYLIGHT.dusk) * smoothstep(16.5, 17.5, h);
    if (h >= 17.5 && h < 18.5) return MACHI_DAYLIGHT.dusk * (1 - smoothstep(17.5, 18.5, h));
    return 0;
};

export const resolveMachiDaylight = (timeOfDay: MachiTimeOfDay, now: Date) => (
    timeOfDay === 'auto'
        ? resolveMachiDaylightAt(now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600)
        : MACHI_DAYLIGHT[timeOfDay]
);

/** “自動”天氣按 seed 加權：雨 35%、晴 30%、霧 20%、雪 15%。 */
const AUTO_WEATHER: [MachiWeatherKind, number][] = [['rain', 0.35], ['clear', 0.3], ['fog', 0.2], ['snow', 0.15]];

export const resolveMachiWeatherKind = (weather: MachiWeather, seed: string | number): MachiWeatherKind => {
    if (weather !== 'auto') return weather;
    let roll = visualizerHash01(hashVisualizerSeed(`machi-weather:${seed}`), 0, 0x3d);
    for (const [kind, weight] of AUTO_WEATHER) {
        if (roll < weight) return kind;
        roll -= weight;
    }
    return 'rain';
};

/** 環境追向的目標。 */
export interface MachiEnvironmentTarget {
    daylight: number;
    rain: number;
    snow: number;
    fog: number;
}

export const resolveMachiEnvironmentTarget = (daylight: number, kind: MachiWeatherKind): MachiEnvironmentTarget => ({
    daylight,
    rain: kind === 'rain' ? 1 : 0,
    snow: kind === 'snow' ? 1 : 0,
    fog: kind === 'fog' ? 1 : 0,
});

/** 環境此刻的狀態：目標的幾項，再加地面的溼度與積雪（比降水慢）。 */
export interface MachiEnvironmentState extends MachiEnvironmentTarget {
    wetness: number;
    snowCover: number;
}

export const createMachiEnvironmentState = (target: MachiEnvironmentTarget): MachiEnvironmentState => ({
    ...target,
    wetness: target.rain > 0.5 ? 1 : target.fog > 0.5 ? 0.35 : 0,
    snowCover: target.snow > 0.5 ? 1 : 0,
});

/** 各項追目標的時間常數（秒）。 */
const TAU = {
    daylight: 1.6,
    precipitation: 1.4,
    fog: 2.2,
    wetUp: 3,
    wetDown: 20,
    snowUp: 8,
    snowDown: 12,
} as const;

const approach = (value: number, target: number, tau: number, delta: number) => {
    const next = value + (target - value) * (1 - Math.exp(-delta / tau));
    return Math.abs(next - target) < 1e-3 ? target : next;
};

/** 推進 delta 秒：降水、霧、白天程度阻尼地追目標；下雨時路面變溼，停了慢慢幹；下雪時慢慢積、停了慢慢化。 */
export const stepMachiEnvironment = (state: MachiEnvironmentState, target: MachiEnvironmentTarget, delta: number): MachiEnvironmentState => {
    if (delta <= 0) return state;
    const rain = approach(state.rain, target.rain, TAU.precipitation, delta);
    const snow = approach(state.snow, target.snow, TAU.precipitation, delta);
    const fog = approach(state.fog, target.fog, TAU.fog, delta);
    // 雨把路面打溼；霧天只是潮；雪天、晴天路面慢慢幹。
    const wetTarget = Math.max(rain, fog * 0.35);
    const wetness = approach(state.wetness, wetTarget, wetTarget > state.wetness ? TAU.wetUp : TAU.wetDown, delta);
    const snowCover = approach(state.snowCover, snow, snow > state.snowCover ? TAU.snowUp : TAU.snowDown, delta);
    return {
        daylight: approach(state.daylight, target.daylight, TAU.daylight, delta),
        rain,
        snow,
        fog,
        wetness,
        snowCover,
    };
};

export const sameMachiEnvironment = (a: MachiEnvironmentState, b: MachiEnvironmentState) => (
    a.daylight === b.daylight && a.rain === b.rain && a.snow === b.snow && a.fog === b.fog && a.wetness === b.wetness && a.snowCover === b.snowCover
);

/** 由環境狀態推出的燈光與後處理標量。 */
export interface MachiEnvironmentLook {
    /** 白天的暖：黃昏最暖。 */
    warmth: number;
    /** 陰天程度：雨、霧、雪把天壓灰。 */
    overcast: number;
    /** 人造光（店內燈、招牌、路燈）的亮度倍數：白天弱。 */
    artificial: number;
    /** 路燈：黃昏才點亮，白天關。 */
    streetLamps: number;
    /** 平行光（夜裡月光、白天太陽）與半球光的強度。 */
    sunIntensity: number;
    hemiIntensity: number;
    bloom: number;
    streaks: number;
    /** 天空裡的雲量、星星、貼地霧的濃度、整體霧氣。 */
    clouds: number;
    stars: number;
    mist: number;
    haze: number;
}

export const resolveMachiEnvironmentLook = (state: MachiEnvironmentState): MachiEnvironmentLook => {
    const { daylight } = state;
    const warmth = Math.max(0, 1 - Math.abs(daylight - MACHI_DAYLIGHT.dusk) / 0.38);
    const overcast = Math.min(1, Math.max(state.rain, state.fog, state.snow * 0.8));
    const night = 1 - daylight;
    return {
        warmth,
        overcast,
        artificial: 0.55 + 0.45 * smoothstep(0.85, 0.2, daylight),
        streetLamps: smoothstep(0.62, 0.3, daylight),
        sunIntensity: (1.35 + (3.0 - 1.35) * daylight) * (1 - 0.55 * overcast * daylight) * (1 - 0.25 * state.fog),
        hemiIntensity: 2.1 + 0.35 * daylight + 0.25 * overcast * daylight,
        bloom: 0.12 + 0.38 * night,
        streaks: 0.55 * night * night,
        clouds: 0.18 + 0.82 * overcast,
        stars: night * (1 - overcast) * smoothstep(0.35, 0.05, daylight),
        mist: 0.16 * (1 - 0.4 * daylight) + 0.1 * state.rain + 0.45 * state.fog + 0.06 * state.snow,
        haze: 0.42 * state.fog + 0.08 * state.snow,
    };
};
