import React, { useCallback, useState } from 'react';
import LyricFilterSettingsModal from '../../src/components/modal/LyricFilterSettingsModal';
import type { LyricFilterDraft } from '../../src/components/modal/LyricFilterSettingsModal';
import { parseLyricsByFormat } from '../../src/utils/lyrics/parserCore';
import { DEFAULT_LYRIC_STAFF_ABSORB_MODE, DEFAULT_LYRIC_STAFF_MIN_DWELL_SECONDS } from '../../src/utils/lyrics/staffCreditsPolicy';
import type { ProbeDefinition } from './definition';
// dev/probes/lyricFilterModal.probe.tsx

/**
 * 歌詞過濾面板整體。
 *
 * 主要盯儲存按鈕的可用性：自定義識別規則填了非法正則後切到「始終顯示」，輸入框和報錯
 * 都會收起來，此時按鈕必須重新可點——否則使用者只能切回去清空，介面上卻看不到原因。
 * 這類「校驗物件已經不在螢幕上了」的狀態，單測和整應用截圖都不容易盯住。
 */
const SAMPLE = [
    '[00:00.00]作词 Lyricist：A',
    '[00:00.20]作曲 Composer：B',
    '[00:00.40]编曲 Arranger：C',
    '[00:03.00]第一句歌词',
    '[00:07.00]第二句歌词',
].join('\n');

const LyricFilterModalProbe: React.FC = () => {
    const [savedDraft, setSavedDraft] = useState<LyricFilterDraft | null>(null);
    const loadPreviewLyrics = useCallback(async () => parseLyricsByFormat('lrc', SAMPLE), []);

    return (
        <div className="min-h-screen bg-zinc-950">
            <div data-probe-saved-draft={savedDraft ? JSON.stringify(savedDraft) : ''} />
            <LyricFilterSettingsModal
                isOpen
                isDaylight={false}
                currentSongTitle="某首歌"
                initialRules={[]}
                initialStaffPolicy="smart"
                initialStaffMinDwellSeconds={DEFAULT_LYRIC_STAFF_MIN_DWELL_SECONDS}
                initialStaffAbsorbMode={DEFAULT_LYRIC_STAFF_ABSORB_MODE}
                initialStaffPattern=""
                loadPreviewLyrics={loadPreviewLyrics}
                onClose={() => {}}
                onSave={setSavedDraft}
            />
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'lyricFilterModal',
    title: '歌词过滤面板',
    description: '两套机制的开关归属，以及非法 staff 正则被收起后保存按钮能否恢复',
    Component: LyricFilterModalProbe,
};

export default probe;
