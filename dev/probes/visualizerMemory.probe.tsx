import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMotionValue } from 'framer-motion';
import { DAYLIGHT_THEME, DEFAULT_THEME } from '../../src/services/baseThemes';
import { getVisualizerRegistryEntry } from '../../src/components/visualizer/registry';
import { normalizeHanabiTuning } from '../../src/components/visualizer/hanabi/hanabiTuning';
import { DEFAULT_LUMIERE_TUNING, DEFAULT_PENDOLO_TUNING, DEFAULT_SONNET_TUNING, type Line, type LumiereRenderQuality, type Theme } from '../../src/types';
import type { ProbeDefinition } from './definition';

// dev/probes/visualizerMemory.probe.tsx

/**
 * 單個 visualizer 的長跑記憶體/效能臺架。
 *
 * 存在的理由：visualizer 的記憶體可能來自 JS 堆之外的 canvas backing store、合成層和 GPU
 * 資源，單測和 jsdom 無法覆蓋這些路徑。這個探針只掛一個 visualizer，用加速時間軸餵它
 * 合成歌詞，配合 `npm run manual:visualizer-memory` 取樣 Chromium 各程序的工作集，可用於
 * 橫向對比不同 visualizer，或者 A/B 同一個 visualizer 改動前後的穩態佔用。
 *
 * 用法見檔案末尾的 description，或直接 `?probe=visualizerMemory&vis=<mode>`。
 */

const WORDS = ['echo', 'lantern', 'drift', 'harbour', 'salt', 'quiet', 'ember', 'tide', 'glass', 'shore'];

/** 每行 3 秒、逐字計時的合成歌詞，長度足夠讓視窗化的行佈局反覆進出。 */
const buildLines = (count: number): Line[] => {
    const lines: Line[] = [];
    for (let index = 0; index < count; index += 1) {
        const start = index * SECONDS_PER_LINE;
        const wordCount = 5 + (index % 5);
        const words = Array.from({ length: wordCount }, (_, offset) => ({
            text: WORDS[(index + offset) % WORDS.length]!,
            startTime: start + (offset * SECONDS_PER_LINE) / wordCount,
            endTime: start + ((offset + 1) * SECONDS_PER_LINE) / wordCount,
        }));
        lines.push({
            id: `line-${index}`,
            words,
            startTime: start,
            endTime: start + SECONDS_PER_LINE - 0.1,
            fullText: words.map(word => word.text).join(' '),
            translation: `譯文 ${index} ${words.slice(0, 3).map(word => word.text).join('')}`,
            isChorus: index % 4 === 0,
        });
    }
    return lines;
};

const SECONDS_PER_LINE = 3;

/** 中文長短句（2–32 字，含逗號與中英混排），測豎排 / 橫排的折行與縮字。 */
const CJK_LINES = [
    '迷失在無邊際這幽深的森林',
    '風吹過',
    '我們慢慢走回去，星河與風一起落在很遠很遠的地方',
    '光落在晨霧裡',
    '您說夜色會把所有的名字都輕輕藏起來',
    '晚安',
    '在城市盡頭等一場遲到的雨',
    '把回憶折成紙船放進河流',
    '輕輕唱 hello again 在無人的街角',
    '我聽見遠方的海潮一遍一遍拍打著沉默的礁石和那座早已熄滅多年的燈塔',
];

/** 與 buildLines 同樣的節奏，但歌詞是 CJK_LINES 迴圈、逐字計時（分詞交給 Intl.Segmenter）。 */
const buildCjkLines = (count: number): Line[] => Array.from({ length: count }, (_, index) => {
    const start = index * SECONDS_PER_LINE;
    const fullText = CJK_LINES[index % CJK_LINES.length]!;
    const chars = Array.from(fullText);
    const step = (SECONDS_PER_LINE - 0.2) / chars.length;
    return {
        id: `line-${index}`,
        words: chars.map((text, offset) => ({ text, startTime: start + offset * step, endTime: start + (offset + 1) * step })),
        startTime: start,
        endTime: start + SECONDS_PER_LINE - 0.1,
        fullText,
        translation: `translation ${index}`,
        isChorus: index % 4 === 0,
    };
});

