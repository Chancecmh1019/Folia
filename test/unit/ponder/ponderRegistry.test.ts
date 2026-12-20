import { resolvePonderActionUrl } from '@/services/ponder/ponderActionUrl';
import { describe, expect, it } from 'vitest';
import { PONDER_TARGET_LIST, findPonderTarget } from '@/components/ponder/ponderRegistry';
import { compilePonderScene } from '@/utils/ponder/compilePonderTimeline';
import { SETTINGS_ANCHOR_DEFINITIONS } from '@/utils/settingsAnchorModel';
import { VISUALIZER_SETTINGS_SECTIONS } from '@/stores/useSettingsModalStore';
import { PONDER_TARGET_CATEGORIES } from '@/types/ponder';
import type { PonderAnchorPoint, PonderStep, PonderSurfaceKind } from '@/types/ponder';

// test/unit/ponder/ponderRegistry.test.ts
// 場景指令碼是純宣告資料，寫錯了不會有任何型別錯誤 —— 引用一個不存在的錨點只會讓骨架
// 少畫一個框、游標飛到左上角，而且要等到有人真的長按 G 才看得見。這組斷言是唯一的防線。

/** 一個步驟引用到的所有錨點名。 */
const referencedAnchors = (step: PonderStep): string[] => {
    const fromPoint = (point: PonderAnchorPoint | 'bottom' | undefined): string[] =>
        point && point !== 'bottom' ? [point.anchor] : [];

    switch (step.kind) {
        case 'caption':
            return step.pointTo ? [step.pointTo.anchor] : [];
        case 'cursor':
            return [...fromPoint(step.to), ...fromPoint(step.from)];
        case 'drag':
            return [...fromPoint(step.from), ...fromPoint(step.to)];
        case 'keypress':
            return fromPoint(step.at);
        case 'highlight':
            return [step.anchor];
        case 'surfaceState':
            return [step.anchor];
        case 'reveal':
            return [step.anchor];
        default:
            return [];
    }
};

