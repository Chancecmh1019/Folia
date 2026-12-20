import type { AmllDbPlatform, SongResult } from '../../types';
import type { AmllApiSearchParams, AmllApiSongItem } from './providers/amllApi';

// src/utils/lyrics/amllDbCandidates.ts
// AMLL 官方搜尋結果到歌詞匹配候選的純對映。

const QUERY_SEPARATOR = /\s+-\s+/u;
// 不含 /：本地歌手已在入庫時按 / 拆分，剩下的 / 多半是名字的一部分（如 AC/DC）
const ARTIST_SEPARATOR = /\s*[,，、&]\s*|\s+(?:feat\.?|ft\.?)\s+/iu;

// 去掉歌名末尾的括號說明，如「Idol (TV Size)」→「Idol」。musicName 按包含匹配，帶字尾就搜不到原曲
const stripTitleSuffix = (title: string): string => (
    title.replace(/(?:\s*[(\[（【][^)\]）】]*[)\]）】])+\s*$/u, '').trim() || title
);

// 預設查詢是「歌名 - 歌手 - 專輯」，按結構化引數搜，有結果就停：
//   歌名 + 第一位歌手 → 去掉括號字尾的歌名 + 第一位歌手 → 只用去掉字尾的歌名。
// 結構化引數不匹配歌詞正文，短歌名（如「雨」）不會搜出一堆正文裡有這個字的歌。
// 不含「 - 」的輸入（只有歌名，或手動輸入的關鍵詞）先當歌名搜，搜不到再用 q 整體搜
// （q 同時匹配曲名、歌手、專輯和歌詞正文）。
export function buildAmllDbSearchQueries(query: string): AmllApiSearchParams[] {
    const parts = query.split(QUERY_SEPARATOR).map(part => part.trim()).filter(Boolean);
    if (parts.length === 0) {
        return [];
    }
    if (parts.length === 1) {
        return [{ musicName: parts[0] }, { q: parts[0] }];
    }

    const [musicName, artist] = parts;
    const baseName = stripTitleSuffix(musicName);
    const artistName = artist.split(ARTIST_SEPARATOR)[0]?.trim();
    const queries: AmllApiSearchParams[] = artistName ? [{ musicName, artistName }] : [];
    if (artistName && baseName !== musicName) {
        queries.push({ musicName: baseName, artistName });
    }
    queries.push({ musicName: baseName });
    return queries;
}

const toMediaId = (value: string): string | number => (
    /^\d+$/.test(value) && Number.isSafeInteger(Number(value)) ? Number(value) : value
);

// 候選的 id 用平臺 ID（優先網易雲，其次 QQ），與按平臺 ID 取歌詞、已儲存的匹配記錄保持一致；
// 兩個平臺都沒有的條目 Folia 無法關聯，跳過。
// artistNames / musicNames / albumNames 是同一物件的多語言別名，不是合作歌手列表：
// 這裡全部放進 artists 只為匹配評分能認出譯名，不能當作歌曲後設資料寫入本地庫（見 sourceProvidesSongMetadata）。
export function toAmllDbSongResult(item: AmllApiSongItem): SongResult | null {
    const ncmId = item.ncmMusicIds?.[0];
    const qqId = item.qqMusicIds?.[0];
    const platform: AmllDbPlatform | null = ncmId ? 'ncm' : qqId ? 'qq' : null;
    const platformId = ncmId ?? qqId;
    if (!platform || !platformId) {
        return null;
    }

    const id = toMediaId(platformId);
    return {
        id,
        name: item.musicNames?.[0] || 'Unknown Song',
        artists: (item.artistNames ?? []).map((name, index) => ({ id: index, name })),
        album: { id: 0, name: item.albumNames?.[0] ?? '' },
        // 官方搜尋不返回時長，評分時時長項按未知處理
        durationMs: 0,
        amllDbPlatform: platform,
        ...(platform === 'qq' && typeof id === 'string' ? { qqMid: id } : {}),
    };
}

// 同一首歌的多個歷史版本共享平臺 ID，只保留排在前面的一條（官方按相關性、時間、id 排序）。
// 顯示的名稱可能來自舊版本；取歌詞時按平臺 ID 查，官方返回的是最新記錄。
export function toAmllDbSongResults(items: readonly AmllApiSongItem[]): SongResult[] {
    const seen = new Set<string>();
    const results: SongResult[] = [];
    for (const item of items) {
        const result = toAmllDbSongResult(item);
        if (!result) {
            continue;
        }
        // 各版本的 ID 列表順序可能不同，任一平臺 ID 重複就視為同一首歌
        const keys = [
            ...(item.ncmMusicIds ?? []).map(id => `ncm:${id}`),
            ...(item.qqMusicIds ?? []).map(id => `qq:${id}`),
        ];
        if (keys.some(key => seen.has(key))) {
            continue;
        }
        keys.forEach(key => seen.add(key));
        results.push(result);
    }
    return results;
}
