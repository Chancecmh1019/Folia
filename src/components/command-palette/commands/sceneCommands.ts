import { getScene, listScenes } from '../../scenes/registry';
import { useSceneSettingsStore } from '../../scenes/settings/useSceneSettingsStore';
import { useSoundTracingStore, type SoundTracingOutput } from '../../scenes/settings/useSoundTracingStore';
import { sceneIdKind } from '../../../types/sceneIds';
import { createSettingsCommand, createToggleCommand } from '../commandFactories';
import type { CommandPaletteCommand } from '../types';

// src/components/command-palette/commands/sceneCommands.ts
// 場景的命令：切到每個內建場景（按名單生成，id `scene-<id>`，文案在三份語言檔案的 commandPalette.commands 裡）、
// 退出場景、聲線追蹤開關和耳機/音箱（設定「場景」頁裡的同兩項），以及開發時用的「重新載入場景」。
// 聲線追蹤三條命令的 id 還是 `scene-room-*`：最近用過的命令按 id 存著，改名會丟掉。
// 模組和資料包的場景沒有自己的命令，在選擇器裡選。

const sceneActive = () => useSceneSettingsStore.getState().sceneId !== null;
/** Same check as the scene window's sound tracing row (SoundTracingGroup.tsx): the chosen scene plays music through its speakers. */
const sceneHasRoomSound = () => getScene(useSceneSettingsStore.getState().sceneId)?.manifest.sound?.music === 'speakers';
const outputIs = (output: SoundTracingOutput) => useSoundTracingStore.getState().output === output;

export const sceneCommands: CommandPaletteCommand[] = [
    createSettingsCommand('settings-scene', 'Scene settings', 'Open the scene window', ['scene', 'cinema', '場景', '影廳', '場景設定'], 'options', 'scene'),
    ...listScenes()
        .filter(scene => sceneIdKind(scene.manifest.id) === 'builtin')
        .map(scene => createToggleCommand(
            `scene-${scene.manifest.id}`,
            'visualizer',
            `Scene: ${scene.manifest.name.en ?? scene.manifest.id}`,
            'Make the player page this scene',
            ['scene', '場景'],
            () => useSceneSettingsStore.getState().setSceneId(scene.manifest.id),
        )),
    createToggleCommand(
        'scene-exit',
        'visualizer',
        'Leave the scene',
        'Back to the lyric style and background on the player page',
        ['scene off', 'exit scene', '場景', '退出場景', '關閉場景'],
        () => useSceneSettingsStore.getState().setSceneId(null),
        { isAvailable: sceneActive },
    ),
    createToggleCommand(
        'scene-room-sound',
        'visualizer',
        'Sound tracing on or off',
        "Hear the music as in the scene's room, or as on the plain player page",
        ['sound tracing', 'room sound', 'scene sound', '聲線追蹤', '房間聲音', '場景聲音', '回聲'],
        () => {
            const { enabled, setEnabled } = useSoundTracingStore.getState();
            setEnabled(!enabled);
        },
        { isAvailable: sceneHasRoomSound, platform: ['electron'] },
    ),
    createToggleCommand(
        'scene-room-headphones',
        'visualizer',
        'Sound tracing for headphones',
        "Make the scene's sound for listening on headphones",
        ['headphones', 'sound tracing', '耳機', '聲線追蹤'],
        () => useSoundTracingStore.getState().setOutput('headphones'),
        { isAvailable: () => sceneHasRoomSound() && !outputIs('headphones'), platform: ['electron'] },
    ),
    createToggleCommand(
        'scene-room-speakers',
        'visualizer',
        'Sound tracing for speakers',
        "Make the scene's sound for listening on speakers",
        ['speakers', 'sound tracing', '音箱', '揚聲器', '聲線追蹤'],
        () => useSoundTracingStore.getState().setOutput('speakers'),
        { isAvailable: () => sceneHasRoomSound() && !outputIs('speakers'), platform: ['electron'] },
    ),
    createToggleCommand(
        'scene-reload',
        'visualizer',
        'Reload the scene',
        'Load the scene on the player page again, after changing its files',
        ['scene reload', 'refresh scene', '重新載入場景', '重新整理場景'],
        () => useSceneSettingsStore.getState().reloadScene(),
        { isAvailable: () => import.meta.env.DEV && sceneActive() },
    ),
];
