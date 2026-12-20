import { traditionalMusicText } from "../../../utils/traditionalMusicDisplay";
import React, { useEffect, useRef, useState } from 'react';
import type { SearchKind } from '../../../stores/useSearchNavigationStore';

// src/components/app/search/SearchComposition.tsx
// 搜尋頁底下的至上主義構圖（只是裝飾，螢幕閱讀器跳過）。幾何形的站位按搜的種類換（search.css 的 data-search-kind），
// 換種類時移過去；掛上時依次飛入。豎排的碎字是正在搜的詞。換來源時整幅構圖轉到那個來源的站位，同時一道墨色寬頻
// 和一條強調色細線斜著掃過一次（search.css 的 .search-sweep）；降低動態效果時沒有掃帶，站位直接落下。

type SearchCompositionProps = {
    kind: SearchKind;
    query: string;
    /** 選著的來源：變了就掃一次。 */
    source: string;
    /** 它在來源列表裡排第幾：按它挑整幅構圖的站位。 */
    sourceIndex: number;
};

// 整幅構圖的幾種站位（轉角、橫移、豎移），按來源的位置輪流用；第一個來源是原位。
const STAGE_POSES: ReadonlyArray<{ turn: number; x: number; y: number }> = [
    { turn: 0, x: 0, y: 0 },
    { turn: -5, x: -3, y: 2 },
    { turn: 4, x: 2, y: -3 },
    { turn: -2, x: 4, y: 4 },
];

const SearchComposition: React.FC<SearchCompositionProps> = ({ kind, query, source, sourceIndex }) => {
    // 掛上時不掃（那時有飛入），來源換了才掃：每換一次換一個 key，掃帶重新掛上、動畫重新放。
    const [sweep, setSweep] = useState(0);
    const shownSource = useRef(source);
    useEffect(() => {
        if (shownSource.current === source) return;
        shownSource.current = source;
        setSweep(count => count + 1);
    }, [source]);
    const pose = STAGE_POSES[Math.max(0, sourceIndex) % STAGE_POSES.length];

    return (
        <div className="search-composition" data-search-kind={kind} aria-hidden="true">
            <div
                className="search-composition-stage"
                style={{
                    '--search-stage-turn': `${pose.turn}deg`,
                    '--search-stage-x': `${pose.x}vw`,
                    '--search-stage-y': `${pose.y}vh`,
                } as React.CSSProperties}
            >
                <div className="search-figure is-line is-first"><i /></div>
                <div className="search-figure is-line is-second"><i /></div>
                <div className="search-figure is-slab"><i /></div>
                <div className="search-figure is-disc"><i /></div>
                <div className="search-figure is-dot"><i /></div>
                <div className="search-figure is-bar"><i /></div>
                <div className="search-figure is-hatch"><i /></div>
                <div className="search-figure is-dots"><i>· · ·</i></div>
                {query.trim() && <div className="search-figure is-word"><i>{traditionalMusicText(query.trim())}</i></div>}
            </div>
            {sweep > 0 && (
                <div key={sweep} className="search-sweep">
                    <i className="is-band" />
                    <i className="is-rule" />
                </div>
            )}
        </div>
    );
};

export default React.memo(SearchComposition);
