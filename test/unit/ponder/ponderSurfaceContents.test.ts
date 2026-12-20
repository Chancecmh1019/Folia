import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PonderSurfaceContents from '@/components/ponder/PonderSurfaceContents';
import { LOCAL_GRID_MAP_GEOMETRY } from '@/components/ponder/surfaces/library/localLibrary.geometry';
import type { PonderSurfaceKind } from '@/types/ponder';

// test/unit/ponder/ponderSurfaceContents.test.ts
// Each tutorial surface keeps the recognizable structure of the real UI it stands in for.

const renderSurface = (kind: PonderSurfaceKind) => renderToStaticMarkup(
    React.createElement(PonderSurfaceContents, {
        kind,
        accent: '#ff3366',
        line: 'rgba(255,255,255,0.1)',
        outline: 'rgba(255,255,255,0.2)',
    }),
);

describe('PonderSurfaceContents', () => {
    it('plain 只有外框，里面什么都不画', () => {
        const markup = renderSurface('plain');
        expect(markup).toBe('<div class="absolute inset-0" data-ponder-surface-kind="plain"></div>');
    });

    it('palette 有搜索栏', () => {
        const markup = renderSurface('palette');
        expect(markup).toContain('data-ponder-surface-kind="palette"');
        expect(markup).toContain('data-ponder-palette-header');
    });

    it('picker 有两个接近真实设置项的下拉框', () => {
        const markup = renderSurface('picker');
        expect(markup.match(/data-ponder-picker-field/g)).toHaveLength(2);
        expect(markup).not.toContain('data-ponder-palette-header');
    });

    it('queue 有命令面板栏和曲目行', () => {
        const markup = renderSurface('queue');
        expect(markup).toContain('data-ponder-palette-header');
        expect(markup.match(/data-ponder-queue-row/g)).toHaveLength(4);
    });

    it('volume 有命令面板栏和音量滑杆', () => {
        const markup = renderSurface('volume');
        expect(markup).toContain('data-ponder-palette-header');
        expect(markup).toContain('data-ponder-volume-track');
    });

    it.each([
        'grid-page',
        'grid-view-page',
        'player-page',
        'lattice-page',
        'settings-page',
    ] as const)('%s 有自己的页面轮廓', kind => {
        const markup = renderSurface(kind);
        expect(markup).toContain(`data-ponder-surface-kind="${kind}"`);
        expect(markup).not.toContain('data-ponder-palette-header');
    });

    it('入门教程呈现提示胶囊，不再展示浮动灯泡', () => {
        const markup = renderSurface('ponder-onboarding');
        expect(markup).toContain('data-ponder-onboarding-structure');
        expect(markup).toContain('data-ponder-onboarding-card-c');
        expect(markup).toContain('data-ponder-onboarding-capsule');
        expect(markup).not.toContain('data-ponder-onboarding-touch-bulb');
        ['hint-shown', 'hint-holding', 'ponder-open'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
    });

    it('Grid3D surface 按真实页头、3D 轨道和操作结果分层', () => {
        const markup = renderSurface('grid-page');
        expect(markup).toContain('data-ponder-grid-page-structure');
        expect(markup).toContain('data-ponder-grid-tabs');
        expect(markup).toContain('data-ponder-grid-search');
        expect(markup).toContain('data-ponder-grid-shelf');
        expect(markup.match(/data-ponder-grid-card/g)).toHaveLength(5);
        ['tab-switched', 'collection-open', 'map-open', 'search-open', 'command-open'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
    });

    it('本地曲库新增的三个 surface 各自保留可识别结构', () => {
        const controls = renderSurface('local-grid-controls');
        expect(controls).toContain('data-ponder-local-grid-controls-structure');
        expect(controls.match(/data-ponder-local-grid-tab=/g)).toHaveLength(3);

        const onlineActions = renderSurface('online-collection-actions');
        expect(onlineActions).toContain('data-ponder-online-collection-actions-structure');
        expect(onlineActions).toContain('data-ponder-online-provider-action');

        const map = renderSurface('local-grid-map');
        expect(map).toContain('data-ponder-local-grid-map-structure');
        expect(map).toContain('data-ponder-local-grid-map-tree');
        expect(map).toContain('data-ponder-surface-state="tree-open"');
        expect(map).toContain('bg-zinc-950/95');
        expect(LOCAL_GRID_MAP_GEOMETRY.panel.width).toBeLessThanOrEqual(0.24);
        expect(LOCAL_GRID_MAP_GEOMETRY.actions.height).toBeLessThanOrEqual(0.06);
    });

    it('Lattice surface 是不规则海报墙，并包含展开、工具和灯光结果', () => {
        const markup = renderSurface('lattice-page');
        expect(markup).toContain('data-ponder-lattice-page-structure');
        expect(markup).toContain('data-ponder-lattice-wall');
        expect(markup.match(/data-ponder-lattice-poster/g)?.length ?? 0).toBeGreaterThanOrEqual(12);
        ['wall-panned', 'poster-focused', 'poster-expanded', 'tools-open', 'lights-off', 'command-open'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
    });

    it('bravais 墙是缝在正中的磁贴墙，每一次操作的结果层都预渲染在场', () => {
        const markup = renderSurface('bravais-wall');
        expect(markup).toContain('data-ponder-bravais-wall-structure');
        expect(markup).toContain('data-ponder-bravais-seam="home"');
        expect(markup).toContain('data-ponder-bravais-seam="collection"');
        // 四種樣子都在牆上：歌曲海報、集合（疊頁邊 + 「種類 · N」）、歌手人像、強調色底的特殊標籤。
        ['track', 'album', 'playlist', 'artist', 'folder', 'feed'].forEach(kind => {
            expect(markup).toContain(`data-kind="${kind}"`);
        });
        expect(markup).toContain('data-ponder-bravais-badge="special"');
        expect(markup).toContain('data-ponder-bravais-portrait="duotone"');
        expect(markup).toContain('data-ponder-bravais-portrait="color"');
        ['open', 'queued', 'playing'].forEach(state => {
            expect(markup).toContain(`data-ponder-bravais-focus-card="${state}"`);
        });
        expect(markup).toContain('data-ponder-bravais-focus-enter');
        ['solid', 'partial', 'clear'].forEach(look => {
            expect(markup).toContain(`data-ponder-bravais-tools-panel="${look}"`);
        });
        expect(markup).toContain('data-ponder-bravais-window=');
        expect(markup).toContain('data-ponder-bravais-lattice');
        [
            'wall-panned', 'wall-scrolled', 'tab-out', 'tab-seam', 'tab-in-0', 'artist-color', 'open-ring-0', 'open-seam',
            'back-ring-0', 'focus-expanded', 'focus-playing', 'tools-dock', 'tools-open', 'look-windows', 'look-clear', 'look-solid',
            'lattice-handoff',
        ].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
    });

    it('控制栏设置画的是滑杆加「在播放页拖动调整」，不是泛化的下拉框', () => {
        const markup = renderSurface('bottom-ui-settings');
        expect(markup).toContain('data-ponder-bottom-ui-settings');
        expect(markup).toContain('data-ponder-bottom-ui-offset-track');
        expect(markup).toContain('data-ponder-bottom-ui-reposition');
        expect(markup).not.toContain('data-ponder-picker-field');
    });

    it('底部控制条是完整尺寸的合成胶囊，播放键、标题、进度条和两个槽位都在', () => {
        const markup = renderSurface('player-bar');
        expect(markup).toContain('data-ponder-player-bar-structure');
        ['play', 'title', 'progress'].forEach(part => {
            expect(markup).toContain(`data-ponder-bar-${part}`);
        });
        // 槽位層、隨機層、音量層、按住層各畫一對，所以是 8 個；同一時刻只有一層是可見的。
        expect(markup.match(/data-ponder-bar-slot=/g)).toHaveLength(8);
        // 隨機和音量不按槽位裡此刻放著什麼篩，兩層都必須預渲染在場。
        ['title-hovered', 'slots-shuffle', 'slots-volume', 'slots-holding', 'collapsed'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
        // 按住層的外圈只畫在第一個槽位上：講的是「按住這一顆」。
        expect(markup.match(/data-ponder-bar-slot-hold/g)).toHaveLength(1);
    });

    it('胶囊上方那排快捷操作是六个操作加最右一颗命令窗口', () => {
        const markup = renderSurface('capsule-quick-actions');
        expect(markup).toContain('data-ponder-capsule-quick-actions');
        expect(markup.match(/data-ponder-quick-action(?=[\s>=])/g)).toHaveLength(6);
        expect(markup).toContain('data-ponder-quick-palette');
    });

    it('从胶囊长出来的命令窗口，输入行在结果下面', () => {
        const markup = renderSurface('capsule-palette');
        expect(markup).toContain('data-ponder-capsule-palette');
        expect(markup.match(/data-ponder-capsule-palette-row/g)).toHaveLength(3);
        expect(markup.indexOf('data-ponder-capsule-palette-input'))
            .toBeGreaterThan(markup.lastIndexOf('data-ponder-capsule-palette-row'));
    });

    it('换按钮的浮层一格一个可放的动作', () => {
        const markup = renderSurface('slot-picker');
        expect(markup).toContain('data-ponder-slot-picker');
        expect(markup.match(/data-ponder-slot-picker-option/g)).toHaveLength(15);
    });

    it('自定义快捷键画的是两颗键帽加一个下拉，Alt 那颗是印死的', () => {
        const markup = renderSurface('custom-shortcut-settings');
        expect(markup).toContain('data-ponder-custom-shortcut-structure');
        expect(markup).toContain('data-ponder-shortcut-alt');
        expect(markup).toContain('data-ponder-shortcut-key');
        expect(markup).toContain('data-ponder-shortcut-command');
        // 被退回的那顆字母、以及篩過的命令列表，是這一組僅有的兩件介面上沒寫的事。
        ['key-refused', 'command-list'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
    });

    it('固定命令的结果层画的是命令窗口本身，列表和那一排分属两块', () => {
        const markup = renderSurface('pinned-commands-settings');
        expect(markup).toContain('data-ponder-pinned-commands-structure');
        expect(markup.match(/data-ponder-pinned-slot-/g)).toHaveLength(3);
        expect(markup).toContain('data-ponder-pinned-palette-list');
        expect(markup.match(/data-ponder-pinned-chip/g)).toHaveLength(3);
        expect(markup).toContain('data-ponder-surface-state="palette-preview"');
    });

    it('音频增益的结果层是来源页上那一小块，带分贝那一行', () => {
        const markup = renderSurface('replay-gain-settings');
        expect(markup).toContain('data-ponder-replay-gain-structure');
        ['off', 'track', 'album'].forEach(mode => {
            expect(markup).toContain(`data-ponder-replay-gain-${mode}`);
        });
        // 沒有這一行就講不出「模式選了卻沒生效，是這首歌沒帶標籤」。
        expect(markup).toContain('data-ponder-replay-gain-summary');
        expect(markup).toContain('data-ponder-surface-state="panel-mirror"');
    });

    it('备份与导入带一个逐项对照框，衍生改动单独一块', () => {
        const markup = renderSurface('import-export-settings');
        expect(markup).toContain('data-ponder-import-export-structure');
        expect(markup).toContain('data-ponder-import-textarea');
        expect(markup).toContain('data-ponder-import-button');
        expect(markup).toContain('data-ponder-import-dialog');
        // 勾不掉的那幾條是這個確認框存在的理由，所以它們得自成一塊。
        expect(markup).toContain('data-ponder-import-derived-block');
        expect(markup.match(/data-ponder-import-derived="true"/g)).toHaveLength(2);
        expect(markup).toContain('data-ponder-surface-state="import-plan"');
    });

    it('音频效果器把预设排和推子排画在同一张图上，换槽是一整层结果', () => {
        const markup = renderSurface('audio-equalizer');
        expect(markup).toContain('data-ponder-audio-equalizer-structure');
        expect(markup).toContain('data-ponder-eq-presets');
        expect(markup).toContain('data-ponder-eq-custom-slots');
        // 兩排各十根：拖之前一層、拖之後一層，同一時刻只有一層看得見。
        expect(markup.match(/data-ponder-eq-band(?![-a-z])/g)).toHaveLength(20);
        expect(markup).toContain('data-ponder-surface-state="custom-written"');
    });

    it('歌词样式窗口的热区平时不画边框，只有结果层才把它们亮出来', () => {
        const markup = renderSurface('vis-playground');
        expect(markup).toContain('data-ponder-vis-playground-structure');
        ['background', 'visualizer', 'subtitle'].forEach(region => {
            expect(markup).toContain(`data-ponder-playground-hotspot-${region}`);
        });
        // 三塊顯形的邊框只在那一層裡；基礎層畫出來就等於把這一章講反了。
        expect(markup.match(/data-ponder-playground-hotspot-shown/g)).toHaveLength(3);
        expect(markup).toContain('data-ponder-surface-state="hotspots-visible"');

        // 右欄四頁各是一層，而且每層都帶一顆只管本頁的「預設」。
        ['section-background', 'section-common', 'section-subtitle'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
        expect(markup.match(/data-ponder-playground-section-reset/g)).toHaveLength(4);
        // 「通用」那一層：預覽文本和歌詞字型兩行是這一頁獨有的。
        expect(markup).toContain('data-ponder-playground-preview-text');
        expect(markup).toContain('data-ponder-playground-font');
        // 字幕頁的內容三選一，和那顆決定字型跟不跟歌詞走的開關。
        expect(markup).toContain('data-ponder-playground-subtitle-content');
        expect(markup).toContain('data-ponder-playground-subtitle-font');
    });

    it('Theme Park 标题栏三件齐全，保存灰掉那层同时在「信息」标签旁亮出圆点', () => {
        const markup = renderSurface('theme-park');
        expect(markup).toContain('data-ponder-theme-park-structure');
        ['target', 'reset', 'save'].forEach(part => {
            expect(markup).toContain(`data-ponder-park-${part}`);
        });
        expect(markup).toContain('data-ponder-park-mode');
        expect(markup.match(/data-ponder-park-color-well/g)).toHaveLength(4);
        // 按不動的那顆和能解決它的那一格必須在同一層裡，否則連不成一句話。
        expect(markup).toContain('data-ponder-park-save-blocked');
        expect(markup).toContain('data-ponder-park-tab-details');
        expect(markup).toContain('data-ponder-surface-state="save-blocked"');
    });

    it('控制面板多出两副面孔：展开的模式列表，和 FM 下的电台页', () => {
        const markup = renderSurface('side-panel');
        // 歌詞樣式那一行中間是一顆按鈕，它得是一塊獨立元素才指得住。
        expect(markup).toContain('data-ponder-panel-mode-name');
        // 點開是三列兩排的一格圖。
        expect(markup.match(/data-ponder-panel-mode-option/g)).toHaveLength(6);
        // 圖底下那一條是「更多設定」，不是第七張圖。
        expect(markup).toContain('data-ponder-panel-mode-list-footer');
        expect(markup).toContain('data-ponder-surface-state="controls-mode-list"');

        // 電臺頁沒有佇列行，只有一顆寫著模式的按鈕、三顆傳送和兩端的丟棄、喜歡。
        expect(markup).toContain('data-ponder-panel-fm-mode');
        expect(markup).toContain('data-ponder-panel-fm-transport');
        expect(markup.match(/data-ponder-panel-fm-action(?![-a-z])/g)).toHaveLength(2);
        expect(markup).toContain('data-ponder-surface-state="fm-tab"');
    });

    it('GridView surface 使用蜂窝卡片，并包含信息与筛选结果', () => {
        const markup = renderSurface('grid-view-page');
        expect(markup).toContain('data-ponder-grid-view-page-structure');
        expect(markup).toContain('data-ponder-grid-view-cards');
        ['card-focused', 'info-open', 'filter-open'].forEach(state => {
            expect(markup).toContain(`data-ponder-surface-state="${state}"`);
        });
    });
});