const LONG_SONG_WORDS = ['hello', 'again', 'midnight', 'river', 'we', 'were', 'young', 'under', 'neon', 'rain', 'hold', 'on'];
/** 長歌的段落長度（行數）迴圈。 */
const LONG_SONG_PARAGRAPHS = [4, 6, 8, 5, 6, 7];

/**
 * 長歌：80 行、約 5 分鐘，中文長短句與英文行 2:1 混排，行長 2.4–4.2 秒，4–8 行一個段落、段落之間空 3 秒，
 * 前奏 6 秒，隔一個段落標一次副歌。測整首編成一個單元（軌跡過渡）時的建置耗時與記憶體。
 */
const buildLongSong = (): Line[] => {
    const lines: Line[] = [];
    let time = 6;
    let paragraph = 0;
    let inParagraph = 0;
    for (let index = 0; index < 80; index += 1) {
        const duration = 2.4 + (((index * 7) % 10) / 10) * 1.8;
        const latin = index % 3 === 2;
        const tokens = latin
            ? Array.from({ length: 4 + (index % 4) }, (_, offset) => LONG_SONG_WORDS[(index + offset) % LONG_SONG_WORDS.length]!)
            : Array.from(CJK_LINES[index % CJK_LINES.length]!);
        const step = (duration - 0.1) / tokens.length;
        const words = tokens.map((text, offset) => ({
            text: latin && offset < tokens.length - 1 ? `${text} ` : text,
            startTime: time + offset * step,
            endTime: time + (offset + 1) * step,
        }));
        lines.push({
            id: `line-${index}`,
            words,
            startTime: time,
            endTime: time + duration,
            fullText: words.map(word => word.text).join(''),
            translation: `translation ${index}`,
            isChorus: paragraph % 2 === 1,
        });
        time += duration + 0.15;
        inParagraph += 1;
        if (inParagraph >= LONG_SONG_PARAGRAPHS[paragraph % LONG_SONG_PARAGRAPHS.length]!) {
            paragraph += 1;
            inParagraph = 0;
            time += 3;
        }
    }
    return lines;
};

