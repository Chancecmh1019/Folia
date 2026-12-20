import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { Settings2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { capsuleGlassClass, capsuleGlassStyle } from './capsuleGlass';
import { PLAYER_CONTROL_SLOT_OPTIONS, type PlayerControlSlotActionId } from './playerControlSlotActions';

// src/components/floating-player/PlayerControlSlotPicker.tsx
// 在槽位正上方原地換按鈕的小浮層：右鍵（觸屏長按）槽位開啟，選一個就換上，底部一行通往設定頁。

const PICKER_WIDTH_PX = 296;
const VIEWPORT_MARGIN_PX = 8;
const ANCHOR_GAP_PX = 12;

export type { PlayerControlSlotSide } from '../../types/playerControlSlots';
import type { PlayerControlSlotSide } from '../../types/playerControlSlots';

interface PlayerControlSlotPickerProps {
    /** 開啟那一刻量到的槽位按鈕位置；膠囊在浮層開啟期間保持展開，位置不會再變。 */
    anchorRect: DOMRect;
    side: PlayerControlSlotSide;
    current: PlayerControlSlotActionId;
    /** 另一個槽位放著的動作：選它等於兩個槽位互換。 */
    other: PlayerControlSlotActionId;
    onSelect: (actionId: PlayerControlSlotActionId) => void;
    onOpenSettings: () => void;
    onClose: () => void;
    isDaylight?: boolean;
}

const PlayerControlSlotPicker: React.FC<PlayerControlSlotPickerProps> = ({
    anchorRect,
    side,
    current,
    other,
    onSelect,
    onOpenSettings,
    onClose,
    isDaylight = false,
}) => {
    const { t } = useTranslation();
    const panelRef = useRef<HTMLDivElement | null>(null);
    const currentOptionRef = useRef<HTMLButtonElement | null>(null);

    useEffect(() => {
        currentOptionRef.current?.focus({ preventScroll: true });
    }, []);

    // 點浮層以外、按 Esc、視窗尺寸變了都收起：位置是開啟時量的，尺寸一變就對不上了。
    useEffect(() => {
        const onPointerDown = (event: PointerEvent) => {
            if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
                onClose();
            }
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                onClose();
            }
        };
        window.addEventListener('pointerdown', onPointerDown, true);
        window.addEventListener('keydown', onKeyDown, true);
        window.addEventListener('resize', onClose);
        return () => {
            window.removeEventListener('pointerdown', onPointerDown, true);
            window.removeEventListener('keydown', onKeyDown, true);
            window.removeEventListener('resize', onClose);
        };
    }, [onClose]);

    const viewportWidth = typeof window === 'undefined' ? PICKER_WIDTH_PX : window.innerWidth;
    const viewportHeight = typeof window === 'undefined' ? 0 : window.innerHeight;
    const width = Math.min(PICKER_WIDTH_PX, viewportWidth - VIEWPORT_MARGIN_PX * 2);
    const left = Math.min(
        Math.max(anchorRect.left + anchorRect.width / 2 - width / 2, VIEWPORT_MARGIN_PX),
        viewportWidth - width - VIEWPORT_MARGIN_PX,
    );
    const bottom = viewportHeight - anchorRect.top + ANCHOR_GAP_PX;

    // 墨色自己定，不跟著 --text-primary 走：浮層是 portal 到 body 的，body 那一層拿到的
    // 是歌曲主題色（深色封面取出來的白），而底色按 isDaylight 是白玻璃——淺色模式下就成了白字白底。
    const ink = isDaylight ? '#18181b' : '#f4f4f5';

    if (typeof document === 'undefined') {
        return null;
    }

    return createPortal(
        <motion.div
            ref={panelRef}
            role="dialog"
            aria-label={t(side === 'primary' ? 'options.playerControlSlotPrimary' : 'options.playerControlSlotSecondary')}
            data-testid="player-control-slot-picker"
            className={`fixed z-[140] rounded-3xl p-2 ${capsuleGlassClass(isDaylight)}`}
            // 和進度條膠囊同一層玻璃，邊沿是播放頁面板那條 1px 線。
            style={{ left, bottom, width, ...capsuleGlassStyle(isDaylight), color: ink }}
            initial={{ opacity: 0, y: 8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            // 浮層是 portal，React 事件仍沿元件樹往上冒泡；攔在這裡，宿主外層的點選處理就碰不到浮層裡的點按。
            onClick={event => event.stopPropagation()}
            onPointerDown={event => event.stopPropagation()}
            onContextMenu={event => event.preventDefault()}
        >
            <div className="px-2 pb-1.5 pt-1 text-[11px] font-medium opacity-55">
                {t(side === 'primary' ? 'options.playerControlSlotPrimary' : 'options.playerControlSlotSecondary')}
            </div>
            <div className="grid grid-cols-4 gap-1">
                {PLAYER_CONTROL_SLOT_OPTIONS.map(option => {
                    const Icon = option.icon;
                    const label = t(option.labelKey);
                    const isCurrent = option.id === current;
                    const isOther = option.id === other;
                    return (
                        <button
                            key={option.id}
                            ref={isCurrent ? currentOptionRef : undefined}
                            type="button"
                            data-slot-option={option.id}
                            aria-pressed={isCurrent}
                            title={isOther ? t('player.slotPickerSwapHint', { action: label }) : label}
                            onClick={() => onSelect(option.id)}
                            className={`flex min-w-0 flex-col items-center gap-1 rounded-2xl px-1 py-2 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-current/40 ${
                                isCurrent ? 'bg-current/12' : 'hover:bg-current/8'
                            }`}
                        >
                            <Icon size={18} className={isCurrent ? '' : 'opacity-70'} />
                            <span className={`line-clamp-2 w-full break-words text-center text-[10.5px] leading-tight ${isCurrent ? 'font-semibold' : 'opacity-65'}`}>
                                {label}
                            </span>
                            {isOther && (
                                <span className="text-[9px] leading-none opacity-45">{t('player.slotPickerInOtherSlot')}</span>
                            )}
                        </button>
                    );
                })}
            </div>
            <button
                type="button"
                onClick={onOpenSettings}
                className="mt-1 flex w-full items-center gap-2 rounded-2xl px-3 py-2 text-left text-xs opacity-60 transition-opacity hover:bg-current/8 hover:opacity-100"
            >
                <Settings2 size={14} />
                <span>{t('player.slotPickerMoreSettings')}</span>
            </button>
        </motion.div>,
        document.body,
    );
};

export default PlayerControlSlotPicker;
