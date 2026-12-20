import type { BravaisDisplay } from './bravaisDisplay';
import type { BravaisLayer } from './bravaisLayer';
import { detectRemovedEntries } from './bravaisRemoval';

// src/library/suites/bravais/bravaisDisplayUpdate.ts
// 同一層的資料更新（載入、補頁、過濾、排序、移除、正在播放換了）該怎麼換上牆，純規則：
// - refresh：牆上的內容規則沒變（只是縫裡的東西、回撥、正在播放 / 佇列標記變了），不比較、不翻牌；
// - filter：進出有限態或過濾詞變了——屏內內容變了的 slot 都翻，從縫的兩側邊緣開始（設計稿 §7 轉場表）；
// - removal：一次移除——先把消失的條目翻成牆面、翻完再換上新資料（展示層按住舊幀，bravaisRemoval）；
// - update：其餘（資料到達、補頁、排序、換日期、重新拉取）只翻變了的 slot，從起點磁貼或縫開始。

export type BravaisDataUpdate =
    | { kind: 'refresh' }
    | { kind: 'filter' }
    | { kind: 'removal'; removed: ReadonlySet<string> }
    | { kind: 'update' };

const sameWall = (a: BravaisLayer['wall'], b: BravaisLayer['wall']) => (
    (a?.periodCount ?? 0) === (b?.periodCount ?? 0)
    && (a?.planCount ?? 0) === (b?.planCount ?? 0)
    && (a?.filterKey ?? '') === (b?.filterKey ?? '')
);

export const decideDataUpdate = (previous: BravaisDisplay, layer: BravaisLayer): BravaisDataUpdate => {
    const before = previous.layer;
    if (before.items === layer.items && before.mode === layer.mode && sameWall(before.wall, layer.wall)) return { kind: 'refresh' };
    if (before.mode !== layer.mode || (before.wall?.filterKey ?? '') !== (layer.wall?.filterKey ?? '')) return { kind: 'filter' };
    const removed = detectRemovedEntries(before.items, layer.items);
    return removed ? { kind: 'removal', removed } : { kind: 'update' };
};
