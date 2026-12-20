import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCodecShortKeys, readEncodedConfigFields, readImportedConfigFields } from '../../../../dev/dedicatus/appearanceCodecKeys.mjs';
import { SETTING_DESTINATIONS } from '../../../../src/services/settingsTransfer/settingDestinations';
import { APPEARANCE_SHORT_KEYS } from '../../../../dev/dedicatus/appearanceShortKeys.mjs';
import { storageKeysInFiles } from '../../../../dev/dedicatus/storageKeys/scanStorageKeys.mjs';

// test/unit/dedicatus/contracts/appearanceConfig.test.ts
// D512：外觀配置碼 / OBS 配置碼只加不改：登記過的“欄位 → 短鍵”不改名、不復用、不刪（#1028）；新加的追加進登記表。
// D511：外觀類 store 的每個持久化鍵都登記了去向（src/services/settingsTransfer/settingDestinations.ts）：進配置碼的
// 哪個欄位（config），或者不進和原因（bundle 的 notInConfig，或 local 的原因）。新欄位忘了接匯入匯出，換機、同步、OBS 都靜默讀不到它（#719 第 4 條）。另外配置碼編碼的欄位和
// 匯入時認的欄位一一對應：只編碼不匯入，匯入別人的碼時這一項被靜默丟掉；只匯入不編碼，自己匯出的碼裡沒有它。

const ROOT = path.resolve(__dirname, '../../../..');

describe('D512 appearance short codes only grow', () => {
    const current = readCodecShortKeys(ROOT);

    it('reads the codec, so the pattern still matches something', () => {
        expect(current).toContain('config.visualizerMode=vm');
        expect(current.length).toBeGreaterThan(200);
    });

    it('keeps every registered field on the short key it was published with', () => {
        const now = new Set(current);
        expect(APPEARANCE_SHORT_KEYS.filter(pair => !now.has(pair)), 'D512：已发布的短键不改名、不删（用户存的配置码和 OBS URL 会解出错值）').toEqual([]);
    });

    it('registers every short key in use', () => {
        const registered = new Set(APPEARANCE_SHORT_KEYS);
        expect(current.filter(pair => !registered.has(pair)), 'D512：新的短键追加进 dev/dedicatus/appearanceShortKeys.mjs').toEqual([]);
    });

    it('never gives one short key to two fields in the same scope', () => {
        const owner = new Map<string, string>();
        const reused: string[] = [];
        for (const pair of current) {
            const [left, short] = pair.split('=');
            const scope = left.slice(0, left.indexOf('.'));
            const key = `${scope}=${short}`;
            const field = left.slice(scope.length + 1);
            const previous = owner.get(key);
            if (previous && previous !== field) reused.push(`${scope}：${short} 同时是 ${previous} 和 ${field}`);
            owner.set(key, field);
        }
        expect(reused, 'D512：短键不复用').toEqual([]);
    });
});

const TRANSFER = 'src/components/modal/settings/pages/storage/visualConfigTransfer.ts';
/** 外觀類 store 之外、也要登記去向的檔案：store 經它讀寫持久化的視覺設定。 */
const EXTRA_VISUAL_STORE_FILES = ['src/stores/visualizerSettingsPersistence.ts'];
/**
 * 配置碼帶、但不在 compressConfig 的欄位對照裡的欄位：主題整個經 compressTheme 編成 `t`（明暗兩份），不是一個
 * 欄位 → 短鍵的對照，readEncodedConfigFields 讀不到它。
 */
const ENCODED_OUTSIDE_THE_FIELD_TABLE = ['theme'];
/**
 * 配置碼帶、但不是外觀類 store 存的鍵：主題和隨歌主題的開關（themePreferences、主題控制器）、模組引數（paramStore）、
 * URL 背景（背景自己的 settings.ts）。visualConfigTransfer.ts 直接讀寫它們。其餘 config 鍵都必須在外觀類 store 裡。
 */
const CONFIG_KEYS_OUTSIDE_VISUAL_STORES = [
    'custom_dual_theme',
    'theme_auto_switch_enabled',
    'theme_auto_generate_enabled',
    'theme_generation_source',
    'folia_folium_params_v1',
    'url_background_list',
    'url_background_selected_id',
];

