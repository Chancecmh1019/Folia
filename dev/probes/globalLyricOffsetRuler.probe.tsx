import React, { useState } from 'react';
import GlobalLyricOffsetRuler from '../../src/components/modal/settings/GlobalLyricOffsetRuler';
import { settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { kitMotionTokens } from '../../src/components/modal/settings/kit/motion';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import { clampGlobalLyricTimelineOffsetMs, GLOBAL_LYRIC_TIMELINE_OFFSET_LIMIT_MS } from '../../src/stores/useLyricSettingsStore';
import type { ProbeDefinition } from './definition';
// dev/probes/globalLyricOffsetRuler.probe.tsx

/**
 * 刻度尺的坑都在瀏覽器裡：mask 裁掉邊緣後中線還得留住、刻度帶的 transform 與命中區
 * 是否互相蓋住、pointer capture 拖動是否跟手。這裡復刻校準卡片的深色外框來看真實觀感。
 */
const GlobalLyricOffsetRulerProbe: React.FC = () => {
    const [valueMs, setValueMs] = useState(0);

    return (
        <div
            className="flex min-h-screen items-center justify-center p-10"
            // 刻度尺的顏色和動效取設定外框給的變數，平時由彈窗給，探針裡自己給。
            style={{ ['--text-primary' as string]: '#fafafa', ...settingsTokens(false, DEFAULT_THEME), ...kitMotionTokens(false) }}
            data-probe-offset={valueMs}
        >
            <div className="w-full max-w-xl rounded-2xl border border-white/10 bg-white/[0.03] p-5">
                <div className="mb-4 text-center font-mono text-3xl font-semibold tabular-nums text-white">
                    {valueMs > 0 ? `+${valueMs}` : valueMs}
                    <span className="ml-1 text-sm text-white/50">ms</span>
                </div>
                <GlobalLyricOffsetRuler
                    valueMs={valueMs}
                    limitMs={GLOBAL_LYRIC_TIMELINE_OFFSET_LIMIT_MS}
                    ariaLabel="Global timing offset"
                    onChange={(next) => setValueMs(clampGlobalLyricTimelineOffsetMs(next))}
                />
            </div>
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'globalLyricOffsetRuler',
    title: '全域性時間偏移 · 刻度尺',
    description: '中線固定、刻度帶跟手的延遲校準尺。驗證 mask 邊緣、命中區與拖動跟手度。',
    Component: GlobalLyricOffsetRulerProbe,
};

export default definition;
