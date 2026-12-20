import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { getCacheTableName } from '../../../../src/services/repositories/cacheRepository';
import { matchesCategory } from '../../../../src/services/repositories/cacheUsage';

// test/unit/dedicatus/contracts/cacheCategories.test.ts
// D509：每種歌曲資源快取（SongResourceKind）的鍵都要在 cacheRepository 的分表和 cacheUsage 的清理分類裡有歸屬：
// 落進 api_cache 兜底表的條目“變成清不掉的孤兒”，也不計進用量（src/services/onlineMusic/README.md）。
// 每個鍵恰好屬於一個清理分類。

const ROOT = path.resolve(__dirname, '../../../..');
const CATEGORIES = ['playlist', 'lyrics', 'cover', 'analysis', 'volumeBalance', 'media'] as const;

/**
 * 還沒歸進清理分類的種類，寫明原因；歸好以後刪掉這一條。
 * （2026-11-08 的 theme 已經不是資源種類了：沒有任何地方按它取快取，歌曲的 AI 主題存在 dual_theme_ 鍵下，見 services/themeCache.ts。）
 */
const KNOWN_UNCATEGORIZED: Record<string, string> = {};

/** resourceKeys.ts 裡的 SongResourceKind，以及 getSongResourceCacheKey 會用到的帶版本的寫法。 */
const resourceKinds = () => {
    const text = readFileSync(path.join(ROOT, 'src/services/onlineMusic/resourceKeys.ts'), 'utf8');
    const union = /export type SongResourceKind = ([^;]+);/.exec(text)?.[1] ?? '';
    const kinds = [...union.matchAll(/'(\w+)'/g)].map(match => match[1]);
    const versioned = [...text.matchAll(/\?\s*'(\w+_v\d+)'/g)].map(match => match[1]);
    return [...kinds, ...versioned];
};

describe('D509 every song resource cache key has a table and a cleanup category', () => {
    const kinds = resourceKinds();

    it('reads the resource kinds, so the pattern still matches something', () => {
        expect(kinds).toEqual(expect.arrayContaining(['audio', 'lyric', 'cover', 'replayGain', 'cover_v2']));
    });

    it('keeps each kind out of the api_cache fall-through table', () => {
        const fallThrough = kinds.filter(kind => getCacheTableName(`${kind}_netease_123`) === 'api_cache');
        expect(fallThrough, 'D509：在 cacheRepository.ts 的 getCacheTableName 里给这些前缀分表').toEqual([]);
    });

    it('puts each kind in exactly one cleanup category', () => {
        const wrong = kinds
            .filter(kind => !Object.hasOwn(KNOWN_UNCATEGORIZED, kind.replace(/_v\d+$/, '')))
            .map(kind => ({ kind, categories: CATEGORIES.filter(category => matchesCategory(`${kind}_netease_123`, category)) }))
            .filter(entry => entry.categories.length !== 1)
            .map(entry => `${entry.kind}：${entry.categories.join('、') || '没有分类'}`);
        expect(wrong, 'D509：在 cacheUsage.ts 的 matchesCategory 里给这些前缀归类（恰好一个）').toEqual([]);
    });

    it('lists as uncategorized only kinds that really are', () => {
        const nowCategorized = Object.keys(KNOWN_UNCATEGORIZED)
            .filter(kind => CATEGORIES.some(category => matchesCategory(`${kind}_netease_123`, category)));
        expect(nowCategorized, 'D509：这些已经归好类了，从 KNOWN_UNCATEGORIZED 删掉').toEqual([]);
    });
});
