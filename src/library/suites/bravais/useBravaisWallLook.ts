import { useEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import type { LibraryPlayerBackdrop } from '../../core/suite/suite.contract';
import { useLibraryWallLookStore } from '../../../stores/useLibraryWallLookStore';
import type { LibraryWallSeamStyle } from '../../../utils/libraryWallSeamStyle';
import { backdropReportFor, occludesPlayerFor, type BravaisWallLook } from './bravaisLook';

// src/library/suites/bravais/useBravaisWallLook.ts
// stage 讀牆面偏好（app 層的 useLibraryWallLookStore，設定頁與命令面板寫它），並向宿主報告兩件事：
// - 遮擋：實色檔、且縫不是「始終透明」時完全蓋住播放頁報 true（宿主在首頁完全顯示後解除安裝 visualizer），其餘報 false
//   （有窗、縫是半透明 / 透明的）。2026-10-09 起透明的縫也算透光處：實色牆 + 透明縫時 visualizer 不能解除安裝。
// - 透出的畫面（backdrop）：歌詞文字、模糊兩個開關，只在牆或縫透著時才報 true（宿主只在首頁顯示著時按它調 visualizer）。
// 報告放在 effect 裡（提交併繪製之後），實色檔的牆面那時已經畫好；解除安裝時不用復位，宿主自動復位。

export type BravaisSeamLook = {
    /** 資訊條始終透明（設定）。 */
    seamClear: boolean;
    /** 實色模式的預設；透明開著時為 null（預設不生效）。 */
    seamStyle: LibraryWallSeamStyle | null;
    /** 報給宿主的模糊（有透出且開了模糊）：縫的透明材質據此用較淡的一檔。 */
    backdropBlur: boolean;
};

export const useBravaisWallLook = (
    reportPlayerOcclusion: (occludes: boolean) => void,
    reportPlayerBackdrop: (backdrop: LibraryPlayerBackdrop) => void,
): { wallLook: BravaisWallLook; seamLook: BravaisSeamLook } => {
    const { look, windowsPerBlock, seamClear, seamStyle, backdropLyrics, backdropBlur } = useLibraryWallLookStore(useShallow(state => ({
        look: state.look,
        windowsPerBlock: state.windowsPerBlock,
        seamClear: state.seamClear,
        seamStyle: state.seamStyle,
        backdropLyrics: state.backdropLyrics,
        backdropBlur: state.backdropBlur,
    })));
    const backdrop = backdropReportFor(look, seamClear, backdropLyrics, backdropBlur);

    useEffect(() => {
        reportPlayerOcclusion(occludesPlayerFor(look, seamClear));
    }, [look, reportPlayerOcclusion, seamClear]);
    useEffect(() => {
        reportPlayerBackdrop({ lyrics: backdrop.lyrics, blur: backdrop.blur });
    }, [backdrop.blur, backdrop.lyrics, reportPlayerBackdrop]);

    const wallLook = useMemo(() => ({ look, windowsPerBlock }), [look, windowsPerBlock]);
    const seamLook = useMemo<BravaisSeamLook>(() => ({
        seamClear,
        seamStyle: seamClear ? null : seamStyle,
        backdropBlur: backdrop.blur,
    }), [backdrop.blur, seamClear, seamStyle]);
    return { wallLook, seamLook };
};
