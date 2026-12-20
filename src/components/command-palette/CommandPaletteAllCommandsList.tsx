import React, { useMemo } from 'react';
import { ArrowLeft } from 'lucide-react';
import { List } from 'react-window';
import type { Theme } from '../../types';
import type { CommandPaletteCommand } from './types';
import CommandPaletteAllCommandsRow, { ALL_COMMANDS_ROW_HEIGHT } from './CommandPaletteAllCommandsRow';

// src/components/command-palette/CommandPaletteAllCommandsList.tsx
// 「全部命令」瀏覽列表，虛擬化版本。
//
// 高度策略（這是整份改動的硬約束，別改）：這個元件**不測量任何東西**。它靠 h-full 從
// CommandPalette.tsx 那個 h-[min(496px,50vh)] 的固定盒子把高度繼承下來，List 再拿
// height:'100%'。和 CommandPaletteQueueList 用的是同一條鏈路。絕不引入 ResizeObserver /
// AutoSizer / getBoundingClientRect——命令面板同時是攜帶 UI 的命令的畫布，尺寸一旦隨內容變，
// 那些 surface 的佈局契約就廢了。test/ui/commandPaletteSizing.spec.ts 守這一條。

type CommandPaletteAllCommandsListProps = {
    commands: CommandPaletteCommand[];
    groupLabelKey: Record<string, string>;
    isDaylight: boolean;
    itemIdleBg: string;
    theme: Theme;
    t: (key: string, options?: any) => string;
    onBack: () => void;
    onPick: (command: CommandPaletteCommand) => void;
};

const CommandPaletteAllCommandsList: React.FC<CommandPaletteAllCommandsListProps> = ({
    commands,
    groupLabelKey,
    isDaylight,
    itemIdleBg,
    theme,
    t,
    onBack,
    onPick,
}) => {
    // 一個 memo，避免 125 行各自重建閉包。
    const rowProps = useMemo(() => ({
        commands,
        groupLabelKey,
        isDaylight,
        itemIdleBg,
        theme,
        t,
        onPick,
    }), [commands, groupLabelKey, isDaylight, itemIdleBg, theme, t, onPick]);

    return (
        <div className="flex h-full min-h-0 flex-col">
            <div className="flex items-center gap-2 px-3 py-2 text-xs font-medium opacity-60">
                <button
                    type="button"
                    onClick={onBack}
                    className={`rounded-full p-1 transition-colors ${isDaylight ? 'hover:bg-black/10' : 'hover:bg-white/10'}`}
                    aria-label={t('commandPalette.backToSearch') || 'Back to search'}
                >
                    <ArrowLeft size={14} />
                </button>
                <span>{t('commandPalette.allCommands') || 'All commands'}</span>
                <span className="ml-auto tabular-nums opacity-60">{commands.length}</span>
            </div>
            <div className="min-h-0 flex-1">
                <List
                    rowCount={commands.length}
                    rowHeight={ALL_COMMANDS_ROW_HEIGHT}
                    rowComponent={CommandPaletteAllCommandsRow}
                    rowProps={rowProps}
                    overscanCount={2}
                    className="custom-scrollbar"
                    style={{ height: '100%', width: '100%' }}
                />
            </div>
        </div>
    );
};

export default CommandPaletteAllCommandsList;