const COVER_URL = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600">'
    + '<rect width="600" height="600" fill="#2563eb"/>'
    + '<circle cx="300" cy="300" r="180" fill="#f97316"/>'
    + '</svg>',
)}`;

const params = new URLSearchParams(window.location.search);
const MODE = params.get('vis') ?? 'pendolo';
/** 時間軸倍速。8x 意味著每 0.375 秒過一行，幾分鐘就能跑完一整首歌的行切換量。 */
const SPEED = Number(params.get('speed') ?? '8');
/** 中文長短句歌詞（預設是拉丁合成詞）。 */
const CJK = params.get('cjk') === '1';
/** 長歌（80 行、約 5 分鐘、中英混排、有段落空隙，見 buildLongSong）；給了它 lines= 與 cjk= 不起作用。 */
const LONG_SONG = params.get('long') === '1';
const LINES = LONG_SONG ? buildLongSong() : (CJK ? buildCjkLines : buildLines)(Number(params.get('lines') ?? '400'));
/** 最後一行之後再放多少秒才迴圈（片尾卡之類在歌詞唱完後才出現的東西要用）。 */
const TAIL_SECONDS = Number(params.get('tail') ?? '0');
const TOTAL_SECONDS = (LONG_SONG ? LINES.at(-1)!.endTime + 1 : LINES.length * SECONDS_PER_LINE) + TAIL_SECONDS;
/** 從第幾秒開始放；配合 speed=0 可以停在一幀上持續渲染（測穩態幀時間）。 */
const START_SECONDS = Number(params.get('start') ?? '0');
/** 每隔 N 秒換一次 seed，模擬切歌時輸入 seed 變化；是否重掛載由宿主的 key 策略決定。0 表示不換。 */
const SWITCH_SECONDS = Number(params.get('switch') ?? '0');
/** 凍結在固定一幀，用來逐畫素比對改動前後的渲染結果。 */
const FREEZE = params.get('freeze') === '1';
const HIDE_TEXT = params.get('notext') === '1';
/** 開啟該 visualizer 全部可選裝飾，測最壞情況。 */
const HEAVY = params.get('heavy') === '1';
/** 商籟後處理預設關閉；測試時開啟，用於覆蓋含濾鏡的縮放路徑。 */
const SONNET_TUNING = params.get('postprocess') === '1'
    ? { ...DEFAULT_SONNET_TUNING, postProcessEnabled: true }
    : DEFAULT_SONNET_TUNING;
/**
 * Pendolo 專用消融開關，用來把記憶體歸因到具體圖層：
 * - `canvas` 整個機芯 canvas 不掛載
 * - `gears` canvas 照常每幀重繪，但只畫中心漸變，不畫齒輪線條
 */
const ABLATE = params.get('ablate');

/** 給主題加上 wordColors / lyricsIcons（關鍵字著色與主題圖示）。 */
const KEYWORDS = params.get('keywords') === '1';
/** 淺色主題（繪光的暗場有 0.94 的保底）。 */
const DAYLIGHT = params.get('daylight') === '1';
/** 帶曲名 / 藝人 / 專輯，走到片尾卡（配合 lines= 讓歌詞早點唱完）。 */
const META = params.get('meta') === '1';
/** 繪光畫質檔：full / balanced / low。 */
const LUMIERE_QUALITY = (params.get('quality') ?? 'full') as LumiereRenderQuality;
/** 繪光暗場強度（0..1）；不給用預設值。 */
const LUMIERE_DARK_FIELD = params.has('dark') ? Number(params.get('dark')) : DEFAULT_LUMIERE_TUNING.darkField;
/** 繪光軌跡過渡（整首歌一個單元，段落之間也走光位交接）。 */
const LUMIERE_SEAMLESS = params.get('seamless') === '1';
/** 繪光僅顯示歌詞文字（光源、煙霧等裝飾都不畫）。 */
const LUMIERE_TEXT_ONLY = params.get('textonly') === '1';
/** 繪光主題色佔比（0..1）；不給用預設值。 */
const LUMIERE_THEME_MIX = params.has('mix') ? Number(params.get('mix')) : DEFAULT_LUMIERE_TUNING.themeColorMix;
/** 覆蓋主題色：colors=<強調>,<主>,<次>（不帶 #），用來看主題色佔比的效果。 */
/** 繪光圖形 / 文字輝光倍率（兩者同值）；不給用預設值。bloom=0 用來排查輝光濾鏡的問題。 */
const LUMIERE_BLOOM = params.has('bloom') ? Number(params.get('bloom')) : null;
const THEME_COLORS = params.get('colors')?.split(',').map(hex => `#${hex}`) ?? null;
/** 花火 tuning 覆蓋：hanabi=<JSON>（例如 {"sky":0,"collage":2}），缺的欄位走預設。 */
const HANABI_TUNING = normalizeHanabiTuning(params.has('hanabi') ? JSON.parse(params.get('hanabi')!) : {});
/** 所選樣式自己的 tuning 覆蓋：tuning=<JSON>（例如流光、雲階的 {"avoidOverlap":true}），按樣式的讀法補齊預設。 */
const MODE_TUNING = params.has('tuning') ? JSON.parse(params.get('tuning')!) : null;
/** 主題的動效強度：intensity=calm|normal|chaotic。 */
const INTENSITY = params.get('intensity') as Theme['animationIntensity'] | null;

