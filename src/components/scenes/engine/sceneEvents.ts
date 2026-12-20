import type { Disposer, SceneEvents } from '../definition';

// src/components/scenes/engine/sceneEvents.ts
// 場景的事件和訂閱：ctx.on 的監聽、ctx.settings.onChange 這類掛在宿主外面的訂閱都記在這裡，
// 場景停下時一起放掉；場景的回撥拋錯就交給 fail（回到使用者的歌詞樣式），之後不再調這個場景的任何回撥。

type Listener = (event: never) => void;

export interface SceneEventBus {
    on: <K extends keyof SceneEvents>(type: K, fn: (event: SceneEvents[K]) => void) => Disposer;
    emit: <K extends keyof SceneEvents>(type: K, event: SceneEvents[K]) => void;
    /** Wraps a scene callback: a throw goes to fail, and nothing is called once the bus is disposed. */
    guard: <A extends unknown[]>(fn: (...args: A) => void) => (...args: A) => void;
    /** Keeps a subscription the scene made outside the bus, released on dispose (or by the scene). */
    track: (release: Disposer) => Disposer;
    dispose: () => void;
}

export const createSceneEventBus = (fail: (error: unknown) => void): SceneEventBus => {
    let disposed = false;
    const listeners = new Map<keyof SceneEvents, Set<Listener>>();
    const releases = new Set<Disposer>();

    const guard: SceneEventBus['guard'] = fn => (...args) => {
        if (disposed) return;
        try {
            fn(...args);
        } catch (error) {
            fail(error);
        }
    };

    return {
        on: (type, fn) => {
            const set = listeners.get(type) ?? new Set();
            set.add(fn);
            listeners.set(type, set);
            return () => { set.delete(fn); };
        },
        emit: (type, event) => {
            for (const listener of [...(listeners.get(type) ?? [])]) {
                if (disposed) return;
                guard(listener as (event: SceneEvents[typeof type]) => void)(event);
            }
        },
        guard,
        track: (release) => {
            if (disposed) {
                release();
                return () => {};
            }
            let released = false;
            const once = () => {
                if (released) return;
                released = true;
                releases.delete(once);
                release();
            };
            releases.add(once);
            return once;
        },
        dispose: () => {
            disposed = true;
            listeners.clear();
            [...releases].forEach(release => release());
        },
    };
};
