import React, { useState } from 'react';
import AudioEffectGrid from '../../src/components/panelTab/equalizer/AudioEffectGrid';
import { SettingsKitThemeContext, settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { kitMotionTokens } from '../../src/components/modal/settings/kit/motion';
import { createNeutralAudioEffects, type AudioEffectId } from '../../src/utils/audioEffects';
import { AUDIO_SOUND_PRESETS } from '../../src/utils/audioPresets';
import { DEFAULT_THEME, DAYLIGHT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';
// dev/probes/audioEffectGrid.probe.tsx

/**
 * 效果鏈滑塊，主要用來看「噪聲」標註。
 *
 * 九個滑塊裡只有兩個會自己發出聲音——黑膠噪聲和位元降質。這兩個被當成故障報過：
 * 在安靜的前奏上，它們聽起來就是「這版本壞了」，而不是「我開了個效果器」。標註要
 * 在滑塊還沒推上去的時候就看得見，所以中性和啟用兩種狀態都得檢查。
 *
 * 兩種主題都掛出來，是因為啟用時標註用的是強調色（--st-accent），亮色和暗色下是兩個值。
 */
const PRESETS = ['flat', 'lofi', 'radio', 'vocal'] as const;

const AudioEffectGridProbe: React.FC = () => {
    const [effects, setEffects] = useState(() => createNeutralAudioEffects());
    const onEffectChange = (id: AudioEffectId, value: number) => setEffects(prev => ({ ...prev, [id]: value }));

    return (
        <div className="flex flex-col gap-6 p-8">
            <div className="flex flex-wrap gap-2">
                {PRESETS.map(name => (
                    <button
                        key={name}
                        type="button"
                        data-probe-preset={name}
                        className="rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10"
                        onClick={() => setEffects({ ...AUDIO_SOUND_PRESETS[name].effects })}
                    >
                        {name}
                    </button>
                ))}
            </div>
            {[false, true].map((isDaylight) => {
                const theme = isDaylight ? DAYLIGHT_THEME : DEFAULT_THEME;
                return (
                    <div
                        key={String(isDaylight)}
                        data-probe-daylight={String(isDaylight)}
                        // 效果鏈用設定視窗的共用變數畫，文字顏色、顏色和動效變數平時由對話方塊外框給，探針裡自己給；
                        // 寬度和對話方塊裡那一塊一樣，所以也是三列。
                        className="st-window w-full max-w-[864px] rounded-2xl bg-[var(--st-win)] p-4 text-[color:var(--st-t1)]"
                        style={{
                            ['--text-primary' as string]: theme.primaryColor,
                            ...settingsTokens(isDaylight, theme),
                            ...kitMotionTokens(false),
                        }}
                    >
                        <SettingsKitThemeContext.Provider value={{ isDaylight, theme }}>
                            <AudioEffectGrid effects={effects} onEffectChange={onEffectChange} onCommit={() => {}} />
                        </SettingsKitThemeContext.Provider>
                    </div>
                );
            })}
        </div>
    );
};

const probe: ProbeDefinition = {
    id: 'audioEffectGrid',
    title: '效果鏈滑塊 / 噪聲標註',
    description: '看兩個會自己發聲的滑塊（黑膠噪聲、位元降質）有沒有帶上「噪聲」標註，中性與啟用兩態、兩種主題。',
    Component: AudioEffectGridProbe,
};

export default probe;
