// src/library/suites/bravais/bravaisDeleteSession.ts
// 集合頁「刪除模式」的狀態（純規則，useBravaisDeleteMode 持有）：按 X 只是把條目放進草稿、從牆和列表上藏起來，
// 退出模式時整批寫進歌單（與 #1293 排序編輯器一樣：編輯期間每一步都能撤銷、重做，結束時才動歌單）。
// 退出後寫入還沒回來的那一批照樣藏著，寫入回來（成功時資源裡已經沒有它們）再放開；失敗時它們重新出現。
// 一條已經藏起來的條目（草稿裡或寫入中）不能再移除一次，所以各批之間、草稿與寫入中的批之間沒有重複的 key。

export type BravaisDeleteSession = {
    active: boolean;
    /** 進入時列表面板是不是已經開著：退出時只收起自己開啟的面板。 */
    panelWasOpen: boolean;
    /** 草稿裡移除的條目 key，按移除的先後。 */
    removed: readonly string[];
    /** 撤銷掉、還能重做的（最近撤銷的在末尾）。 */
    undone: readonly string[];
    /** 已經退出、寫入還沒回來的各批。 */
    committing: readonly (readonly string[])[];
};

export const IDLE_DELETE_SESSION: BravaisDeleteSession = {
    active: false,
    panelWasOpen: false,
    removed: [],
    undone: [],
    committing: [],
};

/** 牆和列表上要藏起來的條目：草稿裡的與寫入中的。 */
export const hiddenDeleteKeys = (session: BravaisDeleteSession): ReadonlySet<string> => (
    new Set([...session.removed, ...session.committing.flat()])
);

export const enterDeleteSession = (session: BravaisDeleteSession, panelWasOpen: boolean): BravaisDeleteSession => (
    session.active ? session : { ...session, active: true, panelWasOpen, removed: [], undone: [] }
);

export const removeInDeleteSession = (session: BravaisDeleteSession, key: string): BravaisDeleteSession => (
    !session.active || hiddenDeleteKeys(session).has(key)
        ? session
        : { ...session, removed: [...session.removed, key], undone: [] }
);

export const undoDeleteSession = (session: BravaisDeleteSession): BravaisDeleteSession => {
    const last = session.removed.at(-1);
    return session.active && last !== undefined
        ? { ...session, removed: session.removed.slice(0, -1), undone: [...session.undone, last] }
        : session;
};

export const redoDeleteSession = (session: BravaisDeleteSession): BravaisDeleteSession => {
    const next = session.undone.at(-1);
    return session.active && next !== undefined
        ? { ...session, removed: [...session.removed, next], undone: session.undone.slice(0, -1) }
        : session;
};

/** 退出模式：草稿成為寫入中的一批（空草稿不寫）。返回要寫入的那一批（沒有就是空陣列）。 */
export const exitDeleteSession = (session: BravaisDeleteSession): { session: BravaisDeleteSession; batch: readonly string[] } => {
    if (!session.active) return { session, batch: [] };
    const batch = session.removed;
    return {
        session: {
            active: false,
            panelWasOpen: false,
            removed: [],
            undone: [],
            committing: batch.length > 0 ? [...session.committing, batch] : session.committing,
        },
        batch,
    };
};

/** 一批寫入回來了（成功或失敗都一樣）：放開它。 */
export const settleDeleteBatch = (session: BravaisDeleteSession, batch: readonly string[]): BravaisDeleteSession => {
    const index = session.committing.indexOf(batch);
    return index < 0 ? session : { ...session, committing: session.committing.filter((_, at) => at !== index) };
};
