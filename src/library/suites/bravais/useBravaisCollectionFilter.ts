import { useLibrarySessionQuery } from '../../core/shared/useLibrarySessionQuery';
import { useBravaisSeamFilter } from './useBravaisSeamFilter';

// src/library/suites/bravais/useBravaisCollectionFilter.ts
// 集合頁與歌手頁的過濾（設計稿 §7.6「過濾：縫裡的輸入位」）：過濾詞在瀏覽會話裡（換 suite 不丟，與網格、TUI 同一個
// port），輸入是縫自己的輸入位（BravaisSeamFilterField），牆上打字經命令面板的 ownInput 交過來（useBravaisSeamFilter）。
// committedQuery 是牆與範圍實際用的過濾詞（防抖、輸入法組詞期間按住組詞開始前的那一個）。

export const useBravaisCollectionFilter = ({ sessionKey, isActive }: { sessionKey: string; isActive: boolean }) => {
    const { query, setQuery, port } = useLibrarySessionQuery(sessionKey);
    const committedQuery = useBravaisSeamFilter({ port, query, isActive });
    return { query, setQuery, committedQuery };
};
