import React, { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleOff, Clapperboard } from 'lucide-react';
import type { Theme } from '../../../types';
import { useMediaQuery } from '../../../hooks/useMediaQuery';
import { Button, Group, PictureGrid, Row, Segmented, Tabs, type SettingsGroupDef } from '../../modal/settings/kit';
import StudioWindow, { StudioColumnBody } from '../../shared/StudioWindow';
import { SHELF_COLUMNS } from '../../visualizer/window/VisPlayground';
import { FoliumParamFields, type FoliumParamFieldToken } from '../../../mods/params/FoliumParamFields';
import { mergeFoliumParamValues } from '../../../mods/params/params';
import type { SceneManifest, SceneQualityPreset } from '../definition';
import { useSceneViewpoints } from '../engine/sceneViewpoints';
import { getScene, useChosenScene, useSceneList } from '../registry';
import SeatMap from './SeatMap';
import { sceneLabel } from './SceneRow';
import SoundTracingGroup from './SoundTracingGroup';
import { useSceneSettingsStore } from './useSceneSettingsStore';

// src/components/scenes/settings/SceneWindow.tsx
// 設定「外觀」頁「場景」一行開啟的視窗，樣子和用法照歌詞樣式的工作臺（VisPlayground）：同一個外殼
// StudioWindow，左上是大預覽，下面是「場景 N」和一格一格的場景卡（第一格「關」= 普通播放頁），點一格就換成它；
// 右邊是兩個標籤：「場景設定」（選中場景自己的畫質、設定表、座點陣圖，每個場景各存各的，「預設」清掉這個場景的設定）
// 和「聲線追蹤」（所有場景共用）。
// 預覽只畫場景的圖或名字：場景宿主只認播放頁（host 'player'，還接著播放鏈上的聲線追蹤），
// 窗口裡再跑一個場景要給引擎加 'preview' 宿主，這裡不做。

const NO_SCENE = 'none';
const QUALITIES: readonly SceneQualityPreset[] = ['low', 'medium', 'high'];
type Tab = 'scene' | 'sound';
const TABS: readonly Tab[] = ['scene', 'sound'];
const TAB_LABEL_KEYS: Record<Tab, string> = { scene: 'ui.sceneSettings', sound: 'ui.soundTracing' };

const TOKEN: FoliumParamFieldToken = {
    label: 'text-xs text-[color:var(--st-t2)] truncate',
    readonlyLabel: 'text-xs text-[color:var(--st-t3)] font-mono',
    input: 'w-full rounded-lg px-2.5 py-1.5 text-xs outline-none min-w-0 bg-[var(--st-fill)] text-[color:var(--st-t1)]',
    groupLabel: 'text-xs font-medium text-[color:var(--st-t2)] pt-2',
    toggleOn: 'bg-[var(--st-fill2)] text-[color:var(--st-t1)]',
    toggleOff: 'bg-[var(--st-fill)] text-[color:var(--st-t2)]',
    dotOn: 'bg-[var(--st-accent)]',
    dotOff: 'bg-[var(--st-t3)]',
};

const CHOSEN: SettingsGroupDef = { id: 'sceneSettings', titleKey: 'ui.sceneSettings' };

/** The chosen scene's name, or 關 for the plain player page. */
export const ChosenSceneName: React.FC = () => {
    const { t, i18n } = useTranslation();
    const manifest = useChosenScene()?.manifest;
    return <>{manifest ? sceneLabel(manifest, i18n.language) : t('ui.sceneNone')}</>;
};

/** A scene's picture, or its glyph where it has none (as the shelf draws a style without one). */
const ScenePicture: React.FC<{ manifest: SceneManifest | undefined; size: number }> = ({ manifest, size }) => (
    manifest?.preview
        ? <img src={manifest.preview} alt="" draggable={false} className="h-full w-full object-cover" />
        : (
            <span className="grid h-full w-full place-items-center text-[color:var(--st-accent)]">
                {manifest ? <Clapperboard size={size} /> : <CircleOff size={size} />}
            </span>
        )
);

// One function for every tile, so the grid does not draw them all again on each render.
const drawSceneChoice = (id: string) => <ScenePicture manifest={getScene(id === NO_SCENE ? null : id)?.manifest} size={28} />;

