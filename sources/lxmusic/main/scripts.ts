import type { LxScriptInfo } from './sandbox/runtime.ts';

// sources/lxmusic/main/scripts.ts
// 洛雪自定義源指令碼的靜態處理和指令碼庫：讀頭註釋、基本校驗、把 { script } 這類 JSON 包裝剝掉，校驗指令碼在
// inited 裡宣告的平臺，以及把指令碼存進模組自己的 api.storage。這裡不執行指令碼（執行在 sandboxHost.ts）。
// 頭註釋的解析、校驗規則和 JSON 包裝的處理取自 PR #1177（作者 baixiao0919）的 lxSourceParser.ts。

/** 洛雪指令碼用的平臺鍵裡這個模組有曲庫的四家。 */
export const LX_PLATFORMS = ['kw', 'kg', 'tx', 'wy'] as const;
export type LxPlatform = typeof LX_PLATFORMS[number];
/** 洛雪的音質檔，從低到高。 */
export const LX_QUALITIES = ['128k', '320k', 'flac', 'flac24bit'] as const;
export type LxQuality = typeof LX_QUALITIES[number];
const LX_ACTIONS = ['musicUrl', 'lyric', 'pic'] as const;
export type LxAction = typeof LX_ACTIONS[number];

/** 單個指令碼的大小上限（UTF-8 位元組）。 */
export const MAX_SCRIPT_BYTES = 2 * 1024 * 1024;
/** 指令碼庫裡最多存幾個。 */
export const MAX_SCRIPTS = 16;

export const isLxPlatform = (value: unknown): value is LxPlatform => (LX_PLATFORMS as readonly unknown[]).includes(value);

/** 指令碼對一家平臺宣告的能力。 */
export interface LxPlatformSupport {
    actions: LxAction[];
    qualities: LxQuality[];
}
export type LxDeclaredSources = Partial<Record<LxPlatform, LxPlatformSupport>>;

/** 指令碼庫裡的一條（不含指令碼原文）。 */
export interface LxScriptRecord {
    id: string;
    info: LxScriptInfo;
    sources: LxDeclaredSources;
    importedAt: number;
    /** 匯入時的檔名，只是給人看的。 */
    fileName: string;
}

/** 匯入失敗的原因，client 按它給出本地化的提示。 */
export type LxImportFailure = 'too-large' | 'not-a-script' | 'no-platform' | 'too-many' | 'load-failed' | 'unreadable';

export class LxImportError extends Error {
    readonly code: LxImportFailure;
    constructor(code: LxImportFailure, detail = '') {
        super(detail ? `${code}: ${detail}` : code);
        this.name = 'LxImportError';
        this.code = code;
    }
}

const clip = (value: string, max: number) => value.trim().slice(0, max);

/** 從指令碼開頭的塊註釋裡讀 @name 等資訊。 */
export const parseLxHeader = (code: string, fallbackName: string): LxScriptInfo => {
    const info: LxScriptInfo = { name: clip(fallbackName, 48) || 'script' };
    const header = code.slice(0, 4000);
    // 只掃開頭的塊註釋，免得命中正文裡的 @xxx。
    const block = /\/\*\*?([\s\S]*?)\*\//.exec(header);
    const pattern = /@(\w+)[ \t]+(.+)/g;
    for (let match = pattern.exec(block ? block[1] : ''); match; match = pattern.exec(block ? block[1] : '')) {
        const value = match[2];
        if (match[1] === 'name' && value.trim()) info.name = clip(value, 48);
        else if (match[1] === 'description') info.description = clip(value, 120);
        else if (match[1] === 'version') info.version = clip(value, 32);
        else if (match[1] === 'author') info.author = clip(value, 48);
        else if (match[1] === 'homepage') info.homepage = clip(value, 256);
    }
    return info;
};

/** 把檔案內容規整成指令碼文本：有的「音源」以 JSON 分發（{ name, script }）。 */
export const normalizeLxScript = (raw: string): string => {
    const text = raw.replace(/^\uFEFF/, '').trim();
    if (text.startsWith('{') && text.endsWith('}')) {
        try {
            const wrapped = JSON.parse(text) as Record<string, unknown>;
            for (const key of ['script', 'source', 'code', 'js', 'rawScript']) {
                const value = wrapped[key];
                if (typeof value === 'string' && value.length > 0) return value.trim();
            }
        } catch {
            // 不是 JSON，當指令碼看。
        }
    }
    return text;
};

/**
 * 不執行指令碼的基本檢查。不要求字面的 `globalThis.lx`：混淆過的指令碼寫的是 `globalThis['\x6c\x78']`，
 * 真正的判定是執行時它有沒有 send('inited')。
 */
export const validateLxScript = (code: string): void => {
    if (Buffer.byteLength(code, 'utf8') > MAX_SCRIPT_BYTES) throw new LxImportError('too-large');
    if (code.length < 40 || /^\s*<(!doctype|html)/i.test(code)) throw new LxImportError('not-a-script');
    if (!/globalThis|EVENT_NAMES|\brequest\b|\bsend\b|\blx\b/.test(code)) throw new LxImportError('not-a-script');
};

