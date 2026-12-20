import { ONBOARDING_ILLUSTRATION, onboardingSurface } from './ponderOnboardingShared';
import type { PonderSceneScript, PonderTargetDefinition } from '../../../../types/ponder';

// src/components/ponder/targets/basics/ponderBasics.target.ts
// 思索自己怎麼用。
//
// 從 help-page 拆出來的詳細說明：入門頁只概述思索能做什麼，「懸停出提示、長按 G、整頁 Ctrl+G、
// 在設定裡怎麼關提示」這些都是具體操作，屬於導航頁上的一條，不屬於總覽。

const illustration = ONBOARDING_ILLUSTRATION;

/**
 * 第一章：您已經在思索裡了，以及怎麼再開啟下一個。
 *
 * 放在最前面是因為讀到這一屏的人剛剛第一次進來 —— 先把「剛才發生了什麼、下次怎麼再來」
 * 說清楚，後面幾章才有人看得到。
 *
 * 這一章用的是示意圖而不是某個真實頁面的輪廓：它講的是一套機制，而機制沒有「所在頁面」。
 * 游標移到圖裡那個元件上 → 膠囊浮出來 → 擦除鋪滿 → 教程接管整屏，四步就是全過程。
 */
const insidePonder: PonderSceneScript = {
    id: 'help-page-ponder',
    titleKey: 'ponder.scenes.helpPagePonder',
    anchors: illustration,
    steps: [
        { kind: 'highlight', id: 'showPage', anchor: 'page', intensity: [0, 0.35], durationMs: 520, keyframe: true },
        {
            kind: 'caption', id: 'here',
            textKey: 'ponder.captions.onboarding.here',
            pointTo: { anchor: 'page' }, durationMs: 5200, withPrevious: true,
        },
        { kind: 'pause', id: 'readHere' },

        { kind: 'highlight', id: 'dimPage', anchor: 'page', intensity: [0.35, 0], durationMs: 400, keyframe: true },
        { kind: 'cursor', id: 'hoverComponent', to: { anchor: 'component' }, durationMs: 760, withPrevious: true },
        { kind: 'surfaceState', id: 'showHint', anchor: 'page', state: 'hint-shown', durationMs: 420 },
        {
            kind: 'caption', id: 'hover',
            textKey: 'ponder.captions.onboarding.hover',
            pointTo: { anchor: 'capsule' }, durationMs: 6000, withPrevious: true,
        },
        { kind: 'pause', id: 'readHover' },

        { kind: 'keypress', id: 'holdG', keys: ['G'], at: { anchor: 'capsule', y: 1, offset: { y: 20 } }, durationMs: 1000, keyframe: true },
        { kind: 'surfaceState', id: 'holding', anchor: 'page', state: 'hint-holding', durationMs: 420, withPrevious: true },
        { kind: 'surfaceState', id: 'opened', anchor: 'page', state: 'ponder-open', transition: 'zoom', durationMs: 560 },
        {
            kind: 'caption', id: 'hold',
            textKey: 'ponder.captions.onboarding.hold',
            pointTo: { anchor: 'page' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readHold' },
    ],
};

/** Whole-page keyboard shortcut; touch users open tutorials from Settings → Help. */
const wholePage: PonderSceneScript = {
    id: 'help-page-whole-page',
    titleKey: 'ponder.openPage',
    anchors: illustration,
    steps: [
        { kind: 'keypress', id: 'ctrlG', keys: ['Mod G'], at: { anchor: 'page', y: 1, offset: { y: 20 } }, durationMs: 1100, keyframe: true },
        { kind: 'highlight', id: 'markPage', anchor: 'page', intensity: [0, 0.35], durationMs: 460, withPrevious: true },
        {
            kind: 'caption', id: 'wholePage',
            textKey: 'ponder.captions.onboarding.wholePage',
            pointTo: { anchor: 'page' }, durationMs: 5800, withPrevious: true,
        },
        { kind: 'pause', id: 'readWholePage' },
    ],
};

/**
 * 第五章：看夠了就把提示關掉。
 *
 * 放在最後而不是不放：懸停提示對新使用者是幫助，對已經熟了的人是噪聲，而「它能關」
 * 這件事本身也只有在教程裡說才找得到 —— 那個開關在設定的實驗室分組裡。
 */
const hintSettings: PonderSceneScript = {
    id: 'help-page-hint-settings',
    titleKey: 'ponder.scenes.helpPageHintSettings',
    action: {
        kind: 'openSettings',
        anchorId: 'ponderHints',
        labelKey: 'ponder.actions.openPonderHints',
    },
    anchors: onboardingSurface('ponder.anchors.pages.settings', 'settings-page'),
    steps: [
        { kind: 'highlight', id: 'showSettings', anchor: 'page', intensity: [0, 0.4], durationMs: 520, keyframe: true },
        {
            kind: 'caption', id: 'hints',
            textKey: 'ponder.captions.onboarding.hintSettings',
            pointTo: { anchor: 'page' }, durationMs: 6600, withPrevious: true,
        },
        { kind: 'pause', id: 'readHints' },
    ],
};

export default {
    id: 'ponder-basics',
    titleKey: 'ponder.targets.ponderBasics',
    category: 'basics',
    summaryKey: 'ponder.summaries.ponder_basics',
    hoverSelector: null,
    scenes: [insidePonder, wholePage, hintSettings],
} satisfies PonderTargetDefinition;
