import React from 'react';
import AutomixTransitionAnimation from '../../src/components/app/overlays/AutomixTransitionAnimation';
import NowPlayingToast from '../../src/components/app/overlays/NowPlayingToast';
import { announceTransition, type TransitionRenderer } from '../../src/services/automix/transitionCue';
import type { ProbeDefinition } from './definition';
import { useAutomixSettingsStore } from '../../src/stores/useAutomixSettingsStore';
// dev/probes/automixTransitionSwitches.probe.tsx

/**
 * 一次混音的兩個畫法，和管它們的那兩個開關。
 *
 * 螢幕正中的圓環歸 transitionAnimation，卡片邊框上的描邊歸 transitionAnimationCard，兩者互不
 * 相干——這個探針要看的就是「互不相干」是真的：
 *
 * 1. 只開一個，只有那一個出來；
 * 2. 誰被撥上去，誰立刻演示一次，不用等下一次真混音；
 * 3. 混音跑到一半把誰關掉，誰立刻停，另一個照常跑完。
 *
 * 三條都卡在同一個時序上：設定頁是在同一個 click 裡先寫開關、下一行就廣播預覽，而 React 要等
 * 這次事件結束才提交。所以下面這個「照抄設定頁開關」按鈕一字不差地照抄那兩行——圓環是被開關掛
 * 上來的，廣播發出去的時候它還不存在，收不到那條廣播。它得自己去問「現在正在跑的是哪一次」。
 *
 * 圓環按 App.tsx 的規矩掛：開關開著才掛載（懶載入的 animejs chunk 只在要用時才拉）。
 */

/** 演示 cue 是寫著收件人的：撥哪個開關就演示哪一個。設定頁同理。 */
const previewCue = (renderer: TransitionRenderer) => (
    { seconds: 10, crossover: 0.55, periodSec: 0.5, preview: renderer } as const
);

const THEME = { accentColor: '#e8763c' } as never;

const AutomixTransitionSwitchesProbe: React.FC = () => {
    const ringOn = useAutomixSettingsStore(state => state.transitionAnimation);
    const cardOn = useAutomixSettingsStore(state => state.transitionAnimationCard);
    const toggleRing = useAutomixSettingsStore(state => state.handleToggleTransitionAnimation);
    const toggleCard = useAutomixSettingsStore(state => state.handleToggleTransitionAnimationCard);

    // 兩個開關都只在 automix 下有意義，探針裡固定住。
    React.useEffect(() => {
        useAutomixSettingsStore.setState({ transitionMode: 'automix' });
    }, []);

    const buttonClass = 'rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10';

    /** 照抄設定「播放控制」頁（pages/PlaybackPage.tsx 的 animationChip）裡那個開關做的兩件事：先寫開關，再廣播預覽。 */
    const flip = (renderer: TransitionRenderer, on: boolean, toggle: (next: boolean) => void) => {
        const next = !on;
        toggle(next);
        if (next) announceTransition(previewCue(renderer));
    };

    return (
        <div className="min-h-screen bg-zinc-900 p-8">
            <div className="flex flex-wrap gap-2">
                <button
                    type="button"
                    data-probe-action="ring-switch"
                    data-probe-ring={ringOn ? 'on' : 'off'}
                    className={buttonClass}
                    onClick={() => flip('ring', ringOn, toggleRing)}
                >
                    螢幕圓環：{ringOn ? '开' : '关'}
                </button>
                <button
                    type="button"
                    data-probe-action="card-switch"
                    data-probe-card={cardOn ? 'on' : 'off'}
                    className={buttonClass}
                    onClick={() => flip('card', cardOn, toggleCard)}
                >
                    卡片描邊：{cardOn ? '开' : '关'}
                </button>
                {/* 真混音走的是這條：廣播一次，不碰開關 */}
                <button type="button" data-probe-action="cue" className={buttonClass} onClick={() => announceTransition({ seconds: 10, crossover: 0.55, periodSec: 0.5 })}>
                    广播一次真混音（10s）
                </button>
                <button type="button" data-probe-action="end" className={buttonClass} onClick={() => announceTransition(null)}>
                    提前結束
                </button>
            </div>
            <p className="mt-4 max-w-[560px] text-xs leading-relaxed text-zinc-400">
                撥上任一個開關都應該立刻演示一次，且只演示被撥上的那一個。混音期間把誰關掉，誰應該
                立刻消失。卡片在左下角，圓環在螢幕正中。
            </p>

            {/* App.tsx 裡就是這麼掛的：開關開著才掛載 */}
            {ringOn && <AutomixTransitionAnimation theme={THEME} isDaylight={false} />}

            <NowPlayingToast
                song={{ title: '秘密のメリーゴーランド (ft. Sohbana)', artist: 'ミカヅキ BIGWAVE', coverUrl: null }}
                trackKey="track-a"
                isDaylight={false}
                mode="always"
                theme={THEME}
            />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'automixTransitionSwitches',
    title: '过渡动画的两个开关',
    description: '屏幕圆环和卡片描边各自一个开关：只开一个就只出一个，拨上就演示，混音中途关掉就立刻停。',
    Component: AutomixTransitionSwitchesProbe,
};

export default definition;