// 洛雪指令碼聲明裡音質欄位拼作 `qualitys`，我們存檔的記錄用 `qualities`：兩處讀同一份清洗邏輯，欄位名不能混用，
// 否則存檔的記錄讀回來找不到音質，會被當成“沒寫音質”降到 128k。
const sanitizeSources = (raw: unknown, qualityKey: 'qualitys' | 'qualities'): LxDeclaredSources => {
    const out: LxDeclaredSources = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const platform of LX_PLATFORMS) {
        const entry = (raw as Record<string, unknown>)[platform];
        if (!entry || typeof entry !== 'object') continue;
        const actions = (entry as { actions?: unknown }).actions;
        const qualities = (entry as Record<string, unknown>)[qualityKey];
        const kept: LxPlatformSupport = {
            actions: LX_ACTIONS.filter(action => Array.isArray(actions) && actions.includes(action)),
            qualities: LX_QUALITIES.filter(quality => Array.isArray(qualities) && qualities.includes(quality)),
        };
        if (!kept.actions.includes('musicUrl')) continue;
        // 沒寫音質的指令碼按最低一檔算。
        if (kept.qualities.length === 0) kept.qualities = ['128k'];
        out[platform] = kept;
    }
    return out;
};

/** 指令碼在 inited 裡宣告的 `sources`：只留認得的平臺、動作、音質，別的都丟掉（它是第三方程式碼給的資料）。 */
export const sanitizeDeclaredSources = (raw: unknown): LxDeclaredSources => sanitizeSources(raw, 'qualitys');

/** 從 storage 讀回的記錄裡的 `sources`（已是清洗後的形狀），再按同樣的白名單過一遍。 */
const sanitizeStoredSources = (raw: unknown): LxDeclaredSources => sanitizeSources(raw, 'qualities');

/** 模組 storage 裡這裡用到的那幾個方法。 */
export interface ScriptStorage {
    get<T = unknown>(key: string): Promise<T | undefined>;
    set(key: string, value: unknown): Promise<void>;
    delete(key: string): Promise<void>;
}

const INDEX_KEY = 'scripts';
const ACTIVE_KEY = 'activeScript';
const PLATFORM_KEY = 'platform';
const codeKey = (id: string) => `script:${id}`;

const isRecord = (value: unknown): value is LxScriptRecord => (
    !!value && typeof value === 'object'
    && typeof (value as LxScriptRecord).id === 'string'
    && typeof (value as LxScriptRecord).info?.name === 'string'
);

/** 指令碼庫：清單、原文、當前用哪個、搜哪家平臺。都在模組自己的 storage 裡。 */
export const createScriptLibrary = (storage: ScriptStorage) => {
    let cache: { records: LxScriptRecord[]; activeId: string | null; platform: LxPlatform | null } | null = null;

    const read = async () => {
        if (cache) return cache;
        const [index, activeId, platform] = await Promise.all([storage.get(INDEX_KEY), storage.get(ACTIVE_KEY), storage.get(PLATFORM_KEY)]);
        const records = (Array.isArray(index) ? index.filter(isRecord) : [])
            .map(record => ({ ...record, sources: sanitizeStoredSources(record.sources) }));
        cache = {
            records,
            activeId: records.some(record => record.id === activeId) ? activeId as string : records[0]?.id ?? null,
            platform: isLxPlatform(platform) ? platform : null,
        };
        return cache;
    };

    return {
        /** 清單、當前的指令碼和當前的搜尋平臺（指令碼不支援存著的那家時落到它支援的第一家）。 */
        async state() {
            const { records, activeId, platform } = await read();
            const active = records.find(record => record.id === activeId) ?? null;
            const supported = active ? LX_PLATFORMS.filter(key => active.sources[key]) : [];
            return {
                scripts: records,
                active,
                platform: platform && supported.includes(platform) ? platform : supported[0] ?? null,
                platforms: supported,
            };
        },
        async code(id: string): Promise<string | null> {
            const code = await storage.get(codeKey(id));
            return typeof code === 'string' ? code : null;
        },
        /** 存一個指令碼並設為當前的。 */
        async add(record: LxScriptRecord, code: string) {
            const state = await read();
            if (state.records.length >= MAX_SCRIPTS) throw new LxImportError('too-many');
            await storage.set(codeKey(record.id), code);
            state.records = [...state.records, record];
            state.activeId = record.id;
            await storage.set(INDEX_KEY, state.records);
            await storage.set(ACTIVE_KEY, record.id);
        },
        async select(id: string): Promise<boolean> {
            const state = await read();
            if (!state.records.some(record => record.id === id)) return false;
            state.activeId = id;
            await storage.set(ACTIVE_KEY, id);
            return true;
        },
        async remove(id: string): Promise<boolean> {
            const state = await read();
            if (!state.records.some(record => record.id === id)) return false;
            state.records = state.records.filter(record => record.id !== id);
            if (state.activeId === id) state.activeId = state.records[0]?.id ?? null;
            await storage.set(INDEX_KEY, state.records);
            if (state.activeId) await storage.set(ACTIVE_KEY, state.activeId);
            else await storage.delete(ACTIVE_KEY);
            await storage.delete(codeKey(id));
            return true;
        },
        async setPlatform(platform: LxPlatform) {
            const state = await read();
            state.platform = platform;
            await storage.set(PLATFORM_KEY, platform);
        },
    };
};

export type ScriptLibrary = ReturnType<typeof createScriptLibrary>;
