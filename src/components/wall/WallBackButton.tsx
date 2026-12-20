import { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import './WallBackButton.css';

// src/components/wall/WallBackButton.tsx
// 海報牆左上角的返回按鈕（.lattice-back：40px 圓、白 8%、模糊），Lattice 與 bravais 共用。
// Lattice 常駐顯示；bravais 用隱藏式（concealed）：平時不顯示，滑鼠進入左上角熱區或鍵盤聚焦時出現，
// 與播放頁 VisualizerShell 左上角那顆的顯隱方式相同（熱區同為 120px）。

/** 左上角熱區的邊長，與 VisualizerShell 的 PLAYER_CHROME_HOTSPOT_SIZE 相同。 */
export const WALL_BACK_HOTSPOT_PX = 120;

/**
 * 隱藏式按鈕的熱區判定：window 上聽滑鼠移動，只在「進 / 出熱區」翻轉時 setState（高頻回撥裡不做無謂更新）；
 * 滑鼠離開視窗時收起。觸屏不走這裡（CSS 在沒有懸停的裝置上常駐顯示）。
 */
const useCornerReveal = (enabled: boolean) => {
    const [revealed, setRevealed] = useState(false);
    useEffect(() => {
        if (!enabled) {
            setRevealed(false);
            return undefined;
        }
        const handleMove = (event: PointerEvent) => {
            if (event.pointerType === 'touch') return;
            const inside = event.clientX <= WALL_BACK_HOTSPOT_PX && event.clientY <= WALL_BACK_HOTSPOT_PX;
            setRevealed(current => (current === inside ? current : inside));
        };
        const handleLeave = (event: MouseEvent) => {
            if (!event.relatedTarget) setRevealed(false);
        };
        window.addEventListener('pointermove', handleMove, { passive: true });
        document.addEventListener('mouseout', handleLeave);
        return () => {
            window.removeEventListener('pointermove', handleMove);
            document.removeEventListener('mouseout', handleLeave);
        };
    }, [enabled]);
    return revealed;
};

type WallBackButtonProps = {
    /** 可訪問名與 title。 */
    label: string;
    onBack: () => void;
    /** 隱藏式（bravais）。預設常駐顯示（Lattice）。 */
    concealed?: boolean;
};

export default function WallBackButton({ label, onBack, concealed = false }: WallBackButtonProps) {
    const revealed = useCornerReveal(concealed);
    const className = concealed ? `lattice-back is-concealed${revealed ? ' is-revealed' : ''}` : 'lattice-back';
    return (
        <button type="button" className={className} onClick={onBack} aria-label={label} title={label}>
            <ChevronLeft size={20} />
        </button>
    );
}
