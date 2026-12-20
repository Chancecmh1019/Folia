import React, { useEffect, useState } from 'react';
import { motionValue } from 'framer-motion';
import ProgressBar from '../../src/components/ProgressBar';
import { installNativeDragGuard } from '../../src/utils/nativeDragGuard';
import type { ProbeDefinition } from './definition';
// dev/probes/nativeDragGuard.probe.tsx

const currentTime = motionValue(30);

// 自包含的封面圖，避免探針依賴網路
const COVER_SRC = `data:image/svg+xml;utf8,${encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" fill="#c2410c"/></svg>',
)}`;

/**
 * 復現 #394：頁面上存在選區（封面圖、文字、Ctrl+A）時，在進度條或設定滑塊上按下並拖動，
 * 瀏覽器會改為發起原生 drag，滑塊收到 pointercancel 後失效。
 * 探針裡並排放了進度條、兩種原生 range、文本框和 contenteditable，
 * 用 `?guard=0` 或 mount 引數 guard=false 關掉保護來復現，預設與產品一致（開啟）。
 * 所有結果都映象到 data 屬性，供用例斷言。
 */
const NativeDragGuardProbe: React.FC<{ guard?: boolean }> = ({ guard = true }) => {
    const [seeks, setSeeks] = useState<string[]>([]);
    const [volume, setVolume] = useState(50);
    const [volumeCancels, setVolumeCancels] = useState(0);
    const [dragStarts, setDragStarts] = useState<string[]>([]);
    const [dragPrevented, setDragPrevented] = useState<boolean[]>([]);

    useEffect(() => (guard ? installNativeDragGuard() : undefined), [guard]);

    // 記錄每次 dragstart 及其最終是否被阻止（冒泡到 window 時 defaultPrevented 已定）
    useEffect(() => {
        const onDragStart = (event: DragEvent) => {
            const target = event.target;
            const name = target instanceof Element ? target.tagName : (target as Node)?.nodeName ?? '?';
            setDragStarts(prev => [...prev, name]);
            setDragPrevented(prev => [...prev, event.defaultPrevented]);
        };
        window.addEventListener('dragstart', onDragStart);
        return () => window.removeEventListener('dragstart', onDragStart);
    }, []);

    return (
        <div
            className="flex w-[640px] flex-col gap-6 p-8 text-zinc-100"
            data-probe-guard={guard ? 'on' : 'off'}
            data-probe-seeks={seeks.join(',')}
            data-probe-volume={volume}
            data-probe-volume-cancels={volumeCancels}
            data-probe-dragstarts={dragStarts.join(',')}
            data-probe-dragprevented={dragPrevented.join(',')}
        >
            <img data-probe="cover" src={COVER_SRC} alt="cover" width={120} height={120} />
            <a data-probe="link" href="https://example.com/">link target</a>
            <p data-probe="text" className="text-sm">Some body text that can be selected, like a track title.</p>

            <div data-probe="progress" className="w-full">
                <ProgressBar
                    currentTime={currentTime}
                    duration={240}
                    onSeek={time => setSeeks(prev => [...prev, time.toFixed(0)])}
                />
            </div>

            <input
                data-probe="volume"
                type="range"
                min={0}
                max={100}
                value={volume}
                onChange={event => setVolume(Number(event.target.value))}
                onPointerCancel={() => setVolumeCancels(count => count + 1)}
                className="w-full"
            />

            <input data-probe="field" type="text" defaultValue="select me in the input" className="rounded bg-zinc-800 px-2 py-1" />
            <textarea data-probe="area" defaultValue="textarea content to select" className="rounded bg-zinc-800 px-2 py-1" />
            <div data-probe="editable" contentEditable suppressContentEditableWarning className="rounded bg-zinc-800 px-2 py-1">
                editable content to select
            </div>
            <img data-probe="draggable-cover" data-native-drag="allow" src={COVER_SRC} alt="allowed" width={40} height={40} />
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'nativeDragGuard',
    title: 'Native drag guard (#394)',
    description: '存在选区时拖动进度条与滑块：原生 drag 不得抢走 pointer 手势，文本框内的选择与拖拽保持可用。',
    Component: NativeDragGuardProbe as React.ComponentType,
};

export default probe;