const SceneOwnSettings: React.FC<{ manifest: SceneManifest }> = ({ manifest }) => {
    const { t } = useTranslation();
    const options = useSceneSettingsStore(state => state.sceneOptions[manifest.id]);
    const setSceneOptions = useSceneSettingsStore(state => state.setSceneOptions);
    const seats = useSceneViewpoints(manifest.id);
    const schema = useMemo(() => manifest.settings ?? [], [manifest.settings]);
    const values = useMemo(() => mergeFoliumParamValues(schema, options?.values), [schema, options?.values]);

    return (
        <Group def={CHOSEN} bare>
            <Row label={t('ui.sceneQuality')}>
                <Segmented
                    value={options?.quality ?? manifest.quality.default}
                    options={QUALITIES.map(value => ({ value, label: t(`ui.sceneQuality_${value}`) }))}
                    onChange={quality => setSceneOptions(manifest.id, { quality })}
                />
            </Row>
            {schema.length > 0 && (
                <Row
                    below={(
                        <div className="flex flex-wrap gap-x-6 gap-y-3">
                            <FoliumParamFields
                                params={schema}
                                values={values}
                                token={TOKEN}
                                booleanLabels={{ on: t('options.modVisualizerSettingsOn'), off: t('options.modVisualizerSettingsOff') }}
                                onChange={(param, value) => setSceneOptions(manifest.id, { values: { ...options?.values, [param.key]: value as string | number | boolean } })}
                            />
                        </div>
                    )}
                />
            )}
            {manifest.viewpoints === 'anchors' && seats.length > 0 && (
                <Row
                    label={t('ui.sceneSeat')}
                    below={<SeatMap seats={seats} chosen={options?.viewpoint ?? null} onPick={viewpoint => setSceneOptions(manifest.id, { viewpoint })} />}
                />
            )}
        </Group>
    );
};

interface SceneWindowProps {
    isDaylight: boolean;
    theme?: Theme;
    onClose: () => void;
}

const SceneWindow: React.FC<SceneWindowProps> = ({ isDaylight, theme, onClose }) => {
    const { t, i18n } = useTranslation();
    const scenes = useSceneList();
    const chosen = useChosenScene();
    const manifest = chosen?.manifest;
    const setSceneId = useSceneSettingsStore(state => state.setSceneId);
    const setSceneOptions = useSceneSettingsStore(state => state.setSceneOptions);
    const hasOwnOptions = useSceneSettingsStore(state => Object.keys((manifest && state.sceneOptions[manifest.id]) ?? {}).length > 0);
    const [tab, setTab] = useState<Tab>('scene');
    const isWideWindow = useMediaQuery('(min-width: 1024px)');
    const choices = [
        { value: NO_SCENE, label: t('ui.sceneNone') },
        ...scenes.map(scene => ({ value: scene.manifest.id, label: sceneLabel(scene.manifest, i18n.language) })),
    ];
    // Undefined fields are dropped by the store's sanitizer, so this clears the scene's own options.
    const resetScene = tab === 'scene' && manifest && hasOwnOptions
        ? () => setSceneOptions(manifest.id, { quality: undefined, viewpoint: undefined, values: undefined })
        : undefined;

    const stage = (
        <>
            <div className="relative min-h-[160px] flex-1 overflow-hidden rounded-xl bg-[var(--st-pv)] shadow-[0_0_0_1px_var(--st-line)]">
                {manifest?.preview
                    ? <ScenePicture manifest={manifest} size={56} />
                    : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-[color:var(--st-t2)]">
                            {manifest ? <Clapperboard size={48} /> : <CircleOff size={48} />}
                            <span className="text-sm">{manifest ? sceneLabel(manifest, i18n.language) : t('ui.sceneNone')}</span>
                        </div>
                    )}
            </div>
            <div className="flex shrink-0 flex-col">
                <h3 className="mb-2 flex min-h-6 items-center px-1 text-[13px] font-semibold leading-5 text-[color:var(--st-t2)]">
                    {t('ui.scene')}
                    <span className="ml-1.5 font-normal text-[color:var(--st-t3)]">{choices.length}</span>
                </h3>
                <PictureGrid
                    value={manifest?.id ?? NO_SCENE}
                    options={choices}
                    picture={drawSceneChoice}
                    columns={isWideWindow ? SHELF_COLUMNS.wide : SHELF_COLUMNS.narrow}
                    onChange={id => {
                        setSceneId(id === NO_SCENE ? null : id);
                        setTab('scene');
                    }}
                    label={t('ui.scene')}
                    maxHeight={250}
                    className="-mx-4"
                />
            </div>
        </>
    );

    return (
        <StudioWindow
            title={t('ui.scene')}
            onBack={onClose}
            backLabel={t('ui.back')}
            isDaylight={isDaylight}
            theme={theme}
            stage={stage}
        >
            <Tabs
                tabs={TABS.map(id => ({ id, label: t(TAB_LABEL_KEYS[id]) }))}
                activeId={tab}
                onSelect={id => setTab(id as Tab)}
                label={t('ui.scene')}
                className="px-4 pt-2 sm:px-6"
                action={(
                    <span className="pr-3 sm:pr-4">
                        <Button variant="quiet" disabled={!resetScene} onClick={() => resetScene?.()}>{t('ui.default')}</Button>
                    </span>
                )}
            />
            <StudioColumnBody>
                <div key={tab === 'scene' ? `scene:${manifest?.id ?? NO_SCENE}` : tab} className="st-page-in">
                    {tab === 'scene' && (manifest
                        ? <SceneOwnSettings manifest={manifest} />
                        : <p className="py-14 text-center text-[13px] text-[color:var(--st-t3)]">{t('ui.sceneNoSettings')}</p>)}
                    {tab === 'sound' && <SoundTracingGroup />}
                </div>
            </StudioColumnBody>
        </StudioWindow>
    );
};

export default SceneWindow;