/** 時刻 time 的當前行（第一行之前算第一行）。 */
const lineIndexAt = (time: number) => {
    let index = 0;
    for (let i = 0; i < LINES.length; i += 1) if (LINES[i]!.startTime <= time) index = i;
    return index;
};

const resolveProbeTheme = (): Theme => {
    const preset = DAYLIGHT ? DAYLIGHT_THEME : DEFAULT_THEME;
    const base = THEME_COLORS
        ? {
            ...preset,
            accentColor: THEME_COLORS[0] ?? preset.accentColor,
            primaryColor: THEME_COLORS[1] ?? preset.primaryColor,
            secondaryColor: THEME_COLORS[2] ?? preset.secondaryColor,
        }
        : preset;
    const withIntensity = INTENSITY ? { ...base, animationIntensity: INTENSITY } : base;
    if (!KEYWORDS) return withIntensity;
    return {
        ...withIntensity,
        wordColors: [
            { word: 'lantern', color: '#ff5a8a' },
            { word: 'ember', color: '#ffb347' },
            { word: 'tide', color: '#5ad1ff' },
        ],
        lyricsIcons: ['Moon', 'Star', 'Flame', 'Waves'],
    };
};
const PROBE_THEME = resolveProbeTheme();

const FREEZE_TIME_SECONDS = 37.5;
const FREEZE_LINE_INDEX = 12;

const resolvePendoloTuning = () => {
    if (ABLATE === 'canvas') {
        return { ...DEFAULT_PENDOLO_TUNING, showGearDecor: 'none' as const, showCenterGradient: false, showCoverOnWatchFace: false };
    }
    if (ABLATE === 'gears') {
        return { ...DEFAULT_PENDOLO_TUNING, showGearDecor: 'none' as const, showCenterGradient: true };
    }
    if (HEAVY) {
        return { ...DEFAULT_PENDOLO_TUNING, showGearDecor: 'full' as const, enableLineGlow: true, showCoverOnWatchFace: true };
    }
    return DEFAULT_PENDOLO_TUNING;
};

