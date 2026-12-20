import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { PLATFORM_NAMES } from '../../../../dev/dedicatus/checks/platformNames.mjs';
import { IPC_CHANNELS } from '../../../../dev/dedicatus/ipcChannels.mjs';
import { BOUNDARY_RULES } from '../../../../dev/dedicatus/rules.mjs';

// test/unit/dedicatus/contracts/providerRegistration.test.ts
// D122：providerRegistry.ts 裡登記的每個平臺，都要同時出現在 src/services/onlineMusic/README.md“接入一個新平臺”要求的地方：
// Dedicatus D110 擋得住介面直連它（它的 Transport，或者它在 sources/ 下的目錄）、D123 的 PLATFORM_NAMES（checks/platformNames.mjs）、
// UPSTREAMS.md；只在桌面端跑的平臺還要有 electron/<id>/ 的橋和 <id>-api-request 通道。少了哪一處，那兩條規則就不管這個平臺了（#874）。
//
// Folium 2.0：平臺逐家搬進 sources/<id>/（S5），搬過去的從 sources/*/mod.json 讀出來，和 providerRegistry.ts 靜態登記的
// 合在一起查。搬過去的平臺，上游說明在它自己的 README.md（原 UPSTREAMS.md 裡那一節），主程序的部分在 sources/<id>/main/
// 經模組執行時的 rpc 走，不再要 electron/<id>/ 和 <id>-api-request；兩處都認，搬的過程中哪一處在都算數。
// 搬過去的平臺由 D110 的 `sources/` 一併擋住；僅桌面端的名單也讀它自己 README.md 的標題（S5 遷波點時補的）。

const ROOT = path.resolve(__dirname, '../../../..');
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8');

/** providerRegistry.ts 裡登記的平臺 id（`registerOnlineMusicProvider(neteaseProvider)` → netease）。 */
const registeredIds = () => [...read('src/services/onlineMusic/providerRegistry.ts').matchAll(/^\s*registerOnlineMusicProvider\((\w+)Provider\);/gm)]
    .map(match => match[1]);

/** sources/<目錄>/mod.json 宣告的音源 id → 它的目錄（內建音源的 id 就是目錄名，內建清單校驗管這一條）。 */
const sourceDirs = (): Map<string, string> => {
    const dir = path.join(ROOT, 'sources');
    const found = new Map<string, string>();
    if (!existsSync(dir)) return found;
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const manifest = path.join(dir, entry.name, 'mod.json');
        if (!entry.isDirectory() || !existsSync(manifest)) continue;
        const declared = (JSON.parse(readFileSync(manifest, 'utf8')) as { sources?: { id: string }[] }).sources ?? [];
        declared.forEach(source => found.set(source.id, `sources/${entry.name}`));
    }
    return found;
};

/** D110 的規則要擋住的、代表一個平臺的檔案：搬進 sources/ 的是它目錄下的檔案，沒搬的是它的 Transport。 */
const D110 = BOUNDARY_RULES.find(rule => rule.code === 'D110');
const platformFile = (id: string, sourceDir: string | undefined) => (
    sourceDir ? `${sourceDir}/client/index.ts` : `src/services/onlineMusic/${id}/${id}Transport.ts`
);

describe('D122 every registered platform is registered everywhere', () => {
    const sources = sourceDirs();
    const ids = [...new Set([...registeredIds(), ...sources.keys()])];

    it('reads the registered platforms, so the pattern still matches something', () => {
        expect(ids).toContain('qq');
        expect(ids.length).toBeGreaterThan(5);
        // 每一處註冊都按這個寫法認得出：改成條件註冊、縮排或別的寫法，這裡先失敗，而不是悄悄少查一個平臺
        const calls = read('src/services/onlineMusic/providerRegistry.ts').match(/(?<!function )\bregisterOnlineMusicProvider\(/g) ?? [];
        expect(registeredIds().length, 'D122：providerRegistry.ts 里有认不出的注册写法').toBe(calls.length);
    });

    it('names each platform in the architecture rules and UPSTREAMS.md (or, moved to sources/, its own README.md)', () => {
        expect(D110, 'D110 还在 rules.mjs 里').toBeDefined();
        const upstreams = read('src/services/onlineMusic/UPSTREAMS.md');
        const missing = ids.flatMap(id => [
            ...(D110?.to.test(platformFile(id, sources.get(id)))
                ? []
                : [`${id}：dev/dedicatus/rules.mjs 的 D110 挡不住 ${platformFile(id, sources.get(id))}`]),
            ...(Object.hasOwn(PLATFORM_NAMES, id) ? [] : [`${id}：dev/dedicatus/checks/platformNames.mjs 的 PLATFORM_NAMES 没有它`]),
            ...(upstreams.includes(`（\`${id}\``) || (sources.has(id) && existsSync(path.join(ROOT, sources.get(id) as string, 'README.md')))
                ? []
                : [`${id}：UPSTREAMS.md 没有它的一节${sources.has(id) ? `，${sources.get(id)}/README.md 也没有` : ''}`]),
        ]);
        expect(missing, 'D122：照 src/services/onlineMusic/README.md“接入一个新平台”把这几处补上').toEqual([]);
    });

    it('gives each desktop-only platform its bridge and its request channel (or, moved to sources/, its main entry)', () => {
        // 僅桌面端的平臺：UPSTREAMS.md 的標題，和搬進 sources/ 的平臺自己 README.md 的標題（S5 起那一節隨平臺搬走）。
        const DESKTOP_ONLY = /^#{1,2} .*（`(\w+)`，僅桌面端）/gm;
        const readmes = [...new Set(sources.values())].map(dir => path.join(dir, 'README.md')).filter(file => existsSync(path.join(ROOT, file)));
        const desktopOnly = [read('src/services/onlineMusic/UPSTREAMS.md'), ...readmes.map(read)]
            .flatMap(text => [...text.matchAll(DESKTOP_ONLY)].map(match => match[1]));
        expect(desktopOnly.length).toBeGreaterThan(0);
        const missing = desktopOnly.flatMap((id) => {
            const moved = sources.get(id);
            if (moved) return existsSync(path.join(ROOT, moved, 'main')) ? [] : [`${id}：${moved}/main/ 不在`];
            return [
                ...(existsSync(path.join(ROOT, 'electron', id)) ? [] : [`${id}：没有 electron/${id}/ 的桥`]),
                ...(Object.hasOwn(IPC_CHANNELS, `${id}-api-request`) ? [] : [`${id}：没有 ${id}-api-request 通道`]),
            ];
        });
        expect(missing, 'D122：只在桌面端跑的平台要有主进程的桥和请求通道').toEqual([]);
    });
});