describe('D511 every appearance setting says where it goes', () => {
    const transfer = readFileSync(path.join(ROOT, TRANSFER), 'utf8');
    const visualStores = [...transfer.matchAll(/from '(?:\.\.\/)+stores\/(use\w+Store)'/g)].map(match => `src/stores/${match[1]}.ts`);
    const keysByFile = storageKeysInFiles(ROOT, [...visualStores, ...EXTRA_VISUAL_STORE_FILES]);
    const current = new Map([...keysByFile].flatMap(([file, keys]) => keys.map(key => [key, file] as const)));

    it('reads the visual stores and their keys, so the patterns still match something', () => {
        expect(visualStores).toContain('src/stores/useVisualizerSettingsStore.ts');
        expect(visualStores.length).toBeGreaterThan(5);
        expect(current.has('visualizer_mode')).toBe(true);
        expect(current.has('library_wall_look')).toBe(true);
        expect(current.size).toBeGreaterThan(60);
    });

    it('registers where every persisted key of a visual store goes', () => {
        const missing = [...current].filter(([key]) => {
            const destination = SETTING_DESTINATIONS[key] as (typeof SETTING_DESTINATIONS)[string] | undefined;
            if (!destination) return true;
            // 進配置碼，或者寫明瞭不進的原因：local 的原因本身就是，bundle 要另寫 notInConfig。
            return destination.to === 'bundle' && !destination.notInConfig;
        }).map(([key, file]) => `${file} ${key}`);
        expect(missing, 'D511：新的外观设置要接进配置导入导出（settings-feature-integration），在 settingDestinations.ts 写 config(字段)；不进必须是用户的决定，写进 notInConfig').toEqual([]);
    });

    // 反過來：表裡按外觀設定登記的鍵（config，或帶 notInConfig 的 bundle）還在外觀類 store 裡。visualConfigTransfer
    // 不再匯入某個 store、或者鍵挪去別的 store 時，表裡的 config 就成了空話：配置碼不帶它，全部設定也不帶它。
    it('keeps every key registered as an appearance setting in a visual store', () => {
        const outside = new Set(CONFIG_KEYS_OUTSIDE_VISUAL_STORES);
        const stale = Object.entries(SETTING_DESTINATIONS)
            .filter(([key, destination]) => (destination.to === 'config' && !outside.has(key))
                || (destination.to === 'bundle' && destination.notInConfig !== undefined))
            .map(([key]) => key)
            .filter(key => !current.has(key));
        expect(stale, 'D511：登记表里有已经不在外观类 store 里的键').toEqual([]);
        expect(CONFIG_KEYS_OUTSIDE_VISUAL_STORES.filter(key => SETTING_DESTINATIONS[key]?.to !== 'config' || current.has(key)),
            'D511：CONFIG_KEYS_OUTSIDE_VISUAL_STORES 只列配置码带、又不在外观类 store 里的键').toEqual([]);
    });

    it('sends each exported key to a field the config code carries', () => {
        const encoded = new Set([...readEncodedConfigFields(ROOT), ...ENCODED_OUTSIDE_THE_FIELD_TABLE]);
        const wrong = Object.entries(SETTING_DESTINATIONS)
            .flatMap(([key, destination]) => (destination.to === 'config' && !encoded.has(destination.field)
                ? [`${key} → ${destination.field}`]
                : []));
        expect(wrong, 'D511：登记的配置码字段 compressConfig 没有编码').toEqual([]);
    });
});

describe('D511 the config code and the import agree on the fields', () => {
    it('imports every field the code carries, and carries every field it imports', () => {
        const encoded = readEncodedConfigFields(ROOT);
        const imported = readImportedConfigFields(ROOT);
        expect(encoded.size).toBeGreaterThan(30);
        expect([...encoded].filter(field => !imported.has(field)), 'D511：配置码带了，导入时却不认').toEqual([]);
        expect([...imported].filter(field => !encoded.has(field)), 'D511：导入时认，配置码里却没有').toEqual([]);
    });
});
