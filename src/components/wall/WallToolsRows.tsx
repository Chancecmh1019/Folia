import { useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { Tooltip } from '../modal/settings/kit';

// src/components/wall/WallToolsRows.tsx
// 牆面工具面板（WallToolsButton）裡的各種行：條目（動作 / 開關 / 滑條 / 分組小標題）與頂部那排純圖示快捷格。
// 從 WallToolsButton.tsx 拆出來；面板的外殼、開合與 dock 認領仍在 WallToolsButton。

/** 面板裡的一行：動作（點了預設收起面板）或開關（menuitemcheckbox，點了不收起）。 */
export type WallToolsEntry =
    | {
        kind: 'action';
        id: string;
        icon: LucideIcon;
        label: string;
        /** 右側的按鍵提示（`: + C` 這類）。 */
        kbd?: string;
        /** 按鍵提示不進可訪問名。 */
        kbdHidden?: boolean;
        /** 右側的當前值（不是按鍵，不畫框）。 */
        value?: string;
        disabled?: boolean;
        /** 懸停時的提示（與播放頁面板裡的提示同一個樣式）；置灰時用它寫原因。 */
        hint?: string;
        /** 點了不收起面板（迴圈切換一類的條目，讓人看到新值）。 */
        keepOpen?: boolean;
        onSelect: () => void;
    }
    | {
        kind: 'toggle';
        id: string;
        icon: LucideIcon;
        label: string;
        checked: boolean;
        onToggle: (next: boolean) => void;
    }
    | {
        /** 一條 0–1 的滑條（音量一類）：拖動時 onPreview，鬆手 / 失焦時 onCommit；方向鍵、PageUp/Down、Home/End 直接 onCommit。 */
        kind: 'slider';
        id: string;
        /** 滑條的可訪問名（也是這一組的名字）。 */
        label: string;
        value: number;
        /** 左側圖示。 */
        icon: LucideIcon;
        /** 按此刻顯示的值換圖示（音量：靜音 / 小 / 大）；不給就一直是 icon。 */
        iconFor?: (value: number) => LucideIcon;
        /** 點左側圖示做的事（音量的靜音切換）；不給時圖示只是裝飾。 */
        iconAction?: { label: string; pressed: boolean; onPress: () => void };
        /** 方向鍵一步（預設 0.05）；PageUp / PageDown 是它的兩倍。 */
        keyStep?: number;
        /** 右側數值與 aria-valuetext。 */
        formatValue: (value: number) => string;
        onPreview?: (value: number) => void;
        onCommit: (value: number) => void;
    }
    | {
        /** 分組的小標題（之後的幾行屬於它）；只是視覺分組，讀屏讀作帶名字的分隔線。 */
        kind: 'heading';
        id: string;
        label: string;
    };

/**
 * 面板頂部一排的純圖示快捷格：格子裡只有圖示，名字是可訪問名，名字 · 狀態 · 按鍵提示進 tooltip（title），
 * 狀態另進 aria-description；點了預設收起面板。
 */
export type WallToolsQuickAction = {
    id: string;
    icon: LucideIcon;
    /** 全名：可訪問名與 tooltip。 */
    label: string;
    /** tooltip 裡的按鍵提示（`: + C`、`Ctrl + B`），不進可訪問名。 */
    kbd?: string;
    disabled?: boolean;
    /** 此刻的狀態（「正在生成主題…」、不可用的原因）：進 tooltip 與 aria-description。`busy` 時圖示輕輕呼吸，按鈕掛 aria-busy。 */
    status?: string;
    busy?: boolean;
    /** 點了不收起面板（讓人看到狀態變化：洗牌、生成主題、佇列）。 */
    keepOpen?: boolean;
    /** 這一格開合著別的東西（佇列浮島）時給：aria-expanded 與 aria-controls。 */
    expanded?: boolean;
    controls?: string;
    onSelect: () => void;
};

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
/** 取到百分之一，免得 0.1 + 0.05 一類的浮點尾巴進了儲存。 */
const roundPercent = (value: number) => Math.round(value * 100) / 100;

/** 滑條一行（kind: 'slider'）。拖動中的值留在本地（只預覽），鬆手 / 失焦才提交，免得每一幀都寫偏好、重渲染應用。 */
function WallToolsSliderRow({ entry }: { entry: Extract<WallToolsEntry, { kind: 'slider' }> }) {
    const [draft, setDraft] = useState<number | null>(null);
    const draftRef = useRef<number | null>(null);
    const shown = draft ?? entry.value;
    const Icon = entry.iconFor ? entry.iconFor(shown) : entry.icon;
    const step = entry.keyStep ?? 0.05;

    const commitDraft = () => {
        const pending = draftRef.current;
        if (pending === null) return;
        draftRef.current = null;
        setDraft(null);
        entry.onCommit(pending);
    };

    const handleKeyDown = (event: ReactKeyboardEvent<HTMLInputElement>) => {
        if (event.altKey || event.ctrlKey || event.metaKey) return;
        const deltas: Record<string, number> = {
            ArrowUp: step, ArrowRight: step, ArrowDown: -step, ArrowLeft: -step, PageUp: step * 2, PageDown: -step * 2,
        };
        let next: number | null = null;
        if (event.key in deltas) next = clamp01(roundPercent(shown + deltas[event.key]));
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = 1;
        if (next === null) return;
        // 自己按步長走（原生 range 一步是 step=0.01，太細）；這一下不再交給瀏覽器，牆的按鍵監聽也認 defaultPrevented。
        event.preventDefault();
        draftRef.current = null;
        setDraft(null);
        entry.onCommit(next);
    };

    return (
        <div role="group" aria-label={entry.label} className="lattice-tools-slider" data-wall-tools-slider={entry.id}>
            {entry.iconAction ? (
                <button
                    type="button"
                    className="lattice-tools-slider-icon"
                    aria-label={entry.iconAction.label}
                    title={entry.iconAction.label}
                    aria-pressed={entry.iconAction.pressed}
                    onClick={entry.iconAction.onPress}
                >
                    <Icon aria-hidden="true" />
                </button>
            ) : (
                <span className="lattice-tools-slider-icon" aria-hidden="true"><Icon /></span>
            )}
            <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={shown}
                aria-label={entry.label}
                aria-valuetext={entry.formatValue(shown)}
                style={{ '--wall-tools-slider-fill': `${Math.round(shown * 100)}%` } as CSSProperties}
                onChange={event => {
                    const next = clamp01(Number(event.currentTarget.value));
                    draftRef.current = next;
                    setDraft(next);
                    entry.onPreview?.(next);
                }}
                onKeyDown={handleKeyDown}
                onPointerUp={commitDraft}
                onPointerCancel={commitDraft}
                onKeyUp={commitDraft}
                onBlur={commitDraft}
            />
            <span className="lattice-tools-slider-value" aria-hidden="true">{entry.formatValue(shown)}</span>
        </div>
    );
}

/** 頂部一排純圖示快捷格（menu 裡的一個 group，按鈕仍是 menuitem）。 */
export function WallToolsQuickRow({ actions, onDone }: { actions: readonly WallToolsQuickAction[]; onDone: () => void }) {
    return (
        <div role="group" className="lattice-tools-quick">
            {actions.map(action => {
                const Icon = action.icon;
                const tooltip = [action.label, action.status, action.kbd].filter(Boolean).join(' · ');
                return (
                    <button
                        key={action.id}
                        type="button"
                        role="menuitem"
                        className={action.busy ? 'lattice-tools-quick-action is-busy' : 'lattice-tools-quick-action'}
                        data-wall-tools-quick={action.id}
                        aria-label={action.label}
                        aria-description={action.status}
                        aria-busy={action.busy || undefined}
                        aria-expanded={action.expanded}
                        aria-controls={action.controls}
                        title={tooltip}
                        disabled={action.disabled}
                        onClick={() => {
                            action.onSelect();
                            if (!action.keepOpen) onDone();
                        }}
                    >
                        <Icon aria-hidden="true" />
                    </button>
                );
            })}
        </div>
    );
}

/** 一行條目。 */
export function WallToolsRow({ entry, onDone }: { entry: WallToolsEntry; onDone: () => void }) {
    if (entry.kind === 'slider') return <WallToolsSliderRow entry={entry} />;
    if (entry.kind === 'heading') {
        return (
            <div role="separator" aria-label={entry.label} className="lattice-tools-heading" data-wall-tools-heading={entry.id}>
                <span aria-hidden="true">{entry.label}</span>
            </div>
        );
    }
    const Icon = entry.icon;
    if (entry.kind === 'toggle') {
        return (
            <button
                type="button"
                role="menuitemcheckbox"
                aria-checked={entry.checked}
                className="lattice-tools-action"
                onClick={() => entry.onToggle(!entry.checked)}
            >
                <Icon aria-hidden="true" />
                <span>{entry.label}</span>
                <span className={`lattice-tools-toggle ${entry.checked ? 'is-on' : ''}`} aria-hidden="true">
                    <span />
                </span>
            </button>
        );
    }
    const button = (
        <button
            type="button"
            role="menuitem"
            className="lattice-tools-action"
            onClick={() => {
                entry.onSelect();
                if (!entry.keepOpen) onDone();
            }}
            disabled={entry.disabled}
            aria-description={entry.hint}
        >
            <Icon aria-hidden="true" />
            <span>{entry.label}</span>
            {entry.value !== undefined && <span className="lattice-tools-value">{entry.value}</span>}
            {entry.kbd !== undefined && (entry.kbdHidden ? <kbd aria-hidden="true">{entry.kbd}</kbd> : <kbd>{entry.kbd}</kbd>)}
        </button>
    );
    // 有提示的條目包一層提示（懸停在外面這一層上；置灰的按鈕不接指標，見 WallToolsButton.css）。
    return entry.hint ? <Tooltip text={entry.hint} className="lattice-tools-hint">{button}</Tooltip> : button;
}
