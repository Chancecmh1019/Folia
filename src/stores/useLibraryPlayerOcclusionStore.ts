import { create } from 'zustand';

// src/stores/useLibraryPlayerOcclusionStore.ts
// 資料庫的常駐舞臺（stage）此刻是否完全蓋住了播放頁（B6b）。stage 經契約的 reportPlayerOcclusion 報告，宿主的掛載位
// （library/app/LibrarySuiteStageSlot）代為寫入；App 只讀 selectLibraryOccludesPlayer 決定要不要解除安裝 visualizer，
// 不認識任何 suite，也不讀 suite 自己的偏好。
//
// 復位不靠 stage 自覺：掛載位每掛一個 stage 就登記一個持有者（owner），解除安裝、換 suite 時登出。生效值要求「報告來自
// 當前登記的持有者」，所以 stage 解除安裝後晚到的報告、換 suite 前舊 stage 的報告都不算數；沒有 stage（grid / TUI）時
// 沒有持有者，永遠是 false。報告與登記的先後不限（子元件的 effect 先於掛載位的 effect 執行）。
//
// 同一個持有者還報告「透出的畫面怎麼畫」（backdrop：歌詞文字、模糊；bravais 的「牆後的畫面」設定，設計稿 §11）。
// App 只在首頁顯示著時按它給 visualizer 開啟文字 / 加模糊，播放頁不受影響；生效規則與遮擋相同（只認當前持有者，
// 解除安裝、換 suite 復位為 NO_LIBRARY_PLAYER_BACKDROP）。

/** 一次 stage 掛載的身份。掛載位每次掛載（含換 suite）新建一個，只比較引用。 */
export type LibraryPlayerOcclusionOwner = { readonly suiteId: string };

/** 透出的播放頁畫面：畫不畫歌詞文字、加不加模糊。只有畫面有透光處時 stage 才會報 true。 */
export type LibraryPlayerBackdrop = { readonly lyrics: boolean; readonly blur: boolean };

export const NO_LIBRARY_PLAYER_BACKDROP: LibraryPlayerBackdrop = Object.freeze({ lyrics: false, blur: false });

type LibraryPlayerOcclusionState = {
    /** 當前登記著的 stage；null = 沒有 stage 掛著。 */
    mountedOwner: LibraryPlayerOcclusionOwner | null;
    /** 最近一次報告來自誰、報的是什麼。只有 reportOwner === mountedOwner 時才生效。 */
    reportOwner: LibraryPlayerOcclusionOwner | null;
    reportedOccludes: boolean;
    /** 最近一次 backdrop 報告來自誰、報的是什麼。只有 backdropOwner === mountedOwner 時才生效。 */
    backdropOwner: LibraryPlayerOcclusionOwner | null;
    reportedBackdrop: LibraryPlayerBackdrop;
    /** 掛載位登記 stage（頂替之前的持有者）。 */
    mount: (owner: LibraryPlayerOcclusionOwner) => void;
    /** 掛載位登出：只有仍是當前持有者時才清空，舊例項晚一步登出不會清掉新例項。 */
    release: (owner: LibraryPlayerOcclusionOwner) => void;
    /** stage 的報告（經掛載位轉交）。值不變時不寫 store；當前持有者報過之後，其他持有者的報告被忽略。 */
    report: (owner: LibraryPlayerOcclusionOwner, occludes: boolean) => void;
    /** stage 的 backdrop 報告（經掛載位轉交）。規則同 report：值不變不寫，當前持有者報過後別人的報告被忽略。 */
    reportBackdrop: (owner: LibraryPlayerOcclusionOwner, backdrop: LibraryPlayerBackdrop) => void;
};

export const useLibraryPlayerOcclusionStore = create<LibraryPlayerOcclusionState>((set, get) => ({
    mountedOwner: null,
    reportOwner: null,
    reportedOccludes: false,
    backdropOwner: null,
    reportedBackdrop: NO_LIBRARY_PLAYER_BACKDROP,
    mount: (owner) => {
        if (get().mountedOwner === owner) return;
        set({ mountedOwner: owner });
    },
    release: (owner) => {
        const state = get();
        if (state.mountedOwner !== owner) return;
        set({
            mountedOwner: null,
            ...(state.reportOwner === owner ? { reportOwner: null, reportedOccludes: false } : {}),
            ...(state.backdropOwner === owner ? { backdropOwner: null, reportedBackdrop: NO_LIBRARY_PLAYER_BACKDROP } : {}),
        });
    },
    report: (owner, occludes) => {
        const state = get();
        if (state.reportOwner === owner && state.reportedOccludes === occludes) return;
        // 當前持有者已經報過時，別人（已解除安裝的舊 stage 晚到的報告）不能頂掉它。
        if (state.reportOwner !== null && state.reportOwner !== owner && state.reportOwner === state.mountedOwner) return;
        set({ reportOwner: owner, reportedOccludes: occludes });
    },
    reportBackdrop: (owner, backdrop) => {
        const state = get();
        const next = backdrop.lyrics || backdrop.blur
            ? { lyrics: Boolean(backdrop.lyrics), blur: Boolean(backdrop.blur) }
            : NO_LIBRARY_PLAYER_BACKDROP;
        if (state.backdropOwner === owner
            && state.reportedBackdrop.lyrics === next.lyrics
            && state.reportedBackdrop.blur === next.blur) return;
        if (state.backdropOwner !== null && state.backdropOwner !== owner && state.backdropOwner === state.mountedOwner) return;
        set({ backdropOwner: owner, reportedBackdrop: next });
    },
}));

/** 生效值：當前掛著的 stage 報告自己完全遮擋播放頁。 */
export const selectLibraryOccludesPlayer = (state: LibraryPlayerOcclusionState) => (
    state.mountedOwner !== null
    && state.reportOwner === state.mountedOwner
    && state.reportedOccludes
);

/** 生效的 backdrop：當前掛著的 stage 報的那一份；沒有 stage、報告不是它的時為 NO_LIBRARY_PLAYER_BACKDROP（引用穩定）。 */
export const selectLibraryPlayerBackdrop = (state: LibraryPlayerOcclusionState): LibraryPlayerBackdrop => (
    state.mountedOwner !== null && state.backdropOwner === state.mountedOwner
        ? state.reportedBackdrop
        : NO_LIBRARY_PLAYER_BACKDROP
);
