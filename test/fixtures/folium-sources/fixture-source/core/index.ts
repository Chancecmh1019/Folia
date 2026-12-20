import type { FoliumSourceDef, FoliumSourceSong, FoliumText } from '@folia/folium';
import { errorMessage } from '@folia/folium-source-kit';
// test/fixtures/folium-sources/fixture-source/core/index.ts
// 建置夾具音源的核心（Folium 2.0 方案 §8 的 core 形態）：createSource(env) 交回音源定義，不認識桌面還是測試，
// 到 main 入口的呼叫和文字都由 env 注入。桌面上 client 入口注入 folium.rpc 與 folium.i18n；單測由
// test/unit/helpers/builtinSources.ts 注入測試用的 env。

/** core 要的環境：和 test/unit/helpers/builtinSources.ts 的 BuiltinSourceTestEnv 同形。 */
export interface FixtureSourceEnv {
    /** 調 main 入口登記的處理器。 */
    call<T>(name: string, ...args: unknown[]): Promise<T>;
    /** 模組自己語言表裡的一條文字。 */
    text(key: string, params?: Record<string, string | number>): FoliumText;
}

/** main 入口答的一行。 */
export interface ProbeRow {
    id: string;
    title: string;
    artist: string;
}

const toSong = (row: ProbeRow): FoliumSourceSong => ({
    id: row.id,
    title: row.title,
    artists: [{ id: `artist-${row.artist}`, name: row.artist }],
    durationMs: 6000,
});

/** 夾具音源 `probe`：搜尋和按 id 取歌，答案全由 main 入口經各種依賴拼出來。 */
export const createSource = (env: FixtureSourceEnv): FoliumSourceDef => ({
    id: 'probe',
    displayName: env.text('source.name'),
    shortName: env.text('source.short'),
    mark: { letter: '构', color: '#3a9d6e' },
    capabilities: {
        'search@1': {
            access: 'anonymous',
            searchSongs: async (query, limit, offset) => {
                let rows: ProbeRow[];
                try {
                    rows = await env.call<ProbeRow[]>('search', query);
                } catch (error) {
                    throw new Error(`probe search failed: ${errorMessage(error)}`, { cause: error });
                }
                return { items: rows.slice(offset, offset + limit).map(toSong), total: rows.length, hasMore: offset + limit < rows.length };
            },
        },
        'songs@1': {
            access: 'anonymous',
            getSong: async (id) => {
                const row = await env.call<ProbeRow | null>('song', id);
                return row ? toSong(row) : null;
            },
        },
    },
});
