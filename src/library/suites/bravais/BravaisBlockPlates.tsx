import React, { memo } from 'react';
import { countRender } from '../../../dev/renderCount';
import type { PlateBlock } from './bravaisBlockPlate';

// src/library/suites/bravais/BravaisBlockPlates.tsx
// 一個塊的實色底板（設計稿 §11）：內聯 SVG，實色、evenodd 路徑（外框減去窗洞），放在世界層裡、磁貼之下。
// 只在路徑或外框變了時渲染（countRender('BravaisBlockPlate') 記的就是重畫次數）；聚焦卡讓位期間路徑由
// useBravaisReflowDriver 與磁貼同一幀逐幀直接寫，掛著 data-bravais-plate-live。

type BravaisBlockPlateProps = Pick<PlateBlock, 'x' | 'y' | 'width' | 'height' | 'd'> & {
    blockKey: string;
    holeCount: number;
};

const round = (value: number) => Math.round(value * 100) / 100;

function BravaisBlockPlate({ blockKey, x, y, width, height, d, holeCount }: BravaisBlockPlateProps) {
    countRender('BravaisBlockPlate');
    const w = round(width);
    const h = round(height);
    return (
        <svg
            className="bravais-block-plate"
            data-bravais-plate-block={blockKey}
            data-bravais-plate-holes={holeCount}
            width={w}
            height={h}
            viewBox={`0 0 ${w} ${h}`}
            style={{ transform: `translate(${round(x)}px, ${round(y)}px)` }}
            aria-hidden="true"
            focusable="false"
        >
            <path d={d} fillRule="evenodd" />
        </svg>
    );
}

const MemoPlate = memo(BravaisBlockPlate);

/** 一半世界層裡的全部塊底板（畫在磁貼之前，所以在磁貼之下）。 */
const BravaisBlockPlates: React.FC<{ blocks: readonly PlateBlock[] }> = ({ blocks }) => (
    <>
        {blocks.map(block => (
            <MemoPlate
                key={block.key}
                blockKey={block.key}
                x={block.x}
                y={block.y}
                width={block.width}
                height={block.height}
                d={block.d}
                holeCount={block.holes.length}
            />
        ))}
    </>
);

export default BravaisBlockPlates;