describe('ponder registry', () => {
    it('至少注册了一个目标', () => {
        expect(PONDER_TARGET_LIST.length).toBeGreaterThan(0);
    });

    it('每个目标都能按 id 取回自己', () => {
        PONDER_TARGET_LIST.forEach(target => {
            expect(findPonderTarget(target.id)).toBe(target);
        });
    });

    it('每个目标至少有一个场景', () => {
        PONDER_TARGET_LIST.forEach(target => {
            expect(target.scenes.length, `${target.id} 没有场景`).toBeGreaterThan(0);
        });
    });

    it('场景 id 在同一目标内唯一', () => {
        PONDER_TARGET_LIST.forEach(target => {
            const ids = target.scenes.map(scene => scene.id);
            expect(new Set(ids).size, `${target.id} 场景 id 重复`).toBe(ids.length);
        });
    });

    it('步骤 id 在同一场景内唯一', () => {
        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                const ids = scene.steps.map(step => step.id);
                expect(new Set(ids).size, `${target.id}/${scene.id} 步骤 id 重复`).toBe(ids.length);
            });
        });
    });

    it('每个步骤引用的锚点都在该场景的 anchors 里声明过', () => {
        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                const declared = new Set(Object.keys(scene.anchors));
                scene.steps.forEach(step => {
                    referencedAnchors(step).forEach(anchor => {
                        expect(declared.has(anchor), `${target.id}/${scene.id}/${step.id} 引用了未声明的锚点 "${anchor}"`).toBe(true);
                    });
                });
            });
        });
    });

    it('derived 锚点的 from 都指向同场景内已声明的锚点', () => {
        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                Object.entries(scene.anchors).forEach(([name, source]) => {
                    if (source.kind !== 'derived' && source.kind !== 'relative') return;
                    expect(
                        Object.keys(scene.anchors).includes(source.from),
                        `${target.id}/${scene.id} 的锚点 "${name}" 引用了未声明的 from "${source.from}"`,
                    ).toBe(true);
                });
            });
        });
    });

    it('每个场景都能编译出非零时长的时间线', () => {
        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                const plan = compilePonderScene(scene);
                expect(plan.totalMs, `${target.id}/${scene.id} 时长为 0`).toBeGreaterThan(0);
                expect(plan.keyframes.length, `${target.id}/${scene.id} 没有关键帧`).toBeGreaterThan(0);
            });
        });
    });

    // 選擇器能不能真的命中元素，要有 DOM 才測得了，那屬於 test/component 下的 probe。
    // 這裡只擋住空串和純空白這種一定錯的形狀。
    it('hoverSelector 要么是 null，要么是非空选择器', () => {
        PONDER_TARGET_LIST.forEach(target => {
            if (target.hoverSelector === null) return;
            expect(typeof target.hoverSelector).toBe('string');
            expect(target.hoverSelector.trim(), `${target.id} 的 hoverSelector 是空串`).not.toBe('');
        });
    });

    it('surface 锚点都声明自己的界面形状', () => {
        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                Object.entries(scene.anchors).forEach(([name, source]) => {
                    if (source.role !== 'surface') return;
                    expect(
                        source.surfaceKind,
                        `${target.id}/${scene.id} 的 surface 锚点 "${name}" 没有 surfaceKind`,
                    ).toBeDefined();
                });
            });
        });
    });

    it('每个目标都声明了导航页上的分类', () => {
        const missing = PONDER_TARGET_LIST
            .filter(target => !PONDER_TARGET_CATEGORIES.includes(target.category))
            .map(target => target.id);

        expect(missing, `这些目标不会出现在思索导航页上：${missing.join(', ')}`).toEqual([]);
    });

    it('「认识 Folia」的四项内容各自成章', () => {
        expect(findPonderTarget('help-page')?.scenes.map(scene => scene.id)).toEqual([
            'help-page-overview',
            'help-page-command-palette',
            'help-page-command-examples',
            'help-page-docs',
        ]);
    });

    it('页面教程覆盖完整页面区域，而不是只有一段泛化概述', () => {
        expect(findPonderTarget('grid-page')?.scenes.length).toBeGreaterThanOrEqual(6);
        expect(findPonderTarget('grid-view-page')?.scenes.length).toBeGreaterThanOrEqual(5);
        expect(findPonderTarget('local-grid-map-page')?.scenes.length).toBeGreaterThanOrEqual(3);
        expect(findPonderTarget('lattice-page')?.scenes.length).toBeGreaterThanOrEqual(5);
        expect(findPonderTarget('bravais-wall')?.scenes.length).toBeGreaterThanOrEqual(6);
    });

    it('surfaceState 引用的结果层都由对应 surface 实现', () => {
        const states: Partial<Record<PonderSurfaceKind, Set<string>>> = {
            'grid-page': new Set(['tab-switched', 'collection-open', 'map-open', 'search-open', 'command-open']),
            'grid-view-page': new Set(['card-focused', 'info-open', 'filter-open']),
            'lattice-page': new Set(['wall-panned', 'poster-focused', 'poster-expanded', 'tools-open', 'lights-off', 'command-open']),
            'player-bar': new Set(['title-hovered', 'slots-shuffle', 'slots-volume', 'slots-holding', 'collapsed']),
            'player-page': new Set(['palette-open', 'palette-closed', 'execute-mode', 'panel-open']),
            'side-panel': new Set(['cover-tab', 'source-tab', 'controls-tab', 'queue-tab', 'account-tab', 'controls-mode-list', 'fm-tab', 'source-tab-file-dialog']),
            'lattice-chrome': new Set(['slots-swapped', 'bottom-bar-shown']),
            'bravais-seam-strip': new Set(['spine', 'strip-again', 'strip-more', 'hidden', 'list-panel']),
            'bravais-seam-home': new Set(['home-local', 'account-open', 'base-again', 'menu-open', 'stage-on', 'guest', 'filtering', 'search-open', 'tools-open']),
            'lyrics-animation-settings': new Set(['playground-open']),
            'theme-settings': new Set(['theme-park-open']),
            'grid-view-card-settings': new Set(['full-bleed-on']),
            'lattice-style-settings': new Set(['tint-on', 'custom-color-on']),
            'grid-action-button': new Set(['list-open', 'slide-target-open']),
            'grid-view-cards': new Set(['metadata-pencil', 'edit-mode']),
            'local-folder-actions': new Set(['delete-confirm']),
            'local-track-list': new Set(['sort-menu-open']),
            'local-grid-map': new Set(['tree-open']),
            'ponder-onboarding': new Set(['hint-shown', 'hint-holding', 'ponder-open']),
            'desktop-features': new Set(['wallpaper-on', 'tray-menu', 'remote-open']),
            'queue-command': new Set(['facet-suggestions', 'facet-narrowed', 'batch-preview']),
            'library-watch-settings': new Set(['watch-on']),
            'grid-hotkey-settings': new Set(['hotkey-on']),
            'custom-shortcut-settings': new Set(['key-refused', 'command-list']),
            'pinned-commands-settings': new Set(['palette-preview']),
            'replay-gain-settings': new Set(['panel-mirror']),
            'import-export-settings': new Set(['import-plan']),
            'audio-equalizer': new Set(['custom-written']),
            'vis-playground': new Set(['hotspots-visible', 'section-background', 'section-common', 'section-subtitle']),
            'theme-park': new Set(['save-blocked']),
            'lyric-export': new Set(['running']),
            'bravais-wall': new Set([
                'wall-panned', 'wall-scrolled', 'tab-out', 'tab-seam', 'tab-in-0', 'tab-in-1', 'tab-in-2', 'artist-color',
                'open-ring-0', 'open-ring-1', 'open-ring-2', 'open-ring-3', 'open-seam', 'back-seam', 'back-ring-0', 'back-ring-1', 'back-ring-2',
                'focus-expanded', 'focus-queued', 'focus-playing', 'tools-open', 'look-windows', 'look-clear', 'look-solid', 'lattice-handoff',
            ]),
            'sign-in': new Set(['window-open', 'window-account']),
            'lyric-match': new Set(['picked', 'local-file']),
            scratchpad: new Set(['card-hover', 'collected', 'drawer', 'row-hover', 'history', 'canvas', 'canvas-reordered', 'canvas-selected']),
            'lyric-style': new Set([
                'preview-style-b', 'preview-monet', 'preview-monet-bare', 'preview-background-b', 'preview-background-b-style-b', 'preview-romanization',
                'panel-style-b', 'panel-monet', 'panel-monet-off', 'panel-background', 'panel-subtitle',
            ]),
        };

        PONDER_TARGET_LIST.forEach(target => target.scenes.forEach(scene => {
            scene.steps.forEach(step => {
                if (step.kind !== 'surfaceState') return;
                const surfaceKind = scene.anchors[step.anchor]?.surfaceKind;
                expect(surfaceKind, `${target.id}/${scene.id}/${step.id} 没有指向 surface`).toBeDefined();
                expect(
                    surfaceKind && states[surfaceKind]?.has(step.state),
                    `${target.id}/${scene.id}/${step.id} 引用了未实现的结果层 "${step.state}"`,
                ).toBe(true);
            });
        }));
    });

    it('uses HTTPS external destinations or the exact first-party guide alias', () => {
        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                if (scene.action?.kind !== 'openUrl') return;
                const url = scene.action.url;
                if (url === '/guide/') {
                    expect([target.id, scene.id]).toEqual(['help-page', 'help-page-docs']);
                    expect(resolvePonderActionUrl(url, false, 'https://folio.example'))
                        .toBe('https://folio.example/guide/');
                    expect(new URL(resolvePonderActionUrl(url, true)).protocol).toBe('https:');
                } else {
                    expect(new URL(url).protocol, `${target.id}/${scene.id}: ${url}`).toBe('https:');
                }
            });
        });
    });

    // action.anchorId 在 DSL 裡只是個 string（types 層不該反向依賴 settings 的錨點表），
    // 所以寫錯了只有在這裡才發現得了 —— 執行時的表現是跳到設定面板的某個不存在的位置。
    it('章节里「直接去那儿」的锚点都真实存在', () => {
        const declared = new Set(Object.keys(SETTINGS_ANCHOR_DEFINITIONS));

        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                if (scene.action?.kind !== 'openSettings') return;
                expect(
                    declared.has(scene.action.anchorId),
                    `${target.id}/${scene.id} 指向了不存在的设置锚点 "${scene.action.anchorId}"`,
                ).toBe(true);
            });
        });
    });

    // 調參臺那一種直達同理：section 只是 string，寫錯了會開啟調參臺卻停在預設頁。
    it('章节里去调参台的直达都指向真实存在的一页', () => {
        const sections = new Set<string>(VISUALIZER_SETTINGS_SECTIONS);

        PONDER_TARGET_LIST.forEach(target => {
            target.scenes.forEach(scene => {
                if (scene.action?.kind !== 'openVisualizerSettings') return;
                expect(
                    sections.has(scene.action.section),
                    `${target.id}/${scene.id} 指向了调参台不存在的一页 "${scene.action.section}"`,
                ).toBe(true);
            });
        });
    });
});