const VisualizerMemoryProbe: React.FC = () => {
    const currentTime = useMotionValue(0);
    const audioPower = useMotionValue(0.4);
    const bass = useMotionValue(0.4);
    const lowMid = useMotionValue(0.4);
    const mid = useMotionValue(0.4);
    const vocal = useMotionValue(0.4);
    const treble = useMotionValue(0.4);
    const [currentLineIndex, setCurrentLineIndex] = useState(0);
    const [seedTick, setSeedTick] = useState(0);
    const lineIndexRef = useRef(0);

    const audioBands = useMemo(
        () => ({ bass, lowMid, mid, vocal, treble }),
        [bass, lowMid, mid, vocal, treble],
    );

    useEffect(() => {
        if (SWITCH_SECONDS <= 0 || FREEZE) return undefined;
        const id = window.setInterval(() => setSeedTick(value => value + 1), SWITCH_SECONDS * 1000);
        return () => window.clearInterval(id);
    }, []);

    useEffect(() => {
        if (FREEZE) {
            currentTime.set(FREEZE_TIME_SECONDS);
            setCurrentLineIndex(LONG_SONG ? lineIndexAt(FREEZE_TIME_SECONDS) : FREEZE_LINE_INDEX);
            return undefined;
        }

        let raf = 0;
        let lastFrameAt = performance.now();
        let elapsed = START_SECONDS;
        const tick = (now: number) => {
            const dt = (now - lastFrameAt) / 1000;
            lastFrameAt = now;
            elapsed = (elapsed + dt * SPEED) % TOTAL_SECONDS;
            currentTime.set(elapsed);

            // 合成一點頻譜起伏，讓依賴音訊的圖層走到它們的活躍分支。
            const phase = now / 1000;
            bass.set(0.35 + 0.3 * Math.sin(phase * 2.1));
            lowMid.set(0.35 + 0.3 * Math.sin(phase * 1.7));
            mid.set(0.35 + 0.3 * Math.sin(phase * 1.3));
            vocal.set(0.35 + 0.3 * Math.sin(phase * 2.6));
            treble.set(0.35 + 0.3 * Math.sin(phase * 3.1));
            audioPower.set(0.4 + 0.3 * Math.sin(phase * 1.9));

            const index = LONG_SONG ? lineIndexAt(elapsed) : Math.min(LINES.length - 1, Math.floor(elapsed / SECONDS_PER_LINE));
            if (index !== lineIndexRef.current) {
                lineIndexRef.current = index;
                setCurrentLineIndex(index);
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [audioPower, bass, currentTime, lowMid, mid, treble, vocal]);

    const entry = getVisualizerRegistryEntry(MODE);

    return (
        <div className="fixed inset-0" data-probe-mode={MODE}>
            {entry.render({
                currentTime,
                currentLineIndex,
                lines: LINES,
                theme: PROBE_THEME,
                audioPower,
                audioBands,
                showText: !HIDE_TEXT,
                paused: FREEZE,
                seed: `probe-${seedTick}`,
                coverUrl: HEAVY ? COVER_URL : null,
                pendoloTuning: resolvePendoloTuning(),
                sonnetTuning: SONNET_TUNING,
                lumiereTuning: {
                    ...DEFAULT_LUMIERE_TUNING,
                    renderQuality: LUMIERE_QUALITY,
                    darkField: LUMIERE_DARK_FIELD,
                    seamlessTransitions: LUMIERE_SEAMLESS,
                    textOnly: LUMIERE_TEXT_ONLY,
                    themeColorMix: LUMIERE_THEME_MIX,
                    ...(LUMIERE_BLOOM === null ? {} : { bloom: LUMIERE_BLOOM, textBloom: LUMIERE_BLOOM }),
                },
                visualizerTunings: { hanabi: HANABI_TUNING, ...(MODE_TUNING ? { [MODE]: MODE_TUNING } : {}) },
                // Styles from before visualizerTunings (classic, partita...) read their own prop, which the host fills.
                ...(MODE_TUNING ? { [`${MODE}Tuning`]: MODE_TUNING } : {}),
                songTitle: META ? 'Lantern Tide' : null,
                songArtist: META ? 'Probe Ensemble' : null,
                songAlbum: META ? 'Synthetic Nights' : null,
            } as never)}
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'visualizerMemory',
    title: 'Visualizer · 記憶體長跑臺架',
    description: '用加速時間軸長時間驅動單個 visualizer，配合 npm run manual:visualizer-memory 取樣各程序記憶體。'
        + ' 引數：vis=<mode> speed=<倍速> lines=<行數> switch=<切歌間隔秒> heavy=1 notext=1 freeze=1 ablate=canvas|gears'
        + ' tail=<秒> start=<秒> keywords=1 daylight=1 meta=1 quality=full|balanced|low（後四個給繪光這類讀主題關鍵字 / 片尾卡 / 畫質的模式）'
        + ' cjk=1（中文長短句歌詞，測折行） dark=<0..1>（繪光暗場強度）'
        + ' postprocess=1（商籟開啟後處理，測濾鏡紋理池縮放釋放）'
        + ' long=1（80 行約 5 分鐘的中英混排長歌，帶段落空隙） seamless=1（繪光軌跡過渡：整首歌一個單元） textonly=1（繪光僅顯示歌詞文字） mix=<0..1>（繪光主題色佔比） colors=<強調>,<主>,<次>（覆蓋主題色，十六進位制不帶 #） bloom=<0..2>（繪光輝光倍率） hanabi=<JSON>（花火 tuning 覆蓋）'
        + ' tuning=<JSON>（所選樣式的 tuning 覆蓋） intensity=calm|normal|chaotic（主題動效強度）',
    Component: VisualizerMemoryProbe,
};

export default definition;
