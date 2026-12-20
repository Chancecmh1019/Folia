import React, { type Ref } from 'react';
import type { BravaisWallHint as BravaisWallHintModel } from './bravaisSeamModels';

// src/library/suites/bravais/BravaisWallHint.tsx
// 空牆上的說明（層描述的 wall.hint，文案見 bravaisEmptyWallHint）：在牆面上畫一段淡色的大字，當作牆的背景——在兩半牆之上、
// 縫之下，不接指標（拖動、點空白處照常落到牆上）。橫向區間每幀由 useBravaisFrame 寫（縫兩側較寬的那一邊，wallHintSpan），
// 這裡只管文字與顯隱：一直掛著，沒有說明時淡出（文字留到淡完），換了一條說明時新文字淡入。

const BravaisWallHint: React.FC<{
    ref?: Ref<HTMLDivElement>;
    /** 此刻要畫的說明；淡出途中是上一條。 */
    hint: BravaisWallHintModel | null;
    shown: boolean;
}> = ({ ref, hint, shown }) => (
    <div ref={ref} className="bravais-wall-hint" data-bravais-wall-hint={shown ? 'shown' : 'hidden'} aria-hidden={!shown || undefined}>
        {hint && (
            <div key={`${hint.title}\u0000${hint.body ?? ''}`} className="bravais-wall-hint-text">
                <p className="bravais-wall-hint-title">{hint.title}</p>
                {hint.body && <p className="bravais-wall-hint-body">{hint.body}</p>}
            </div>
        )}
    </div>
);

export default BravaisWallHint;
