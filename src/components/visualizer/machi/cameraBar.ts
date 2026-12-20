// src/components/visualizer/machi/cameraBar.ts
// 町景的取景控制條開著沒有：控制面板裡的攝影機按鈕和命令面板開啟它，播放頁上的町景畫面（VisualizerMachi，預覽裡不算）
// 照著顯示。離開播放頁、播放頁的町景畫面拆掉時（換了別的歌詞樣式）收起來，下次回來不會自己冒出來。

let open = false;
const listeners = new Set<() => void>();

const setOpen = (next: boolean) => {
    if (open === next) return;
    open = next;
    listeners.forEach(listener => listener());
};

export const openMachiCameraBar = () => setOpen(true);

export const closeMachiCameraBar = () => setOpen(false);

export const toggleMachiCameraBar = () => setOpen(!open);

export const isMachiCameraBarOpen = () => open;

export const subscribeMachiCameraBar = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};
