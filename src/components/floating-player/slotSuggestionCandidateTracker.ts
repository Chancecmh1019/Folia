// src/components/floating-player/slotSuggestionCandidateTracker.ts
// 命令面板裡哪一次使用算「在面板裡常用」，以及什麼時候拿去問要不要放上進度條。
//
// 只有使用者自己開啟的面板會話裡執行的命令才算：面板外的按鈕（槽位、牆面工具浮島、設定頁入口）
// 借面板開啟的 surface、以及面板沒開時由快捷鍵直接執行的命令，使用者手邊已經有入口了，不該再提議。
// 候選攢到面板收起後才交出去：面板開著時膠囊在遮罩底下，提示出來也看不見。

/** 面板這一次是誰開啟的。 */
export type PaletteSessionSource = 'user' | 'external';

export const createSlotSuggestionCandidateTracker = () => {
    let session: PaletteSessionSource | null = null;
    let candidate: string | null = null;

    return {
        openSession: (source: PaletteSessionSource) => {
            session = source;
        },
        closeSession: () => {
            session = null;
        },
        /** 每次命令被記進最近和頻次時呼叫；只在使用者開啟的會話裡留作候選。 */
        recordUse: (commandId: string) => {
            if (session === 'user') {
                candidate = commandId;
            }
        },
        /** 面板收起後交出候選（只交一次）；面板還開著就先留著。 */
        takeCandidate: (isPaletteOpen: boolean): string | null => {
            if (isPaletteOpen || candidate === null) {
                return null;
            }
            const next = candidate;
            candidate = null;
            return next;
        },
    };
};

export type SlotSuggestionCandidateTracker = ReturnType<typeof createSlotSuggestionCandidateTracker>;
