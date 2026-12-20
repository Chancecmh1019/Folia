import { createRoomSound, type RoomSound } from '../../../services/sceneSound/sceneSound';
import type { SceneAnchor, SceneSound } from '../definition';
import { useSceneSettingsStore } from '../settings/useSceneSettingsStore';
import { useSoundTracingStore } from '../settings/useSoundTracingStore';

// src/components/scenes/engine/sceneSound.ts
// 聲音接上來的地方。主視窗播放頁上、清單寫了 sound.music 'speakers' 的場景拿到真的房間聲
// （src/services/sceneSound/）：聽者在使用者選的座位上，開關和耳機/音箱來自聲線追蹤的設定。
// 其餘情況（預覽、OBS、不放音樂的場景）拿到什麼都不做的實現（tier 'off'），音樂照原樣放。

export const silentSceneSound: SceneSound = {
    setAcoustics: () => {},
    moveObject: () => {},
    setListener: () => {},
    play: () => ({ stop: () => {} }),
    tier: 'off',
};

/**
 * The room sound for one running scene, kept in step with the settings: sound tracing's switch, headphones or
 * speakers, and the seat chosen on the seat map (none chosen: the scene's preferred seat).
 */
export const createHostSceneSound = (sceneId: string, anchors: () => readonly SceneAnchor[]): { sound: RoomSound; dispose: () => void } => {
    const sound = createRoomSound({
        anchors: {
            viewpoints: () => anchors().filter((anchor): anchor is Extract<SceneAnchor, { kind: 'viewpoint' }> => anchor.kind === 'viewpoint'),
            speakers: () => anchors().filter((anchor): anchor is Extract<SceneAnchor, { kind: 'speaker' }> => anchor.kind === 'speaker'),
        },
    });
    let seat: string | null = null;
    const sync = () => {
        const { enabled, output } = useSoundTracingStore.getState();
        sound.setOptions({ enabled, output });
        const chosen = useSceneSettingsStore.getState().sceneOptions[sceneId]?.viewpoint ?? null;
        if (chosen !== seat) {
            seat = chosen;
            sound.setListener({ viewpoint: chosen ?? '' });
        }
    };
    sync();
    const unsubscribeScene = useSceneSettingsStore.subscribe(sync);
    const unsubscribeTracing = useSoundTracingStore.subscribe(sync);
    return {
        sound,
        dispose: () => {
            unsubscribeScene();
            unsubscribeTracing();
            sound.dispose();
        },
    };
};
