import { defineScene } from '../definition';

// src/components/scenes/cinema/entry.ts
// 影廳：第一個場景。清單在這裡（純資料）；畫面的程式碼和 three.js 第一次顯示時才載入（cinemaRuntime.ts）。
// 熒幕的寬高比是 cinemaLayout.ts 的 SCREEN（14 × 7.57）。

export default defineScene({
    manifest: {
        format: 1,
        engine: '^1.0',
        id: 'cinema',
        version: '1.0.0',
        name: { 'zh-TW': '放映廳', en: 'Cinema', ja: 'シアター', ko: '상영관' },
        description: { 'zh-TW': '在復古電影院的大銀幕上欣賞歌詞與背景畫面。', en: 'A classic cinema with your lyrics and background on the screen.', ja: 'レトロな映画館のスクリーンで歌詞と背景を楽しめます。', ko: '고전적인 영화관의 스크린에서 가사와 배경을 감상하실 수 있습니다.' },
        order: 10,
        surfaces: [{ id: 'screen', aspect: 14 / 7.57, occludable: true }],
        lyrics: { style: { surface: 'screen' } },
        background: { host: { surface: 'screen' } },
        viewpoints: 'anchors',
        sound: { acoustics: 'mesh', music: 'speakers' },
        quality: {
            default: 'medium',
            presets: {
                low: { dpr: 1 },
                medium: { dpr: 1.25 },
                high: { dpr: 1.5 },
            },
        },
        settings: [
            {
                key: 'houseLights',
                type: 'boolean',
                label: { 'zh-TW': '觀眾席照明', en: 'House lights', ja: '客席照明', ko: '객석 조명' },
                defaultValue: false,
            },
            {
                key: 'curtainsOnPause',
                type: 'boolean',
                label: { 'zh-TW': '暫停時拉上布幕', en: 'Close curtains when paused', ja: '一時停止時に幕を閉じる', ko: '일시 정지 시 막 닫기' },
                defaultValue: true,
            },
        ],
    },
    load: () => import('./cinemaRuntime').then(module => module.createCinemaRuntime),
});
