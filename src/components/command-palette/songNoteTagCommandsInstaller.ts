import { Hash } from 'lucide-react';
import i18n from '../../i18n/config';
import { countSongNoteTags, listSongNoteTags, subscribeSongNotes } from '../song-notes/songNotesService';
import { openSongNoteTag } from '../song-notes/songNoteNavigation';
import type { SongNoteTag } from '../song-notes/songNotesModel';
import { defineCommand } from './commandFactories';
import { setSongNoteTagCommands } from './commandRegistry';
import type { CommandPaletteCommand } from './types';

// src/components/command-palette/songNoteTagCommandsInstaller.ts
// 命令 #標籤（plan/music-notes-integration-plan.md「命令」）：每個標籤一條命令，標題就是「#標籤」，在命令面板裡打 #夜車 就找得到；
// 執行開啟速記簿「時刻」展開整頁，滾到那一組。標籤變了（打上、改名、刪掉，本視窗或別的視窗）、換了介面語言時整批換一遍。
// 標籤是使用者寫的字，標題不當翻譯鍵（textSource: 'runtime'）。

let installed = false;
let sequence = 0;

/**
 * 命令 id：標籤的 key 是使用者寫的字，不直接拼進 id（i18n 鍵裡的點、冒號會被當成分隔符），拼它的雜湊。按 key 算，
 * 標籤換了先後 id 不變（命令的使用頻次、最近用過跟著標籤走）；改了名就是另一條命令。
 */
export const songNoteTagCommandId = (tagKey: string) => {
    let hash = 5381;
    for (const char of tagKey) hash = ((hash * 33) ^ (char.codePointAt(0) ?? 0)) >>> 0;
    return `song-notes-tag-${hash.toString(36)}`;
};

/** 這些標籤的命令（匯出給單測）。counts：每個標籤下幾首。 */
export const buildSongNoteTagCommands = (tags: readonly SongNoteTag[], counts: ReadonlyMap<string, number>): CommandPaletteCommand[] => {
    // 兩個標籤雜湊撞了（極少）：後一個加個字尾，命令表裡 id 不能重。
    const taken = new Set<string>();
    return tags.flatMap(tag => {
        const count = counts.get(tag.key) ?? 0;
        if (count === 0) return [];
        let id = songNoteTagCommandId(tag.key);
        while (taken.has(id)) id = `${id}-x`;
        taken.add(id);
        return [defineCommand({
            id,
            group: 'panel',
            title: `#${tag.name}`,
            description: i18n.t('songNotes.tagCommandDescription', { count }),
            textSource: 'runtime',
            keywords: [`#${tag.name}`, tag.name, tag.key, 'tag', '標籤'],
            icon: Hash,
            execute: () => {
                openSongNoteTag(tag.key);
                return true;
            },
        })];
    });
};

const install = async () => {
    const mine = (sequence += 1);
    const [tags, counts] = await Promise.all([listSongNoteTags(), countSongNoteTags()]);
    // 讀的途中又變了：讓後一次裝。
    if (mine !== sequence) return;
    setSongNoteTagCommands(buildSongNoteTagCommands(tags, counts));
};

/** 裝上 #標籤 命令，並跟著標籤的變化、介面語言換。只在主視窗裝一次。 */
export const installSongNoteTagCommands = (): void => {
    if (installed) return;
    installed = true;
    // 第一次等空閒時再讀庫，不和啟動搶。
    const first = () => void install();
    if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(first, { timeout: 4000 });
    else window.setTimeout(first, 1500);
    subscribeSongNotes(() => {
        void install();
    });
    i18n.on('languageChanged', () => {
        void install();
    });
};
