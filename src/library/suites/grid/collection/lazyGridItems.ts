import { getPlaybackSongKey } from '../../../../utils/appPlaybackGuards';
import { getSongCoverUrl } from '../../../../services/onlineMusic/songMetadata';
import { formatSongName } from '../../../../utils/songNameFormatter';
import type { GridItem } from '../shared/polaroidCardParts';
import type { SongResult } from '../../../../types';
import { formatEntryKey } from '../../../core/collection/collectionEntries';

// src/library/suites/grid/collection/lazyGridItems.ts
// 網格項的**惰性**塑形。抽出來是為了兩件事：這一段的正確性很細（id 裡的重複序號、增量快取），
// 而它又必須與原來的 eager 版本產出**逐欄位相同**的物件 —— 所以要有單測釘住，不能靠讀程式碼相信。
//
// 為什麼需要它：原來 `displayTracks.map(...)` 會把整張歌單都塑形一遍。5000 首實測 120ms，
// 而網格一次只渲染視口附近的幾十張卡；分頁每來一頁還會整表重算一次（累計 O(N²/Batch)），
// 正好落在使用者剛點開、轉場還在飛的窗口裡。

// 重複序號的掃描與條目鍵屬於集合本身而不是網格，搬到了 library/core/collection/collectionEntries；
// 呼叫方直接引用 core 的規則，這裡只接收掃描結果並按需塑形網格項。

/** 一首曲目 → 一個網格項。與 GridView 早先的 eager 版本逐欄位一致。 */
export const shapeGridItem = (
    track: SongResult,
    index: number,
    occurrence: number,
): GridItem => ({
    id: formatEntryKey(getPlaybackSongKey(track), occurrence),
    name: formatSongName(track),
    searchText: [
        track.name,
        track.aliases?.join(' '),
        track.translatedNames?.join(' '),
    ].filter(Boolean).join(' '),
    coverUrl: getSongCoverUrl(track),
    subtitle: String(index + 1).padStart(2, '0'),
    description: track.artists?.map(artist => artist.name).join(', '),
    rawTrack: track,
    rawTrackIndex: index,
});

/**
 * 惰性陣列：`length` 立刻可用（視口計算只要它），真物件在被按下標讀到時才塑形並快取。
 *
 * `has` 陷阱是**必須**的：底層陣列是稀疏的（只設了 length），而 `map`/`filter`/`findIndex`
 * 會先用 `HasProperty` 跳過「空洞」—— 少了這個陷阱，搜尋過濾會靜默返回空陣列、封面預載入
 * 會靜默拿到 undefined。加上之後這些方法照常工作（它們本來就要讀全部下標）。
 */
export const createLazyGridItems = (
    tracks: SongResult[],
    occurrences: ReadonlyMap<number, number>,
): GridItem[] => {
    const target: GridItem[] = new Array(tracks.length);
    const shaped = new Map<number, GridItem>();
    const shapeAt = (index: number): GridItem => {
        const cached = shaped.get(index);
        if (cached) {
            return cached;
        }
        const built = shapeGridItem(tracks[index], index, occurrences.get(index) ?? 0);
        shaped.set(index, built);
        return built;
    };
    const isIndex = (property: string | symbol): number | null => {
        if (typeof property !== 'string') return null;
        const index = Number(property);
        return Number.isInteger(index) && index >= 0 && index < tracks.length ? index : null;
    };
    return new Proxy(target, {
        get(array, property, receiver) {
            const index = isIndex(property);
            return index === null ? Reflect.get(array, property, receiver) : shapeAt(index);
        },
        has(array, property) {
            const index = isIndex(property);
            return index === null ? Reflect.has(array, property) : true;
        },
        getOwnPropertyDescriptor(array, property) {
            const index = isIndex(property);
            if (index === null) {
                return Reflect.getOwnPropertyDescriptor(array, property);
            }
            return { configurable: true, enumerable: true, writable: false, value: shapeAt(index) };
        },
    });
};
