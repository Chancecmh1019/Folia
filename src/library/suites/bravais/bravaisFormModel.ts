import type { LibraryMutationResult } from '../../core/collection/mutations/mutations.contract';

// src/library/suites/bravais/bravaisFormModel.ts
// 縫的表單態（設計稿 §10.1「表單態」、§10.2 rename / delete-collection / add-to-playlist / create-playlist，
// 以及每日推薦的風格選擇 #938）的狀態機，純規則。
// 表單態不是導航：不寫 history，Esc 先撤銷它。改名沒改成就停在表單態（與網格留在編輯模式一致）；刪除確認失敗也留著
// 並顯示原因；加入歌單的選擇態裡「新建歌單…」在同一個表單裡展開輸入框，Esc 先收起輸入框、再撤銷整個表單。
// busy（同一動作還在進行）不改變狀態、不提示。

/** 加入歌單作用在哪：聚焦卡上的那一首，或整個集合（與網格資訊面板的「加入歌單」一致）。 */
export type BravaisPlaylistScope = { kind: 'entry'; entryKey: string } | { kind: 'collection' };

export type BravaisFormState =
    | { kind: 'rename'; initial: string; error: string | null }
    | { kind: 'confirm-delete'; error: string | null }
    | { kind: 'pick-playlist'; scope: BravaisPlaylistScope; creating: boolean; error: string | null }
    /** 每日推薦的風格選擇：選到一半的風格由表單檢視自己記著，確認時才交出來。 */
    | { kind: 'pick-daily-style'; error: string | null };

export type BravaisFormEvent =
    | { type: 'open-rename'; initial: string }
    | { type: 'open-delete' }
    | { type: 'open-pick'; scope: BravaisPlaylistScope }
    | { type: 'open-daily-style' }
    | { type: 'start-create' }
    | { type: 'cancel' }
    /** 提交的結果回來了；errorText 是 surface 翻譯好的失敗文案（busy 時忽略）。 */
    | { type: 'result'; result: LibraryMutationResult; errorText?: string };

export const reduceBravaisForm = (state: BravaisFormState | null, event: BravaisFormEvent): BravaisFormState | null => {
    switch (event.type) {
        case 'open-rename': return { kind: 'rename', initial: event.initial, error: null };
        case 'open-delete': return { kind: 'confirm-delete', error: null };
        case 'open-pick': return { kind: 'pick-playlist', scope: event.scope, creating: false, error: null };
        case 'open-daily-style': return { kind: 'pick-daily-style', error: null };
        case 'start-create':
            return state?.kind === 'pick-playlist' ? { ...state, creating: true, error: null } : state;
        case 'cancel':
            if (state?.kind === 'pick-playlist' && state.creating) return { ...state, creating: false, error: null };
            return null;
        case 'result': {
            if (!state) return null;
            if (event.result.ok) return null;
            if (event.result.reason === 'busy') return state;
            return { ...state, error: event.errorText ?? event.result.message ?? null };
        }
        default: return state;
    }
};

/** Esc 階梯裡表單態的那一級：有表單就先撤銷它（選擇態裡展開的新建輸入框先收起）。 */
export const hasOpenForm = (state: BravaisFormState | null) => state !== null;
