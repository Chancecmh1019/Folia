import React from 'react';
import NowPlayingToast from '../../src/components/app/overlays/NowPlayingToast';
import { announceTransition } from '../../src/services/automix/transitionCue';
import type { ProbeDefinition } from './definition';
import { useAutomixSettingsStore } from '../../src/stores/useAutomixSettingsStore';
// dev/probes/nowPlayingToastTransitionBorder.probe.tsx

/**
 * automix 混音進度長在 now playing 卡片邊框上的那圈發光描邊。
 * 原型是 exp/ps-borderPgrs 的 pulsingBorderProgress 探針，這裡掛的是接進 app 之後的成品：
 * 真的 NowPlayingToast + 真的 transitionCue 廣播。
 *
 * 要看的是三件事：
 * 1. 描邊真的畫出來了，而且位置是繞著卡片而不是錯開的——畫布尺寸是 ResizeObserver 量出來的，
 *    量錯一點點就整體偏；
 * 2. 描邊的內側那一半被卡片背景蓋住，露在外面的是外側和輝光；
 * 3. 混音期間卡片不隱藏，即使模式是「限時顯示」且計時早就到了。
 *
 * 卡片是 fixed 定位的（左下角），所以下面那兩塊留白只是把按鈕推開，不是它的容器。
 */

const DEMO_COVER = `data:image/svg+xml,${encodeURIComponent(`
<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">
  <defs>
    <radialGradient id="g" cx="50%" cy="38%" r="70%">
      <stop offset="0%" stop-color="#ffd8a8"/>
      <stop offset="45%" stop-color="#e8763c"/>
      <stop offset="100%" stop-color="#2b1b4d"/>
    </radialGradient>
  </defs>
  <rect width="200" height="200" fill="url(#g)"/>
  <circle cx="100" cy="86" r="34" fill="#fff3d6" opacity="0.85"/>
</svg>`)}`;

/** 形狀是一個媒體快取已經 revoke 掉的 blob URL：非空，但永遠解不出圖。 */
const DEAD_COVER = 'blob:http://localhost/00000000-0000-4000-8000-000000000000';

/**
 * 四首，最後一首標題很短——用來看最小寬度（240px）有沒有把卡片撐住，以及標題長短變化時
 * 卡片寬度是補間過去的還是硬切。
 *
 * track-b 的封面指向一個失效 blob：URL 非空，所以「沒有封面就畫佔位圖示」那條判斷不成立，
 * 修之前這裡是一個純灰方塊。切到它應該退回和 track-c（真的沒有封面）一樣的佔位圖示。
 */
const TRACKS = [
    { key: 'track-a', title: '秘密のメリーゴーランド (ft. Sohbana)', artist: 'ミカヅキ BIGWAVE', coverUrl: DEMO_COVER },
    { key: 'track-b', title: 'Neon Aquarium', artist: 'Sunset Rollercoaster', coverUrl: DEAD_COVER },
    { key: 'track-c', title: '雨', artist: 'ヨルシカ', coverUrl: null },
];

/** 和設定頁開開關時廣播的那條預覽一樣：十秒、交接點略過中點、120 BPM */
const PREVIEW_CUE = { seconds: 10, crossover: 0.55, periodSec: 0.5 };

/** 幾個差別夠大的主題色，用來看「同色系擺開」在飽和色和灰色上分別是什麼樣 */
const ACCENTS = ['#e8763c', '#4f8cf7', '#22c58b', '#c05fd8', '#fafafa'];

