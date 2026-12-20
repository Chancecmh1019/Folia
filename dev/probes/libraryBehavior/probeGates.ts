// dev/probes/libraryBehavior/probeGates.ts
// 可以按住的應答：用例先 hold，再在想要的時機 release，讓「請求已發出、結果還沒回來」這段視窗可控
// （例如刪除的退出動畫期間才送達的後臺分頁、遲遲不來的曲庫重新整理）。沒有 hold 時 wait() 立即完成。

export type ProbeGate = {
    hold: () => void;
    release: () => void;
    isHeld: () => boolean;
    /** hold 期間掛起，release 時一起放行。 */
    wait: () => Promise<void>;
};

export const createProbeGate = (): ProbeGate => {
    let held: { promise: Promise<void>; resolve: () => void } | null = null;
    return {
        hold: () => {
            if (held) return;
            let resolve!: () => void;
            const promise = new Promise<void>(next => { resolve = next; });
            held = { promise, resolve };
        },
        release: () => {
            const current = held;
            held = null;
            current?.resolve();
        },
        isHeld: () => held !== null,
        wait: () => held?.promise ?? Promise.resolve(),
    };
};

/** 宿主的兩種重新整理：本地曲庫（歌單、歌曲）與賬戶（歌單列表，線上集合據此換新版本）。 */
export type ProbeRefreshKind = 'refreshLocalSongs' | 'refreshUser';

const refreshGates: Record<ProbeRefreshKind, ProbeGate> = {
    refreshLocalSongs: createProbeGate(),
    refreshUser: createProbeGate(),
};

export const probeRefreshGate = (kind: ProbeRefreshKind): ProbeGate => refreshGates[kind];

/** 探針掛載時呼叫：上一次用例留下的 hold 一律放行。 */
export const releaseAllProbeRefreshGates = (): void => {
    Object.values(refreshGates).forEach(gate => gate.release());
};
