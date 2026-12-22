import React, { useMemo, useState } from 'react';
import LyricStaffSection from '../../src/components/modal/lyric-filter/LyricStaffSection';
import LyricRuleList, { lyricRuleLabel } from '../../src/components/modal/lyric-filter/LyricRuleList';
import { compileLyricLineRules, type LyricLineRule } from '../../src/utils/lyrics/lyricLineRules';
import { useTranslation } from 'react-i18next';
import { buildLyricFilterPreviewModel } from '../../src/components/modal/lyric-filter/buildLyricFilterPreviewModel';
import LyricFilterPreviewList from '../../src/components/modal/lyric-filter/LyricFilterPreviewList';
import { SettingsKitThemeContext, settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { kitMotionTokens } from '../../src/components/modal/settings/kit/motion';
import { parseLyricsByFormat } from '../../src/utils/lyrics/parserCore';
import { DEFAULT_LYRIC_STAFF_ABSORB_MODE, DEFAULT_LYRIC_STAFF_MIN_DWELL_SECONDS, type LyricStaffAbsorbMode, type LyricStaffPolicy } from '../../src/utils/lyrics/staffCreditsPolicy';
import { DAYLIGHT_THEME, DEFAULT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';
// dev/probes/lyricStaffSection.probe.tsx

/**
 * 開頭製作人員資訊的設定區塊 + 它驅動的預覽。
 *
 * 這裡要看的是判定結果會不會隨著控制元件即時變化：策略三態、每行停留滑塊和自定義正則
 * 任何一個動了，右邊的判定行和左邊的預覽標記都得跟著改。單測只能證明純函式算得對，
 * 證明不了這幾個受控輸入接對了地方——這類接線錯誤只在真實渲染裡暴露。
 *
 * 兩段歌詞分別對應「前奏夠長」和「前奏太短」，可以直接對比同一組設定下的兩種判定。
 * 逐行過濾那張卡也掛在這裡，是為了確認它的開關長在自己卡里、讀起來只管這條正則，
 * 而不是像早先那樣浮在面板頂部、被當成整個歌詞過濾的總開關。
 *
 * 頂部可以切亮色：策略三選一的選中態早先在亮色背景上和未選中看不出區別，
 * 兩種配色都要能一眼看出當前選的是哪個。
 */
const LONG_INTRO = [
    '[00:00.00]某首歌 - 某歌手',
    '[00:01.00]作詞 : A',
    '[00:01.20]作曲 : B',
    '[00:01.40]編曲 : C',
    '[00:01.60]制作人 : D',
    '[00:40.00]第一句歌詞',
    '[00:44.00]第二句歌詞',
].join('\n');

// 真實檔案長這樣：詞表只認得開頭幾條，後面是任意樂器/職位，中間還夾著 "#" 分隔行。
const SHORT_INTRO = [
    '[00:00.00]作詞 Lyricist：A',
    '[00:00.10]#',
    '[00:00.20]作曲 Composer：B',
    '[00:00.30]#',
    '[00:00.40]斯瓦希里語顧問 Swahili Language Consultant：C',
    '[00:00.50]#',
    '[00:00.60]樂隊 Orchestra：D',
    '[00:00.70]//',
    '[00:03.00]第一句歌詞',
    '[00:07.00]第二句歌詞',
].join('\n');

// 塊前一條短標題行、塊後一條詞表認不出來的短行，用來看吸收把塊撐大之後的效果。
// 行尾那句 "Ah~" 是反向對照：字數也很短，但唱足了三秒，按耗時應被放過。
const NEIGHBOURS = [
    '[00:00.00]某首歌 - 某歌手',
    '[00:01.00]作詞 : A',
    '[00:01.20]作曲 : B',
    '[00:01.40]Genshin Folk Ensemble',
    '[00:04.00]Ah~~~~~~',
    '[00:07.00]第一句歌詞',
    '[00:11.00]第二句歌詞',
].join('\n');

const SAMPLES = [
    { id: 'long-intro', label: '長前奏', lrc: LONG_INTRO },
    { id: 'short-intro', label: '短前奏', lrc: SHORT_INTRO },
    { id: 'neighbours', label: '塊外相鄰行', lrc: NEIGHBOURS },
] as const;

const LyricStaffSectionProbe: React.FC = () => {
    const [policy, setPolicy] = useState<LyricStaffPolicy>('smart');
    const [minDwell, setMinDwell] = useState(DEFAULT_LYRIC_STAFF_MIN_DWELL_SECONDS);
    const [absorbMode, setAbsorbMode] = useState<LyricStaffAbsorbMode>(DEFAULT_LYRIC_STAFF_ABSORB_MODE);
    const [pattern, setPattern] = useState('');
    const { t } = useTranslation();
    const [rules, setRules] = useState<LyricLineRule[]>([]);
    const [isDaylight, setIsDaylight] = useState(false);

    const parsed = useMemo(() => SAMPLES.map(sample => ({
        ...sample,
        lyrics: parseLyricsByFormat('lrc', sample.lrc),
    })), []);
    const theme = isDaylight ? DAYLIGHT_THEME : DEFAULT_THEME;
    const kitTheme = useMemo(() => ({ isDaylight, theme }), [isDaylight, theme]);

    return (
        <SettingsKitThemeContext.Provider value={kitTheme}>
        <div
            data-probe-daylight={String(isDaylight)}
            className={`min-h-screen p-8 ${isDaylight ? 'bg-zinc-100' : 'bg-zinc-950'}`}
            // 元件讀的是主題變數，探針要跟著 baseThemes 一起翻，否則亮色下全是白字白底。
            style={{
                '--text-primary': isDaylight ? DAYLIGHT_THEME.primaryColor : DEFAULT_THEME.primaryColor,
                '--text-secondary': isDaylight ? DAYLIGHT_THEME.secondaryColor : DEFAULT_THEME.secondaryColor,
            } as React.CSSProperties}
        >
            <button
                type="button"
                data-probe-toggle-daylight
                onClick={() => setIsDaylight(previous => !previous)}
                className={`mb-6 rounded-lg border px-3 py-1.5 text-xs font-semibold ${
                    isDaylight ? 'border-black/15 text-zinc-900' : 'border-white/15 text-zinc-200'
                }`}
            >
                {isDaylight ? 'daylight' : 'dark'}
            </button>
            <div className="grid gap-6 lg:grid-cols-2">
            {parsed.map(({ id, label, lyrics }) => {
                const preview = buildLyricFilterPreviewModel(lyrics, compileLyricLineRules(rules), {
                    policy,
                    minDwellSeconds: minDwell,
                    absorbMode,
                    pattern,
                });

                return (
                    <div
                        key={id}
                        data-probe-sample={id}
                        // 這幾塊是用設定視窗的共用控制元件畫的，顏色和動效變數平時由彈窗外框給，探針裡自己給。
                        className="st-window rounded-2xl bg-[var(--st-win)] p-4 text-[color:var(--st-t1)]"
                        style={{ ...settingsTokens(isDaylight, theme), ...kitMotionTokens(false) }}
                    >
                        <div className={`mb-3 text-xs font-semibold ${isDaylight ? 'text-zinc-500' : 'text-zinc-400'}`}>{label}</div>
                        <div className="mb-4">
                            <LyricRuleList rules={rules} songLines={[]} perRule={new Map()} hasLibrary={false} onChange={setRules} />
                        </div>
                        <LyricStaffSection
                            policy={policy}
                            minDwellSeconds={minDwell}
                            absorbMode={absorbMode}
                            pattern={pattern}
                            onPolicyChange={setPolicy}
                            onMinDwellChange={setMinDwell}
                            onAbsorbModeChange={setAbsorbMode}
                            onPatternChange={setPattern}
                        />
                        <div className="mt-4 rounded-xl bg-[var(--st-pv)] p-3" data-probe-preview={id}>
                            <LyricFilterPreviewList isLoading={false} rows={preview.rows} staff={preview.staff} staffPolicy={policy} ruleLabel={rule => lyricRuleLabel(t, rule)} pickedIndex={null} onPickLine={() => {}} />
                        </div>
                    </div>
                );
            })}
            </div>
        </div>
        </SettingsKitThemeContext.Provider>
    );
};

const probe: ProbeDefinition = {
    id: 'lyricStaffSection',
    title: '開頭製作人員資訊設定',
    description: '策略三態、每行停留滑塊和自定義正則是否即時驅動判定結果與預覽標記',
    Component: LyricStaffSectionProbe,
};

export default probe;
