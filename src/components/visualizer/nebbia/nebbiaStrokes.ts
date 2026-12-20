// src/components/visualizer/nebbia/nebbiaStrokes.ts
// 中日文的筆順：AnimCJK 的筆畫中線（1024 方格、y 向下），建置時由 dev/nebbia/nebbiaStrokesPlugin.mjs 生成成產物根目錄的
// nebbia-strokes.json，授權文本隨附在 licenses/nebbia-strokes/。
// @note 資料是 Arphic Public License（AnimCJK 的 graphics 文本檔案只給了 APL），隨應用分發並附授權文本，但不進儲存庫：每次建置從釘死的 AnimCJK commit 下載生成。
// 執行時按需讀一次；讀不到（建置時下載失敗、FOLIA_NEBBIA_STROKES=off）就是 null，所有字退回字型骨架追蹤（nebbiaSkeleton.ts），筆順是估的。

export type NebbiaStrokeData = Record<string, [number, number][][]>;

// 在產物根目錄：網頁版 BASE_URL 是 /，Electron 是 ./（相對 index.html）
const STROKES_URL = `${import.meta.env.BASE_URL}nebbia-strokes.json`;
let loading: Promise<NebbiaStrokeData | null> | null = null;
let loaded: NebbiaStrokeData | null = null;

/** 讀筆順資料，只讀一次；失敗不重試，整個會話都用骨架。 */
export const loadNebbiaStrokes = (): Promise<NebbiaStrokeData | null> => {
    if (!loading) {
        loading = fetch(STROKES_URL)
            .then(response => (response.ok ? response.json() as Promise<NebbiaStrokeData> : null))
            .catch(() => null)
            .then(data => {
                loaded = data && typeof data === 'object' ? data : null;
                return loaded;
            });
    }
    return loading;
};

/** 已經讀到的一個字的筆畫中線；沒讀到、沒有這個字時 null。 */
export const getNebbiaStrokeMedians = (ch: string): [number, number][][] | null => loaded?.[ch] ?? null;
