import React from 'react';
import type { LibrarySuiteStageProps } from '../core/suite/suite.contract';
import type { ResolvedLibraryStage } from '../registry';
import { useLibraryPlayerOcclusionReporter } from './useLibraryPlayerOcclusionReporter';

// src/library/app/LibrarySuiteStageSlot.tsx
// 集合宿主裡 stage 的掛載位（B1）：只掛生效 suite 的 stage（registry.resolveLibraryStage 的結果），沒有就什麼都不渲染，
// 也就不會觸發任何 lazy chunk。Suspense 按 suite 加 key：換成另一套帶 stage 的 suite 時重掛，同一套 suite 下
// 開啟 / 關閉集合（navigation 變化）只是換 props，不重掛。
// B6b：reportPlayerOcclusion 由掛載位提供（見 useLibraryPlayerOcclusionReporter），掛載位解除安裝、換 suite 時自動復位；
// reportPlayerBackdrop（透出畫面的歌詞 / 模糊）同一個持有者、同樣復位。

type LibrarySuiteStageSlotProps = Omit<LibrarySuiteStageProps, 'reportPlayerOcclusion' | 'reportPlayerBackdrop'> & {
    stage: ResolvedLibraryStage | null;
};

const LibrarySuiteStageSlot: React.FC<LibrarySuiteStageSlotProps> = ({ stage, ...stageProps }) => {
    const { reportPlayerOcclusion, reportPlayerBackdrop } = useLibraryPlayerOcclusionReporter(stage?.suiteId ?? null);
    if (!stage) return null;
    const Stage = stage.component;
    return (
        <React.Suspense key={stage.suiteId} fallback={null}>
            <Stage {...stageProps} reportPlayerOcclusion={reportPlayerOcclusion} reportPlayerBackdrop={reportPlayerBackdrop} />
        </React.Suspense>
    );
};

// 宿主隨首頁資料頻繁重渲染；props 不變時不必讓整面牆跟著重渲染。
export default React.memo(LibrarySuiteStageSlot);
