import { useEffect, useRef, type RefObject } from 'react';
import { usePonderStore } from '../stores/usePonderStore';
import { effectiveKeyCode } from '../utils/keyboardTargets';
import type { PonderTimelineControls } from '../components/ponder/usePonderTimeline';

// src/hooks/usePonderSessionKeys.ts
// 教程開著時的鍵盤：Esc 退出、←/→ 跳關鍵幀、[ ] 換場景、空格暫停。
//
// capture 階段接管，並且**吃掉所有不帶修飾鍵的按鍵**，不只是自己用到的那幾個。
//
// 原本只攔自己處理的鍵，理由是「底下那些全域性熱鍵會因為教程層掛了
// data-folia-keyboard-window 而自動讓路」。這個前提只對一部分成立：
// usePlaybackInteractionBridge 和 usePlayerPanelTabShortcut 確實查那個屬性，
// 但命令面板的裸鍵處理走的是 App 傳進去的 isBlocked prop，根本不讀 DOM。
// 於是教程開著時按 S，命令面板會在教程層底下開啟 —— e2e 抓到的就是這個。
//
// 全屏接管的教程層就該獨佔鍵盤。帶 ctrl/alt/meta 的放過，瀏覽器和開發者工具的
// 快捷鍵不受影響；Tab 也放過，鍵盤焦點仍然走得動。

type UsePonderSessionKeysParams = {
    isActive: boolean;
    sceneCount: number;
    controlsRef: RefObject<PonderTimelineControls | null>;
    /** 任意一次會話內按鍵。自動續播的讀條用它取消。 */
    onAnyKey?: () => void;
};

export const usePonderSessionKeys = ({ isActive, sceneCount, controlsRef, onAnyKey }: UsePonderSessionKeysParams) => {
    // 走 ref 而不是進依賴陣列：回撥每次渲染都是新函式，進去會讓這個監聽反覆解綁重綁。
    const onAnyKeyRef = useRef(onAnyKey);
    onAnyKeyRef.current = onAnyKey;

    useEffect(() => {
        if (!isActive || typeof window === 'undefined') {
            return;
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            // 瀏覽器/系統級組合鍵放過，Tab 放過：接管鍵盤不等於把無障礙焦點也鎖死。
            if (event.ctrlKey || event.altKey || event.metaKey || effectiveKeyCode(event) === 'Tab') {
                return;
            }

            // 「按了鍵」這件事要在分發之前先報出去。自動續播的讀條靠它取消，而下面
            // 認不出的鍵會被 stopImmediatePropagation 吃掉 —— 在外面再掛一個監聽是收不到的。
            onAnyKeyRef.current?.();

            const controls = controlsRef.current;
            const store = usePonderStore.getState();

            switch (effectiveKeyCode(event)) {
                case 'Escape':
                    store.closePonder();
                    break;
                case 'ArrowLeft':
                    if (controls) {
                        controls.seekPrevKeyframe();
                        store.setPaused(true);
                    }
                    break;
                case 'ArrowRight':
                    if (controls) {
                        controls.seekNextKeyframe();
                        store.setPaused(true);
                    }
                    break;
                case 'BracketLeft':
                    store.stepScene(-1, sceneCount);
                    break;
                case 'BracketRight':
                    store.stepScene(1, sceneCount);
                    break;
                case 'Space':
                    if (controls) {
                        store.setPaused(controls.toggle());
                    }
                    break;
                default:
                    // 自己不認的鍵也要吃掉，別讓它落到教程層底下的應用上。
                    // 不 preventDefault：這裡沒有任何要抑制的瀏覽器預設行為。
                    event.stopImmediatePropagation();
                    return;
            }

            event.preventDefault();
            event.stopImmediatePropagation();
        };

        window.addEventListener('keydown', handleKeyDown, { capture: true });
        return () => window.removeEventListener('keydown', handleKeyDown, { capture: true });
    }, [isActive, sceneCount, controlsRef]);
};

export default usePonderSessionKeys;
