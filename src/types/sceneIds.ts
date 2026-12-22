// src/types/sceneIds.ts
// 場景 id 的規矩和內建場景清單。store、匯入匯出只需要判斷「這個字串是不是合法場景 id」時用這裡，
// 不 import 場景名單（components/scenes/registry.ts 會拉進全部內建場景的清單）。
//
// 三種來源三種寫法，第三方永遠蓋不掉內建場景：
//   內建    `cinema`          小寫字母開頭，只有字母和數字；目錄 src/components/scenes/<id>/entry.ts
//   模組    `mod:<模組>:<id>`  由模組載入器加字首
//   資料包  `pkg:<id>`        由資料包載入器加字首
// 名單初始化時核對這份清單和目錄裡的 entry.ts 一致（assertBuiltinSceneList），漏了就啟動報錯。

export const BUILTIN_SCENE_IDS = ['cinema'] as const satisfies readonly string[];

export type BuiltinSceneId = (typeof BUILTIN_SCENE_IDS)[number];

// scenes/ 下的這些目錄不是場景（宿主、工具箱、設定……），不能拿來當內建場景 id。
export const RESERVED_SCENE_DIR_NAMES: readonly string[] = ['engine', 'kit', 'packages', 'settings', 'editor'];

const BUILTIN_ID = /^[a-z][a-zA-Z0-9]*$/;
const PART = /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/;

export type SceneIdKind = 'builtin' | 'mod' | 'pkg';

/** Which of the three sources an id is written for, or null when it is no scene id at all. */
export const sceneIdKind = (id: unknown): SceneIdKind | null => {
    if (typeof id !== 'string') return null;
    if (id.startsWith('mod:')) {
        const parts = id.slice(4).split(':');
        return parts.length === 2 && parts.every(part => PART.test(part)) ? 'mod' : null;
    }
    if (id.startsWith('pkg:')) {
        return PART.test(id.slice(4)) ? 'pkg' : null;
    }
    return BUILTIN_ID.test(id) && !RESERVED_SCENE_DIR_NAMES.includes(id) ? 'builtin' : null;
};

export const isSceneId = (id: unknown): id is string => sceneIdKind(id) !== null;

const BUILTIN_SCENE_SET: ReadonlySet<string> = new Set(BUILTIN_SCENE_IDS);

export const isBuiltinSceneId = (id: unknown): id is BuiltinSceneId =>
    typeof id === 'string' && BUILTIN_SCENE_SET.has(id);

/** The registry's start-up check: the entry folders it found against the list above. */
export const assertBuiltinSceneList = (discovered: readonly string[], declared: readonly string[] = BUILTIN_SCENE_IDS): void => {
    const missing = discovered.filter(id => !declared.includes(id));
    const stale = declared.filter(id => !discovered.includes(id));
    if (missing.length === 0 && stale.length === 0) return;
    throw new Error(
        '[SceneRegistry] src/types/sceneIds.ts 的 BUILTIN_SCENE_IDS 與 scenes/*/entry.ts 不一致：'
        + (missing.length > 0 ? ` 缺少 ${missing.join(', ')}；` : '')
        + (stale.length > 0 ? ` 多出 ${stale.join(', ')}；` : ''),
    );
};
