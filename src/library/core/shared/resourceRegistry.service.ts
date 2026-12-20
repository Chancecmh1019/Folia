// src/library/core/shared/resourceRegistry.service.ts
// 宿主持有的資源（集合資源、歌手資源）共用的生命週期：誰在用、什麼時候停、什麼時候可以複用。
//
// - peekOrCreate 在渲染期呼叫，只建立物件、不發請求（請求由 ensure 觸發）；
// - retain 在 effect 裡呼叫並返回釋放函式。StrictMode 會同步地「掛載 → 解除安裝 → 掛載」，
//   所以釋放後先等一個寬限期，期間重新 retain 就什麼都不發生，不會重複請求；
// - 只被 peek、一直沒被 retain 的例項（渲染被丟棄）過一段時間後銷燬；
// - 最後一個使用者離開後資源先暫停；`retainable` 認可的放進一個有界的 LRU，其餘直接銷燬。
//   複用與否由資源自己判斷（canReuse），所以複用不會繞過資源自己的「重進時要不要重新讀」的規則。
// 原先只有集合資源用（collectionResourceRegistry），P4.1 起歌手資源用同一套紀律。

/** registry 只要求資源有這幾樣。 */
export type RegistryResource<TDescriptor> = {
    readonly key: string;
    pause(): void;
    dispose(): void;
    canReuse(descriptor: TDescriptor): boolean;
};

export type ResourceRegistryOptions = {
    releaseGraceMs?: number;
    orphanGraceMs?: number;
    maxRetained?: number;
};

type LiveEntry<TResource> = {
    resource: TResource;
    refs: number;
    releaseTimer?: ReturnType<typeof setTimeout>;
    orphanTimer?: ReturnType<typeof setTimeout>;
};

export type ResourceRegistry<TResource, TDescriptor> = {
    peekOrCreate: (key: string, descriptor: TDescriptor, create: () => TResource) => TResource;
    /** 返回釋放函式（重複呼叫無害）；資源已被銷燬時返回 null，呼叫方應重新 peek。 */
    retain: (resource: TResource) => (() => void) | null;
    /** 測試與診斷用：當前在用的資源數與 LRU 裡的資源數。 */
    size: () => { live: number; retained: number };
};

export const createResourceRegistry = <TResource extends RegistryResource<TDescriptor>, TDescriptor>({
    releaseGraceMs = 0,
    orphanGraceMs = 5000,
    maxRetained = 3,
    retainable,
}: ResourceRegistryOptions & {
    /** 最後一個使用者離開後這個資源值不值得留在 LRU 裡（例如只有在線集合）。 */
    retainable: (resource: TResource) => boolean;
}): ResourceRegistry<TResource, TDescriptor> => {
    const live = new Map<string, LiveEntry<TResource>>();
    const retained = new Map<string, TResource>();

    const clearTimers = (entry: LiveEntry<TResource>) => {
        if (entry.releaseTimer) clearTimeout(entry.releaseTimer);
        if (entry.orphanTimer) clearTimeout(entry.orphanTimer);
        entry.releaseTimer = undefined;
        entry.orphanTimer = undefined;
    };

    // 最後一個使用者走了：暫停，值得留的進 LRU，超出上限的最舊那個銷燬。
    const settle = (key: string, entry: LiveEntry<TResource>) => {
        if (live.get(key) !== entry || entry.refs > 0) return;
        clearTimers(entry);
        live.delete(key);
        entry.resource.pause();
        if (!retainable(entry.resource)) {
            entry.resource.dispose();
            return;
        }
        retained.delete(key);
        retained.set(key, entry.resource);
        while (retained.size > maxRetained) {
            const [oldestKey, oldest] = retained.entries().next().value as [string, TResource];
            retained.delete(oldestKey);
            oldest.dispose();
        }
    };

    const watchOrphan = (key: string, entry: LiveEntry<TResource>) => {
        entry.orphanTimer = setTimeout(() => settle(key, entry), orphanGraceMs);
    };

    return {
        peekOrCreate: (key, descriptor, create) => {
            const current = live.get(key);
            if (current) return current.resource;

            const kept = retained.get(key);
            if (kept) {
                retained.delete(key);
                if (kept.canReuse(descriptor)) {
                    const entry: LiveEntry<TResource> = { resource: kept, refs: 0 };
                    live.set(key, entry);
                    watchOrphan(key, entry);
                    return kept;
                }
                kept.dispose();
            }

            const entry: LiveEntry<TResource> = { resource: create(), refs: 0 };
            live.set(key, entry);
            watchOrphan(key, entry);
            return entry.resource;
        },
        retain: (resource) => {
            const entry = live.get(resource.key);
            if (!entry || entry.resource !== resource) return null;
            entry.refs += 1;
            clearTimers(entry);
            let released = false;
            return () => {
                if (released) return;
                released = true;
                entry.refs -= 1;
                if (entry.refs > 0) return;
                entry.releaseTimer = setTimeout(() => settle(resource.key, entry), releaseGraceMs);
            };
        },
        size: () => ({ live: live.size, retained: retained.size }),
    };
};
