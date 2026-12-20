import { useEffect } from 'react';
import { useAppViewStore } from '../../src/stores/useAppViewStore';
import { isTextEntryTarget } from '../../src/utils/keyboardTargets';

// dev/probes/paletteTypingStandIn.ts
// 元件探針裡沒有命令面板（useCommandPalette 掛在 App 上）。牆上打字的分發由它負責：註冊了自帶輸入位的過濾
// （CommandFilterHandle.ownInput，bravais 的縫）時，不帶修飾鍵的可列印字元 / 輸入法開頭交給 ownInput.takeKey。
// 這裡只照搬那一支（`:` 執行模式與可選的 `s` 不在探針裡），讓元件用例能在牆上直接打字；真實應用裡的那一支由
// e2e（test/ui/bravaisCollectionFilter.spec.ts）覆蓋。

export const usePaletteTypingStandIn = () => {
    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.ctrlKey || event.altKey || event.metaKey || isTextEntryTarget(event.target)) return;
            const ownInput = useAppViewStore.getState().commandFilter?.ownInput;
            if (!ownInput) return;
            if (event.key === 'Process' || event.key === 'Unidentified' || event.key.length === 1) ownInput.takeKey(event);
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, []);
};
