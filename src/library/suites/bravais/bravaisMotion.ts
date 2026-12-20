import { resolveReducedMotion, useMotionSettingsStore, type MotionSettingsState } from '../../../stores/useMotionSettingsStore';

// src/library/suites/bravais/bravaisMotion.ts
// bravais 的換層轉場怎麼解析「降低動態效果」（B11，設計稿 §10.8 的 backdrop 一行）：翻牌換成 0.18s 淡入淡出
// （BRAVAIS_REDUCED_FADE_MS），整牆波次（換首頁頁籤、從搜尋 / 播放頁整牆入場 / 出場）一併關掉、也換成淡入淡出。
// 「佇列拼貼」（lattice，bravais 沿用它的視覺與相機 / 縫 / 懸停的降級）與「歌單展開轉場」（collectionMorph，網格的
// 開啟集合轉場）任一降級就算：兩者在 bravais 裡都對應「換層時牆怎麼動」。透光、相機、縫的補間不受這裡影響（相機與縫
// 仍只看 lattice）。
//
// 沒有宣告成 manifest 的 transitions.backdrop：宿主只拿 backdrop 做兩件事——集合層的中性背景板（bravais 的層由 stage
// 畫，宿主不墊）與 enabled 門控 beforePush / beforeBack（bravais 的 beforePush 記的是起點磁貼，降級時也要記，
// 不能被門控掉）。所以由 stage 直接讀這裡。

type MotionState = Pick<MotionSettingsState, 'reducedMotionSurfaces' | 'followSystemReducedMotion' | 'systemPrefersReducedMotion'>;

/** 換層轉場要不要降級成淡入淡出。 */
export const resolveBravaisReducedTransitions = (state: MotionState): boolean => (
    resolveReducedMotion(state, 'lattice') || resolveReducedMotion(state, 'collectionMorph')
);

export const useBravaisReducedTransitions = (): boolean => useMotionSettingsStore(resolveBravaisReducedTransitions);
