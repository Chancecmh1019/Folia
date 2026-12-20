import { describe, expect, it } from 'vitest';
import {
    IDLE_DELETE_SESSION,
    enterDeleteSession,
    exitDeleteSession,
    hiddenDeleteKeys,
    redoDeleteSession,
    removeInDeleteSession,
    settleDeleteBatch,
    undoDeleteSession,
    type BravaisDeleteSession,
} from '../../src/library/suites/bravais/bravaisDeleteSession';
import { explore, type FormalAction, type FormalModel } from './explorer';

// test/formal/bravaisDeleteSession.model.test.ts
// Bravais 集合頁刪除模式（src/library/suites/bravais/bravaisDeleteSession.ts）的有界窮舉模型。系統照 useBravaisDeleteMode
// 的接法搭：歌單裡有三首（a、b、c）；進入、按 X、撤銷、重做、退出（退出時草稿成為寫入中的一批）；寫入中的每一批可以成功
// （先從歌單裡刪掉，再 settle，與 removeEntries 在返回前提交給資源的順序一致）或失敗（歌單不變，再 settle）。
// 要保證的是：
//   - 同一個 key 不會同時在草稿和寫入中的批裡，也不會在兩批裡（不會被寫兩次）；
//   - 模式關著時草稿和重做棧都是空的；撤銷棧與草稿沒有交集；
//   - 螢幕上（歌單減去藏起來的）的歌：退出那一刻不變，成功的寫入回來時不變（不閃回來），失敗的寫入回來時那幾首重新出現；
//   - 按下 X 的歌在退出前都還能撤銷回來（草稿沒寫進歌單）；
//   - 放著不管：寫入都回來以後，模式關著時什麼都不藏。

const SONGS = ['a', 'b', 'c'] as const;

interface System {
    session: BravaisDeleteSession;
    playlist: string[];
}

type Observed = {
    active: boolean;
    removed: readonly string[];
    undone: readonly string[];
    committing: readonly (readonly string[])[];
    playlist: string[];
    shown: string[];
};

const shown = (system: System) => {
    const hidden = hiddenDeleteKeys(system.session);
    return system.playlist.filter(key => !hidden.has(key));
};

const settle = (system: System, index: number, ok: boolean) => {
    const batch = system.session.committing[index];
    if (ok) system.playlist = system.playlist.filter(key => !batch.includes(key));
    system.session = settleDeleteBatch(system.session, batch);
};

const model: FormalModel<System, Observed> = {
    name: 'bravaisDeleteSession',
    setup: () => ({ session: IDLE_DELETE_SESSION, playlist: [...SONGS] }),
    actions: (system) => {
        const actions: FormalAction<System>[] = [];
        const { session } = system;
        if (!session.active) {
            actions.push({ label: 'enter', run: s => { s.session = enterDeleteSession(s.session, false); } });
        } else {
            // 已經藏起來的也給 X（列表或牆上可能還留著舊的一幀）：再按一次不能再記一遍。
            for (const key of system.playlist) {
                actions.push({ label: `x ${key}`, run: s => { s.session = removeInDeleteSession(s.session, key); } });
            }
            actions.push({ label: 'undo', run: s => { s.session = undoDeleteSession(s.session); } });
            actions.push({ label: 'redo', run: s => { s.session = redoDeleteSession(s.session); } });
            actions.push({ label: 'exit', run: s => { s.session = exitDeleteSession(s.session).session; } });
        }
        session.committing.forEach((batch, index) => {
            actions.push({ label: `ok ${batch.join('')}`, run: s => settle(s, index, true) });
            actions.push({ label: `fail ${batch.join('')}`, run: s => settle(s, index, false) });
        });
        return actions;
    },
    observe: system => ({
        active: system.session.active,
        removed: system.session.removed,
        undone: system.session.undone,
        committing: system.session.committing,
        playlist: [...system.playlist],
        shown: shown(system),
    }),
    invariants: {
        'a key is hidden at most once': (observed) => {
            const all = [...observed.removed, ...observed.committing.flat()];
            return new Set(all).size === all.length ? null : `重复：${all.join(',')}`;
        },
        'drafts only exist while the mode is on': observed => (
            observed.active || (observed.removed.length === 0 && observed.undone.length === 0) ? null : '模式关着还有草稿'
        ),
        'undone and removed do not overlap': observed => (
            observed.undone.some(key => observed.removed.includes(key)) ? '同一首既在草稿里又在重做栈里' : null
        ),
        'the draft is still in the playlist': observed => (
            observed.removed.every(key => observed.playlist.includes(key)) ? null : '草稿里的歌已经从歌单里没了（没退出就写了）'
        ),
    },
    transitions: {
        'leaving or a successful write does not flash rows back': (before, label, after) => {
            if (label !== 'exit' && !label.startsWith('ok ')) return null;
            return JSON.stringify(before.shown) === JSON.stringify(after.shown) ? null : `屏幕上的歌变了：${before.shown} → ${after.shown}`;
        },
        'a failed write brings its rows back': (before, label, after) => {
            if (!label.startsWith('fail ')) return null;
            const batch = label.slice(5).split('');
            return batch.every(key => after.shown.includes(key)) && before.playlist.join() === after.playlist.join()
                ? null
                : `失败的那批没回来：${after.shown}`;
        },
        'x hides exactly that song, and nothing when it is already hidden': (before, label, after) => {
            if (!label.startsWith('x ')) return null;
            const key = label.slice(2);
            if (!before.shown.includes(key)) return JSON.stringify(before) === JSON.stringify(after) ? null : `再按已藏起的 ${key} 改了状态`;
            return !after.shown.includes(key) && after.shown.length === before.shown.length - 1 ? null : `按了 ${key}：${before.shown} → ${after.shown}`;
        },
    },
    eventually: {
        'nothing stays hidden once writes are back and the mode is off': {
            drive: (system) => {
                if (system.session.active) system.session = exitDeleteSession(system.session).session;
                while (system.session.committing.length > 0) settle(system, 0, true);
            },
            holds: (observed, system) => (
                hiddenDeleteKeys(system.session).size === 0 && observed.shown.join() === observed.playlist.join() ? null : `还藏着：${[...hiddenDeleteKeys(system.session)]}`
            ),
        },
    },
    maxDepth: 12,
};

describe('bravais delete mode session (formal)', () => {
    it('keeps every property over all orders of enter, x, undo, redo, exit and write results', async () => {
        const result = await explore(model);
        expect(result.exhausted).toBe(true);
    });
});
