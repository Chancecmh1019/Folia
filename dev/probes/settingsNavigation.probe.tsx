import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Boxes, Cpu, Database, Monitor, Settings2, Sparkles } from 'lucide-react';
import { PageHeader } from '../../src/components/modal/settings/kit';
import { settingsTokens } from '../../src/components/modal/settings/kit/kitTheme';
import { SettingsAnchor, SettingsAnchorProvider, useSettingsAnchorList, useSettingsAnchorStore } from '../../src/components/modal/settings/navigation/SettingsAnchorContext';
import SettingsSectionHeading from '../../src/components/modal/settings/navigation/SettingsSectionHeading';
import SettingsSideList from '../../src/components/modal/settings/navigation/SettingsSideList';
import SettingsCompactNav from '../../src/components/modal/settings/navigation/SettingsCompactNav';
import type { SettingsAnchorId } from '../../src/utils/settingsAnchorModel';
import { buildSettingsNavGroups, type SettingsSectionId } from '../../src/components/modal/settings/navigation/settingsNavModel';
import { useMediaQuery } from '../../src/hooks/useMediaQuery';
import { useSettingsScrollSpy } from '../../src/hooks/useSettingsScrollSpy';
import { DEFAULT_THEME } from '../../src/services/baseThemes';
import type { ProbeDefinition } from './definition';
// dev/probes/settingsNavigation.probe.tsx

/**
 * 設定彈窗的導航層：只列類別的側欄、頁眉裡的本頁目錄和 scrollspy。
 *
 * 只掛導航層，不掛真的 SettingsModal（它有近百個 props）。假內容列裡的小節高度刻意拉開差距，
 * 並且有一個小節延遲三幀才出現，用來復刻 Integration 裡那些等非同步狀態才渲染的區塊。
 * 頁首的目錄來自實際的錨點登入檔，它同時負責 scrollspy 和目標滾動；探針頁開著
 * StrictMode，正好壓 register/unregister/register 這條最容易翻車的路徑。
 */
const SECTIONS = [
    { id: 'lyricsRenderer', label: 'Alpha Section', icon: Sparkles, height: 700 },
    { id: 'themePresets', label: 'Bravo Section', icon: Monitor, height: 260 },
    { id: 'stageTrackPill', label: 'Charlie Section', icon: Cpu, height: 900 },
    { id: 'grid3dCardStyle', label: 'Delta Section', icon: Database, height: 320 },
    { id: 'latticeSettings', label: 'Echo Section', icon: Boxes, height: 480 },
] as const satisfies ReadonlyArray<{ id: SettingsAnchorId; label: string; icon: typeof Sparkles; height: number }>;

/** Stands in for a section gated on an async status that has not arrived yet. */
const LATE_SECTION = { id: 'importExportTitle', label: 'Bravo Late Section', icon: Settings2, height: 300 } as const;

const LABELS: Record<string, string> = {
    'options.settingsGroupInterface': 'Interface',
    'options.settingsGroupMusic': 'Music',
    'options.settingsGroupApp': 'App',
    'options.settingsGroupAdvanced': 'Advanced',
};

/** Stands in for i18n so the probe reads the same as the shipped English copy. */
const fakeTranslate = (key: string): string => LABELS[key] ?? (key.split('.').pop() ?? key);

const useDelayedMount = (frames: number): boolean => {
    const [mounted, setMounted] = useState(false);

    useEffect(() => {
        let remaining = frames;
        let raf = 0;
        const tick = () => {
            remaining -= 1;
            if (remaining <= 0) {
                setMounted(true);
                return;
            }
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(raf);
    }, [frames]);

    return mounted;
};

const ProbeBody: React.FC = () => {
    const store = useSettingsAnchorStore();
    const anchors = useSettingsAnchorList(store);
    const contentRef = useRef<HTMLDivElement>(null);
    const [activeSection, setActiveSection] = useState<SettingsSectionId>('appearance');
    const isWide = useMediaQuery('(min-width: 768px)');
    const showLate = useDelayedMount(4);

    const groups = useMemo(() => buildSettingsNavGroups(fakeTranslate, { isElectron: true }), []);
    const { activeAnchorId, scrollToAnchor } = useSettingsScrollSpy({
        containerRef: contentRef,
        anchors,
        enabled: true,
        reducedMotion: false,
    });

    useEffect(() => {
        if (contentRef.current) {
            contentRef.current.scrollTop = 0;
        }
    }, [activeSection]);

    return (
        <SettingsAnchorProvider store={store}>
            <div
                className="h-screen bg-zinc-950 p-6"
                style={{
                    '--text-primary': DEFAULT_THEME.primaryColor,
                    '--text-secondary': DEFAULT_THEME.secondaryColor,
                } as React.CSSProperties}
            >
                <div
                    className="flex h-full flex-col overflow-hidden rounded-2xl bg-[var(--st-win)] md:grid md:grid-cols-[212px_minmax(0,1fr)] md:grid-rows-[minmax(0,1fr)]"
                    style={settingsTokens(false, DEFAULT_THEME)}
                >
                    {isWide ? (
                        <SettingsSideList
                            groups={groups}
                            activeId={activeSection}
                            onSelectSection={setActiveSection}
                            onSelectHelp={() => {}}
                            query=""
                            onQueryChange={() => {}}
                            onSubmitQuery={() => {}}
                        />
                    ) : (
                        <SettingsCompactNav
                            groups={groups}
                            activeId={activeSection}
                            onSelectSection={setActiveSection}
                            onSelectHelp={() => {}}
                            query=""
                            onQueryChange={() => {}}
                            onSubmitQuery={() => {}}
                            isDaylight={false}
                            onClose={() => {}}
                            closeLabel="Close"
                        />
                    )}
                    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                        <PageHeader
                            title={fakeTranslate(`options.${activeSection}`)}
                            contents={anchors}
                            activeId={activeAnchorId}
                            onSelect={scrollToAnchor}
                            closeLabel="Close"
                            onClose={() => {}}
                            showClose={isWide}
                        />
                        <div ref={contentRef} data-probe-content className="relative min-h-0 flex-1 overflow-y-auto px-4 pb-4 md:px-8">
                            <div className="space-y-8">
                                {SECTIONS.map(section => (
                                    <React.Fragment key={section.id}>
                                        <SettingsAnchor anchorId={section.id} label={section.label}>
                                            <SettingsSectionHeading icon={section.icon} label={section.label} />
                                            <div
                                                className="rounded-xl border border-white/10 bg-white/5"
                                                style={{ height: section.height }}
                                            />
                                        </SettingsAnchor>
                                        {section.id === 'themePresets' && showLate && (
                                            <SettingsAnchor anchorId={LATE_SECTION.id} label={LATE_SECTION.label}>
                                                <SettingsSectionHeading icon={LATE_SECTION.icon} label={LATE_SECTION.label} />
                                                <div
                                                    className="rounded-xl border border-white/10 bg-white/5"
                                                    style={{ height: LATE_SECTION.height }}
                                                />
                                            </SettingsAnchor>
                                        )}
                                    </React.Fragment>
                                ))}
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </SettingsAnchorProvider>
    );
};

const probe: ProbeDefinition = {
    id: 'settingsNavigation',
    title: '設定導航·類別側欄與頁首目錄',
    description: '分組副標題、只列類別的側欄、頁眉裡的本頁目錄和 scrollspy，以及窄屏的選單按鈕抽屜',
    Component: ProbeBody,
};

export default probe;
