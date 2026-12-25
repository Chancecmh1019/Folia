import React from 'react';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { createRoot } from 'react-dom/client';
import { motionValue } from 'framer-motion';
import Director from '../../../src/components/visualizer/director/Director';

await i18next.use(initReactI18next).init({ lng: 'en', resources: { en: { translation: {} } } });
const clock = motionValue(-1);
const level = motionValue(0);
const pairs = [
    ['After the rain', '雨停之後'], ['A sky of ink', '墨色的天空'], ['電車の窓', '列車的窗'], ['Night turns blue', '夜色漸藍'],
    ['Across the bay', '穿過海灣'], ['Light by light', '一盞接一盞'], ['海と星', '海與星'], ['We rise', '我們升起'],
    ['空を開く', '打開天空'], ['Higher still', '再高一些'], ['星の向こう', '群星彼端'],
];
const lines = pairs.map(([fullText, translation], i) => {
    const startTime = i < 4 ? 4 * i : 16 + 2 * (i - 4);
    const duration = i < 4 ? 4 : 2;
    const tokens = fullText.includes(' ') ? fullText.match(/\S+\s*/g) : Array.from(fullText);
    return { fullText, translation, startTime, endTime: startTime + duration,
        songPart: i < 4 ? 'verse' : 'chorus', isChorus: i >= 4,
        words: tokens.map((text, n) => ({ text, startTime: startTime + n * duration / tokens.length, endTime: startTime + (n + 1) * duration / tokens.length })) };
});
const root = createRoot(document.getElementById('root'));
window.swap = seed => root.render(<Director {...{ seed, currentTime: clock, lines, currentLineIndex: 0, duration: 30, audioPower: level,
    audioBands: { bass: level }, theme: {}, songTitle: 'Folia', isPreviewMode: true, showSubtitleTranslation: true }} />);
window.frame = (t, live) => {
    level.set(live ? Math.exp(-(t % 0.5) * 10) : 0);
    clock.set(t);
    return document.querySelector('canvas').toDataURL('image/jpeg', 0.945).split(',')[1];
};
window.swap(42);
