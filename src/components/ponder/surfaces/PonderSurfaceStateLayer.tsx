import React from 'react';

// src/components/ponder/surfaces/PonderSurfaceStateLayer.tsx

/** 基礎結構層在登記表裡的名字。時間線用它找到「操作之前的那一屏」。 */
export const PONDER_SURFACE_BASE_STATE = 'base';

export type PonderSurfaceStateOptions = {
    /**
     * 這一層蓋上來的時候，底下哪一層該退場。
     *
     * `false`（預設）是純疊加：工具面板、命令面板、半透明遮罩下的展開海報都屬於這一類，
     * 底下那屏要留著，否則就丟掉了「它蓋在頁面上」這個事實。
     * `true` 是整屏替換：重畫一遍海報牆的結果層如果只是淡入，螢幕上就同時存在兩面牆、
     * 還差著一點位移，看起來正是「骨架和真實元素錯位」。
     * 給一個層名則是隻替換那一層 —— 換源只換軌道上的卡，頁頭和來源動作要留在原處，
     * 用一塊不透明的底去蓋會連它們一起埋掉，還得去湊頁面底色。
     */
    replaces?: boolean | string;
};

export type PonderSurfaceStateRegistrar = (
    state: string,
    node: HTMLElement | null,
    options?: PonderSurfaceStateOptions,
) => void;

type PonderSurfaceStateLayerProps = PonderSurfaceStateOptions & {
    state: string;
    registerStateNode?: PonderSurfaceStateRegistrar;
    children: React.ReactNode;
    className?: string;
    /** 操作之前就在螢幕上的層（基礎結構、可被單獨替換的子層）。 */
    visible?: boolean;
};

/** Pre-renders one operation result so the anime timeline can reveal it without React updates. */
const PonderSurfaceStateLayer: React.FC<PonderSurfaceStateLayerProps> = ({
    state,
    registerStateNode,
    children,
    className = '',
    replaces,
    visible,
}) => (
    <div
        ref={node => registerStateNode?.(state, node, { replaces })}
        data-ponder-surface-state={state}
        className={`absolute inset-0 ${visible ? '' : 'opacity-0'} ${className}`}
        style={{ transformOrigin: 'center' }}
    >
        {children}
    </div>
);

/** 操作之前的那一屏。和結果層一樣登記進節點表，時間線才能在結果出現時把它淡出。 */
export const PonderSurfaceBase: React.FC<{
    registerStateNode?: PonderSurfaceStateRegistrar;
    children: React.ReactNode;
}> = ({ registerStateNode, children }) => (
    <PonderSurfaceStateLayer state={PONDER_SURFACE_BASE_STATE} registerStateNode={registerStateNode} visible>
        {children}
    </PonderSurfaceStateLayer>
);

export default PonderSurfaceStateLayer;
