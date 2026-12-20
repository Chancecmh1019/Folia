import { Trash2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { usePlayerChromeSettingsStore } from '../../../stores/usePlayerChromeSettingsStore';
import { resolvePlayerControlSlot, type PlayerControlSlotActionId } from '../../floating-player/playerControlSlotActions';
import { useLatticePlaybackActions } from './LatticePlaybackProvider';

// src/components/app/lattice/LatticeExtraControls.tsx
// Transport and the main bar's configured slots share their handlers, icons and availability.
// 私人 FM 裡（電臺牆）：打亂和佇列兩格本來就用不了，不畫；末尾加一顆「不喜歡」。
/** 私人 FM 裡沒有意義的槽位：佇列由電臺續上，不能打亂、不能編輯。 */
const FM_IDLE_SLOTS: ReadonlySet<PlayerControlSlotActionId> = new Set(['shuffle', 'queue']);

export default function LatticeExtraControls({ disabled }: { disabled: boolean }) {
    const { t } = useTranslation();
    const context = useLatticePlaybackActions();
    const primary = usePlayerChromeSettingsStore(state => state.playerControlSlotPrimary);
    const secondary = usePlayerChromeSettingsStore(state => state.playerControlSlotSecondary);
    const slots = context.isFmMode ? [primary, secondary].filter(slot => !FM_IDLE_SLOTS.has(slot)) : [primary, secondary];
    const actions: PlayerControlSlotActionId[] = ['prev', ...slots, 'next'];
    return <div className="lattice-chrome-actions">
        {actions.map((action, index) => {
            const slot = resolvePlayerControlSlot(action, context);
            const Icon = slot.icon;
            return <button key={index} type="button" data-action={action} className={slot.active ? 'is-active' : ''}
                disabled={disabled || slot.disabled} onClick={event => slot.onActivate(event.currentTarget.getBoundingClientRect())}
                aria-label={t(slot.labelKey)} title={t(slot.labelKey)}
                aria-pressed={action === 'loop' || action === 'like' ? slot.active : undefined}>
                <Icon size={20} fill={slot.filled ? 'currentColor' : 'none'} />
            </button>;
        })}
        {context.isFmMode && (
            <button type="button" data-action="dislike" disabled={disabled || !context.canDislike}
                onClick={context.onDislike} aria-label={t('ui.trashDislike')} title={t('ui.trashDislike')}>
                <Trash2 size={20} />
            </button>
        )}
    </div>;
}