const NowPlayingToastTransitionBorderProbe: React.FC = () => {
    const [isDaylight, setIsDaylight] = React.useState(false);
    const [transitionBorder, setTransitionBorder] = React.useState(true);
    const [isNextUp, setIsNextUp] = React.useState(false);
    const [accent, setAccent] = React.useState(ACCENTS[0]);
    // 播放到第幾首。預告的那首固定是下一首，落地就是「index 前進一格 + 預告收掉」——和真實
    // app 裡 automix 交接的那一刻一模一樣，卡片上的內容前後不變，只有標籤要換。
    const [index, setIndex] = React.useState(0);
    // 點卡片的動作在真實 app 裡按頁面分岔（首頁跳播放頁，播放頁展開歌曲卡片），這裡只數次數：
    // 要驗的是外層那層 pointer-events-none 之下這個 button 真的收得到點選。
    const [activations, setActivations] = React.useState(0);

    // cue 到達時開關是從 store 裡讀的，所以這個探針要把兩個設定真的撥上去，不能只給 prop。
    React.useEffect(() => {
        useAutomixSettingsStore.setState({ transitionAnimationCard: transitionBorder, transitionMode: 'automix' });
    }, [transitionBorder]);

    const buttonClass = 'rounded-lg border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-zinc-200 hover:bg-white/10';

    const song = TRACKS[index % TRACKS.length];
    const next = TRACKS[(index + 1) % TRACKS.length];

    return (
        <div className={`min-h-screen p-8 ${isDaylight ? 'bg-zinc-200' : 'bg-zinc-900'}`}>
            <div className="flex flex-wrap gap-2">
                <button type="button" data-probe-action="cue" className={buttonClass} onClick={() => announceTransition(PREVIEW_CUE)}>
                    广播一次混音（10s）
                </button>
                <button type="button" data-probe-action="end" className={buttonClass} onClick={() => announceTransition(null)}>
                    提前結束
                </button>
                <button
                    type="button"
                    data-probe-action="settings-preview"
                    className={buttonClass}
                    onClick={() => {
                        // 一字不差地照抄設定頁那個開關：先關掉，再在同一個處理函數里撥上去並立刻
                        // 廣播預覽。React 要等這次事件結束才提交，所以只有「無條件訂閱 + cue 到達
                        // 時讀 store」才收得到這一條。
                        useAutomixSettingsStore.setState({ transitionAnimationCard: false });
                        setTransitionBorder(true);
                        useAutomixSettingsStore.setState({ transitionAnimationCard: true, transitionMode: 'automix' });
                        announceTransition(PREVIEW_CUE);
                    }}
                >
                    照抄設定頁開關（同步廣播）
                </button>
                <button type="button" className={buttonClass} onClick={() => setTransitionBorder(v => !v)}>
                    描邊：{transitionBorder ? '開' : '關'}
                </button>
                <button type="button" data-probe-action="next-up" className={buttonClass} onClick={() => setIsNextUp(v => !v)}>
                    接下來播放：{isNextUp ? '開' : '關'}
                </button>
                {/* 交接：預告的那首開始播了。卡片上的內容前後不變，只有標籤要換。 */}
                <button
                    type="button"
                    data-probe-action="handover"
                    className={`${buttonClass} disabled:opacity-40`}
                    disabled={!isNextUp}
                    onClick={() => {
                        setIndex(i => i + 1);
                        setIsNextUp(false);
                    }}
                >
                    落地（預告那首開始播）
                </button>
                {/* 換歌：內容和長度都變了。卡片同樣不重掛，寬度是補間過去的——第三首標題只有
                    一個字，從它跳回第一首那種長標題，看到的應該是卡片自己變長。 */}
                <button
                    type="button"
                    data-probe-action="skip"
                    className={`${buttonClass} disabled:opacity-40`}
                    disabled={isNextUp}
                    onClick={() => setIndex(i => i + 1)}
                >
                    直接換歌
                </button>
                <button type="button" className={buttonClass} onClick={() => setIsDaylight(v => !v)}>
                    {isDaylight ? '白天' : '夜晚'}
                </button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className={`text-xs ${isDaylight ? 'text-zinc-600' : 'text-zinc-400'}`}>accentColor</span>
                {ACCENTS.map(color => (
                    <button
                        key={color}
                        type="button"
                        data-probe-accent={color}
                        onClick={() => setAccent(color)}
                        className={`h-6 w-6 rounded-full border-2 ${accent === color ? 'border-white' : 'border-white/20'}`}
                        style={{ backgroundColor: color }}
                        aria-label={color}
                    />
                ))}
            </div>
            <p className={`mt-4 text-xs ${isDaylight ? 'text-zinc-600' : 'text-zinc-400'}`}>
                卡片在左下角。模式是「限時顯示」、時長取最短的 3 秒，所以先等它自己淡出，再廣播混音——
                描邊要能把它重新撐開。點卡片的次數：<span data-probe-activations={activations}>{activations}</span>
            </p>

            <NowPlayingToast
                song={{ title: song.title, artist: song.artist, coverUrl: song.coverUrl }}
                trackKey={song.key}
                isDaylight={isDaylight}
                mode="auto"
                timeoutSec={3}
                nextUp={{ title: next.title, artist: next.artist, coverUrl: next.coverUrl }}
                isNextUp={isNextUp}
                theme={{ accentColor: accent } as never}
                onActivate={() => setActivations(count => count + 1)}
                activateLabel="展開歌曲卡片"
            />
        </div>
    );
};

const definition: ProbeDefinition = {
    id: 'nowPlayingToastTransitionBorder',
    title: 'Now playing 卡片的混音進度描邊',
    description: 'automix 過渡動畫和歌曲資訊卡片同時開著時，全屏圓環讓位給卡片邊框上的進度描邊。',
    Component: NowPlayingToastTransitionBorderProbe,
};

export default definition;
