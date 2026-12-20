import { memo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { WallToolsDockContext, WallToolsSurface, type WallToolsButtonProps, type WallToolsDockRegistry } from './WallToolsButton';
import { WallToolsHostContext, type WallToolsHost } from './wallToolsHost';

// src/components/wall/WallToolsDock.tsx
// 牆面右下角工具按鈕的 dock（翻牌交接，設計稿 §7「進入佇列」）：App 用 WallToolsDockHost 包住首頁層與 Lattice 兩個掛載點，
// 兩面牆的 WallToolsButton 不再各畫各的，而是把 props 認領進這裡，dock 只畫「最後認領的那一份」。進 Lattice 時 Lattice
// 後掛上、後認領，按鈕換成 Lattice 的條目；回資料庫牆時資料庫牆後掛上、後認領。兩面牆同時掛著的那一段裡按鈕始終是同一個
// DOM 節點、同一個位置，不重建、不閃。沒人認領時淡出（0.25s，與首頁層的淡出同長）；第一次出現不淡入。
// dock 自己在首頁層與 Lattice 之上（同為 z-10，DOM 順序在後），不接指標，只有按鈕本身接。
// host（wallToolsHost）由 App 交進來，在這裡包成 Provider：dock 畫的面板與兩面牆自己都能讀到同一份宿主動作。

type DockClaims = {
    registry: WallToolsDockRegistry;
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => WallToolsButtonProps | null;
};

/** 認領表：按認領的先後排，最後認領的在最上面；撤回後再認領算新的一次（排到最後）。 */
const createDockClaims = (): DockClaims => {
    const claims = new Map<string, WallToolsButtonProps>();
    const listeners = new Set<() => void>();
    let top: WallToolsButtonProps | null = null;
    const refresh = () => {
        let next: WallToolsButtonProps | null = null;
        for (const props of claims.values()) next = props;
        if (next === top) return;
        top = next;
        for (const listener of listeners) listener();
    };
    return {
        registry: {
            claim: (id, props) => {
                claims.set(id, props);
                refresh();
            },
            release: id => {
                if (!claims.delete(id)) return;
                refresh();
            },
        },
        subscribe: listener => {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
        getSnapshot: () => top,
    };
};

// memo：WallToolsDockHost 隨 App 每次渲染都拿到新的 children，dock 自己的 props 只有身份穩定的 claims（useState），
// 不 memo 的話 App 每渲染一次，面板與佇列浮島就跟著重渲染一次；它們要的變化經 claims 的訂閱與各自的 store 訂閱進來。
const WallToolsDock = memo(function WallToolsDock({ claims }: { claims: DockClaims }) {
    const props = useSyncExternalStore(claims.subscribe, claims.getSnapshot, claims.getSnapshot);
    return (
        <div className="wall-tools-dock absolute inset-0 z-10 pointer-events-none" data-wall-tools-dock="">
            <AnimatePresence initial={false}>
                {props && (
                    <motion.div
                        key="wall-tools"
                        className="absolute inset-0"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.25, ease: 'easeInOut' }}
                    >
                        <WallToolsSurface {...props} />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
});

/** 包住要共用一顆工具按鈕的牆（首頁層與 Lattice），dock 畫在它們後面。host 應當身份穩定（App 的 useAppWallToolsHost）。 */
export default function WallToolsDockHost({ host, children }: { host: WallToolsHost | null; children: ReactNode }) {
    const [claims] = useState(createDockClaims);
    return (
        <WallToolsHostContext.Provider value={host}>
            <WallToolsDockContext.Provider value={claims.registry}>
                {children}
                <WallToolsDock claims={claims} />
            </WallToolsDockContext.Provider>
        </WallToolsHostContext.Provider>
    );
}
