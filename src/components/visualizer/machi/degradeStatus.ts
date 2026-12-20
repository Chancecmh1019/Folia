// src/components/visualizer/machi/degradeStatus.ts
// 自動降級現在壓下去了幾格：執行時降一格（或改了畫質歸零）時報上來、拆掉時撤掉，設定面板在「自動降級」那一行寫出來，
// 用的人能看出畫面為什麼比選的低。預覽（樣式窗口裡的那張）不降級，也不報；幾個執行時同時在時取壓得最多的那個。

const degraded = new Map<object, number>();
const listeners = new Set<() => void>();

const notify = () => listeners.forEach(listener => listener());

export const reportMachiDegrade = (owner: object, steps: number) => {
    if (degraded.get(owner) === steps) return;
    degraded.set(owner, steps);
    notify();
};

export const withdrawMachiDegrade = (owner: object) => {
    if (degraded.delete(owner)) notify();
};

export const subscribeMachiDegrade = (listener: () => void) => {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
};

export const getMachiDegrade = (): number => {
    let most = 0;
    degraded.forEach(steps => { most = Math.max(most, steps); });
    return most;
};
