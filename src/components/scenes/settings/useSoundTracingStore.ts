import { create } from 'zustand';
import { getStoredBoolean, getStoredString, setStoredBoolean, setStoredString } from '../../../stores/storagePrimitives';

// src/components/scenes/settings/useSoundTracingStore.ts
// 聲線追蹤的設定，所有場景共用：開不開、用耳機還是音箱聽（使用者自己選，不按裝置猜）。預設關，使用者自己開啟。
// 和場景的畫面設定（useSceneSettingsStore）分開存。

// 鍵名是這個功能叫「房間聲音」時定的；使用者已經存了值，所以不改名。
export const SOUND_TRACING_ENABLED_KEY = 'scene_room_sound';
export const SOUND_TRACING_OUTPUT_KEY = 'scene_room_output';

export type SoundTracingOutput = 'headphones' | 'speakers';

/** Headphones until the user says otherwise: the prototype's hall was made and heard on them. */
const readOutput = (): SoundTracingOutput => (getStoredString(SOUND_TRACING_OUTPUT_KEY, 'headphones') === 'speakers' ? 'speakers' : 'headphones');

interface SoundTracingState {
    /** The music sounds as in the scene's room (a scene with speakers); off, it plays as on the plain player page. */
    enabled: boolean;
    output: SoundTracingOutput;
    setEnabled: (enabled: boolean) => void;
    setOutput: (output: SoundTracingOutput) => void;
}

export const useSoundTracingStore = create<SoundTracingState>(set => ({
    enabled: getStoredBoolean(SOUND_TRACING_ENABLED_KEY, false),
    output: readOutput(),
    setEnabled: (enabled) => {
        setStoredBoolean(SOUND_TRACING_ENABLED_KEY, enabled);
        set({ enabled });
    },
    setOutput: (output) => {
        setStoredString(SOUND_TRACING_OUTPUT_KEY, output);
        set({ output });
    },
}));
