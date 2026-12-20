import React from 'react';
import { useTranslation } from 'react-i18next';
import type { ModSourceState } from '../../../../../mods/types';
import { Tooltip } from '../../kit';
import { useRowAria } from '../../kit/Row';

// src/components/modal/settings/pages/sources/SourceStateDots.tsx
// 「設定 → 音源」每一行同一個控制元件：三個點，從左到右是啟用、只用於匹配、停用，點哪個就切到哪個。選中的點變大：啟用是
// 實心的強調色，只用於匹配是強調色的空心圈，停用是實心的灰。左邊寫著現在的狀態。不能只用於匹配的音源，中間那個點
// 是灰的、點不了，懸停時（讀屏在它的描述裡）說為什麼：不能，或者它還沒在這臺機器上執行過、啟用一次才知道。灰的點仍能
// 用鍵盤停上去（aria-disabled，不是 disabled），好讓讀屏聽到原因。

const STATES: readonly ModSourceState[] = ['enabled', 'matching', 'disabled'];

const STATE_KEYS: Readonly<Record<ModSourceState, string>> = {
    enabled: 'sourcesSettings.stateEnabled',
    matching: 'sourcesSettings.stateMatching',
    disabled: 'sourcesSettings.stateDisabled',
};

// The chosen dot of each state; the others are small and faint.
const CHOSEN_DOT: Readonly<Record<ModSourceState, string>> = {
    enabled: 'h-3 w-3 bg-[var(--st-accent)]',
    matching: 'h-3 w-3 border-2 border-[var(--st-accent)]',
    disabled: 'h-3 w-3 bg-[var(--st-t2)]',
};

type SourceStateDotsProps = {
    value: ModSourceState;
    /** The middle dot can be chosen (sourceStates.canSourceMatchOnly, or it is used only for matching now). */
    canMatchOnly: boolean;
    /** Whether `canMatchOnly` is known; a "no" that is not known yet says so. */
    matchOnlyKnown: boolean;
    disabled?: boolean;
    onChange: (state: ModSourceState) => void;
};

export const SourceStateDots: React.FC<SourceStateDotsProps> = ({ value, canMatchOnly, matchOnlyKnown, disabled, onChange }) => {
    const { t } = useTranslation();
    const rowAria = useRowAria();
    return (
        <div className={`inline-flex items-center gap-2${disabled ? ' pointer-events-none opacity-40' : ''}`}>
            <span aria-hidden className="min-w-[5.5em] whitespace-nowrap text-right text-[13px] text-[color:var(--st-t2)]">{t(STATE_KEYS[value])}</span>
            <div role="group" {...rowAria} aria-disabled={disabled || undefined} className="inline-flex h-7 items-center rounded-full bg-[var(--st-fill)] px-0.5">
                {STATES.map((state) => {
                    const chosen = state === value;
                    const unavailable = state === 'matching' && !canMatchOnly && !chosen;
                    const label = t(STATE_KEYS[state]);
                    const reason = unavailable
                        ? t(matchOnlyKnown ? 'sourcesSettings.errors.source-cannot-match-only' : 'sourcesSettings.matchOnlyUnknown')
                        : null;
                    return (
                        <Tooltip key={state} text={reason ?? label}>
                            <button
                                type="button"
                                aria-pressed={chosen}
                                aria-label={label}
                                aria-disabled={unavailable || undefined}
                                aria-description={reason ?? undefined}
                                data-source-state={state}
                                disabled={disabled}
                                onClick={() => {
                                    if (!chosen && !unavailable) onChange(state);
                                }}
                                className={`st-t-fast group grid h-6 w-6 place-items-center rounded-full transition-colors ${unavailable ? 'cursor-not-allowed' : 'enabled:hover:bg-[var(--st-fill2)]'}`}
                            >
                                <span
                                    aria-hidden
                                    className={`st-t-fast block rounded-full transition-all ${chosen
                                        ? CHOSEN_DOT[state]
                                        : `h-1.5 w-1.5 bg-[var(--st-t3)] ${unavailable ? 'opacity-30' : 'opacity-70 group-hover:h-2 group-hover:w-2 group-hover:opacity-100'}`}`}
                                />
                            </button>
                        </Tooltip>
                    );
                })}
            </div>
        </div>
    );
};

export default SourceStateDots;
