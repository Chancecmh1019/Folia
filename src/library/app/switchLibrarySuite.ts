import type { LibrarySuiteId } from '../core/suite/suite.contract';
import { flushLibrarySession } from '../core/shared/useLibraryBrowseSessionStore';
import { useLibrarySuiteStore } from '../core/suite/useLibrarySuiteStore';
import { hasLibrarySuite, listLibrarySuites, resolveActiveLibrarySuiteId } from '../registry';

// src/library/app/switchLibrarySuite.ts
// 切換集合瀏覽用的 UI suite：先讓當前 suite 把焦點寫回瀏覽會話，再讓各 suite 丟掉還沒用掉的轉場計劃
// （網格的移形換影計劃是給它的入場準備的，經 entry 的 transitions.reset 清掉，這裡不再直接 import 網格），
// 最後切換。浮層和行為探針都走這一條，測到的就是使用者點到的。id 不在 registry 裡（或這個建置裡不可用）時什麼都不做。
// B0 起切換即「使用者選擇」：store 把它寫進儲存。比較的是**實際生效**的 suite——store 裡存的可能是這個建置裡沒有的
// 初始選擇（例如 bravais 合入之前），那時生效的是網格；再選網格畫面不變，也不算一次選擇，什麼都不做。

export const switchLibrarySuite = (sessionKey: string, suiteId: LibrarySuiteId): void => {
    if (!hasLibrarySuite(suiteId) || resolveActiveLibrarySuiteId(useLibrarySuiteStore.getState().suite) === suiteId) return;
    flushLibrarySession(sessionKey);
    for (const suite of listLibrarySuites()) {
        suite.transitions?.reset?.();
    }
    useLibrarySuiteStore.getState().setSuite(suiteId);
};
