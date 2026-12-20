import React from 'react';
import { Command } from 'lucide-react';
import type { RowComponentProps } from 'react-window';
import type { Theme } from '../../types';
import type { CommandPaletteCommand } from './types';
import { getCommandDescription, getCommandTitle } from './commandText';

// src/components/command-palette/CommandPaletteAllCommandsRow.tsx
// 「全部命令」瀏覽列表的一行。從 CommandPalette.tsx 裡原樣抽出來的，為了讓整份列表能走
// react-window——行高必須是常量，所以這裡顯式寫死 ALL_COMMANDS_ROW_HEIGHT，而不是讓內容撐開。

/**
 * 與匹配行同高：padding 12 + 36px 圖示圓盤 + padding 12。
 * 顯式寫在行樣式上，行高就不會和 react-window 的 rowHeight 漂移。
 */
export const ALL_COMMANDS_ROW_HEIGHT = 60;

export type AllCommandsRowProps = {
    commands: CommandPaletteCommand[];
    groupLabelKey: Record<string, string>;
    isDaylight: boolean;
    itemIdleBg: string;
    theme: Theme;
    t: (key: string, options?: any) => string;
    onPick: (command: CommandPaletteCommand) => void;
};

const CommandPaletteAllCommandsRow = ({
    index,
    style,
    commands,
    groupLabelKey,
    isDaylight,
    itemIdleBg,
    theme,
    t,
    onPick,
}: RowComponentProps<AllCommandsRowProps>): React.ReactElement | null => {
    const command = commands[index];
    if (!command) {
        return null;
    }

    const groupLabel = t(groupLabelKey[command.group] || 'commandPalette.groupOther') || command.group;
    const Icon = command.icon ?? Command;

    return (
        <div style={style}>
            <button
                type="button"
                onClick={() => onPick(command)}
                style={{ height: ALL_COMMANDS_ROW_HEIGHT }}
                className={`flex w-full items-center gap-3 rounded-2xl px-3 text-left transition-colors ${itemIdleBg}`}
            >
                <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border"
                    style={{
                        borderColor: isDaylight ? 'rgba(0,0,0,0.10)' : 'rgba(255,255,255,0.12)',
                        color: theme.accentColor,
                    }}
                >
                    <Icon size={16} />
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-medium">{getCommandTitle(command, t)}</span>
                        <span className="shrink-0 rounded-full px-2 py-0.5 text-[10px] uppercase tracking-[0.12em] opacity-50">{groupLabel}</span>
                    </div>
                    <div className="mt-0.5 truncate text-xs opacity-50">{getCommandDescription(command, t)}</div>
                </div>
            </button>
        </div>
    );
};

export default CommandPaletteAllCommandsRow;
