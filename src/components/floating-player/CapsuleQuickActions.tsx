import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Command } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { capsuleGlassClass, capsuleGlassStyle } from './capsuleGlass';
import { openCommandPalette } from '../../stores/useAppViewStore';
import { usePlayerChromeSettingsStore } from '../../stores/usePlayerChromeSettingsStore';
import { resolveCapsuleQuickActions } from './capsuleQuickActionSelection';
import {
    resolvePlayerControlSlot,
    type PlayerControlSlotActionId,
    type PlayerControlSlotContext,
} from './playerControlSlotActions';

// src/components/floating-player/CapsuleQuickActions.tsx
// 膠囊上方浮出的一排控制元件（浮島）：指標在膠囊上停一會兒才出現。放哪幾個、什麼順序是使用者在設定裡擺的
// （和右側兩個槽位共用一個控制元件池），此刻畫哪幾個見 capsuleQuickActionSelection。
// 最右邊固定一個開啟命令面板的按鈕，不受名單和上限影響。
// 手指沒有懸停：播放頁上點開膠囊、或者暫停時，由 FloatingPlayerControls 直接浮出 4 秒。

/** 膠囊懸停展開後再停這麼久才浮出：路過的指標不該每次都帶出一排按鈕。 */
const DWELL_MS = 250;

/**
 * 指標在膠囊上停夠了沒有。只看懸停：暫停時膠囊自己展開不算停留。
 * 只在懸停狀態翻轉時起停一個定時器，不進任何高頻路徑。
 */
export const useCapsuleQuickActionsDwell = (isHovered: boolean) => {
    const [hasDwelled, setHasDwelled] = useState(false);
    useEffect(() => {
        if (!isHovered) {
            setHasDwelled(false);
            return;
        }
        const timer = window.setTimeout(() => setHasDwelled(true), DWELL_MS);
        return () => window.clearTimeout(timer);
    }, [isHovered]);
    return isHovered && hasDwelled;
};

interface CapsuleQuickActionsProps {
    slotPrimary: PlayerControlSlotActionId;
    slotSecondary: PlayerControlSlotActionId;
    context: PlayerControlSlotContext;
    isDaylight?: boolean;
    /** 手指點開的：按鈕放大到手指點得準的 44px，音量不上（見 capsuleQuickActionSelection）。 */
    touch?: boolean;
    /** 緊湊檔（progress-bar v3）：畫成展開膠囊裡的一行，不浮在膠囊外面；命令面板那一格推到最右。 */
    inline?: boolean;
    /** 最多幾條（不算命令面板那一格）；窄膠囊裡放不下預設那麼多時由呼叫方給。 */
    limit?: number;
}

const CapsuleQuickActions: React.FC<CapsuleQuickActionsProps> = ({
    slotPrimary,
    slotSecondary,
    context,
    isDaylight = false,
    touch = false,
    inline = false,
    limit,
}) => {
    const { t } = useTranslation();
    const island = usePlayerChromeSettingsStore(state => state.playerCapsuleIsland);
    // 不可用的在截斷之前就去掉：灰掉的按鈕佔著位置，還會把能用的擠出這一排。
    const actions = useMemo(() => resolveCapsuleQuickActions({
        island,
        slots: [slotPrimary, slotSecondary],
        isAvailable: id => !resolvePlayerControlSlot(id, context).disabled,
        touch,
        limit,
    }).map(id => ({ id, ...resolvePlayerControlSlot(id, context) })), [context, island, slotPrimary, slotSecondary, touch, limit]);
    const buttonPadding = touch ? 'p-3' : 'p-2';
    const iconSize = touch ? 20 : 16;

    return (
        <motion.div
            // 下邊距畫在自己身上而不是外層：指標從膠囊往上挪到這排按鈕時一直在懸停區裡，膠囊不會中途收起。
            // 緊湊檔（inline）裡這一排是展開膠囊裡的一行，沒有自己的玻璃，也不用墊下邊距。
            className={inline ? 'pointer-events-auto w-full' : 'pointer-events-auto pb-3'}
            data-testid="capsule-quick-actions"
            // 緊湊檔的這一行由外面那層的 compact-reveal 淡入，這裡不再疊一層。
            initial={inline ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={inline ? undefined : { opacity: 0, y: 6 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            onClick={event => event.stopPropagation()}
        >
            <div
                role="group"
                aria-label={t('player.capsuleQuickActions')}
                className={inline
                    ? 'flex w-full items-center gap-0.5'
                    : `flex items-center gap-0.5 rounded-full p-1 ${capsuleGlassClass(isDaylight)}`}
                // 和進度條膠囊同一層玻璃。
                style={inline ? { color: 'var(--text-primary)' } : capsuleGlassStyle(isDaylight)}
            >
                {/* 緊湊檔的這一行把命令在整行裡勻開，不擠在左邊；命令面板那一格連同分隔線留在最右，和最下一行的掛件位上下對齊。 */}
                <div className={inline ? 'flex min-w-0 flex-1 items-center justify-between' : 'contents'}>
                    {actions.map(button => {
                        const Icon = button.icon;
                        const title = t(button.labelKey);
                        return (
                            <button
                                key={button.id}
                                type="button"
                                data-capsule-action={button.id}
                                onClick={event => button.onActivate(event.currentTarget.getBoundingClientRect())}
                                className={`rounded-full ${buttonPadding} transition-colors ${
                                    button.active ? 'bg-current/12' : 'opacity-70 hover:bg-current/10 hover:opacity-100'
                                }`}
                                title={title}
                                aria-label={title}
                            >
                                <Icon size={iconSize} fill={button.filled ? 'currentColor' : 'none'} />
                            </button>
                        );
                    })}
                </div>
                {actions.length > 0 && (
                    <span aria-hidden="true" className={`h-4 w-px shrink-0 bg-current opacity-15 ${inline ? 'mx-2' : 'mx-0.5'}`} />
                )}
                {/* 固定在最右：不管上面挑出了幾條，總有一條路通到完整的命令面板，從進度條原地長出來。 */}
                <button
                    type="button"
                    data-capsule-action="open-command-palette"
                    onClick={() => openCommandPalette()}
                    className={`rounded-full ${buttonPadding} opacity-70 transition-colors hover:bg-current/10 hover:opacity-100`}
                    title={t('help.openCommandPalette')}
                    aria-label={t('help.openCommandPalette')}
                >
                    <Command size={iconSize} />
                </button>
            </div>
        </motion.div>
    );
};

export default CapsuleQuickActions;
