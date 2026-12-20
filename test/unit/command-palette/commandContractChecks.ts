import type { CommandPaletteCommand } from '../../../src/components/command-palette/types';

// test/unit/command-palette/commandContractChecks.ts
// 命令契約的檢查邏輯（文案覆蓋、關鍵詞規則），從 commandRegistryContract.test.ts 抽出來：同一套檢查既跑真實的命令
// 列表（靜態命令 + registry 裡各 suite 的外觀動作），也跑測試夾具裡的假 suite（B2），後者證明契約確實列舉到了
// manifest 的 chromeActions。不是測試檔案本身（vitest 只收 *.test.ts）。

export type CommandText = { title?: string; description?: string };
/** 只看 commandPalette.commands 這一塊；真實 locale 與夾具拼出來的 locale 都滿足。 */
export type CommandLocale = { commandPalette?: { commands?: Record<string, CommandText> } };
export type PinyinDictionary = Record<string, { full: string; initials: string }>;

export const readCommandText = (locale: CommandLocale, commandId: string): CommandText | undefined => (
    locale.commandPalette?.commands?.[commandId]
);

// Static commands resolve their text through commandPalette.commands.<id>. Runtime commands
// (queue songs) carry song metadata and must never be treated as translation keys; hidden
// commands (mode carriers such as execute mode) are never listed, so they need neither.
export const listStaticCommands = (commands: readonly CommandPaletteCommand[]) => commands.filter(
    command => command.textSource !== 'runtime' && !command.hidden,
);

/** 在這份 locale 裡缺標題或描述的靜態命令。 */
export const findUntranslatedCommands = (commands: readonly CommandPaletteCommand[], locale: CommandLocale): string[] => (
    listStaticCommands(commands)
        .filter(command => {
            const text = readCommandText(locale, command.id);
            return !text?.title || !text?.description;
        })
        .map(command => command.id)
);

/**
 * 關鍵詞規則：不手寫能由建置期生成的拼音，ASCII 關鍵詞不照抄任何一份 locale 的標題 / 描述。
 * 舊規則是「每條命令必須寫有中文關鍵詞和拉丁關鍵詞」，那是在檢索完全依賴手寫關鍵詞的年代用形狀去逼近意圖。
 * 現在拼音由建置期生成、本地化標題恆定入索引，形狀規則既過時又會阻止清理，所以換成直接檢查**結果**的規則。
 */
export const findKeywordOffenders = (
    commands: readonly CommandPaletteCommand[],
    locales: Readonly<Record<string, CommandLocale>>,
    zhLocale: CommandLocale,
    pinyin: PinyinDictionary,
): string[] => {
    const offenders: string[] = [];

    listStaticCommands(commands).forEach(command => {
        const zh = readCommandText(zhLocale, command.id);
        const cjkSources = [
            ...command.keywords.filter(keyword => /[一-鿿]/.test(keyword)),
            zh?.title,
            zh?.description,
        ].filter((value): value is string => Boolean(value));

        const derived = new Set<string>();
        cjkSources.forEach(source => {
            const entry = pinyin[source];
            if (entry) {
                derived.add(entry.full);
                derived.add(entry.initials);
            }
        });

        const localizedText = new Set(
            Object.values(locales)
                .flatMap(locale => {
                    const text = readCommandText(locale, command.id);
                    return [text?.title, text?.description];
                })
                .filter((value): value is string => Boolean(value))
                .map(value => value.trim().toLowerCase()),
        );

        command.keywords.forEach(keyword => {
            const normalized = keyword.trim().toLowerCase();
            if (derived.has(normalized.replace(/\s+/g, ''))) {
                offenders.push(`${command.id}: "${keyword}" is generated pinyin`);
                return;
            }
            // 「照抄標題」只對純 ASCII 關鍵詞成立。中文關鍵詞即使和 zh 標題逐字相同也不冗餘：
            // zh 標題只在中文介面下進語料，而中文關鍵詞在任何介面語言下都是觸發詞——
            // 刪了它，英文介面就再也打不出 `音量條` 這種詞。
            const isAsciiKeyword = /^[\x20-\x7e]+$/.test(keyword);
            if (isAsciiKeyword && localizedText.has(normalized)) {
                offenders.push(`${command.id}: "${keyword}" restates a localized title`);
            }
        });
    });

    return offenders;
};

/** 給 locale 補上（或覆蓋）幾條命令文案，夾具用；不改原物件。 */
export const withCommandText = (locale: CommandLocale, extra: Record<string, CommandText>): CommandLocale => ({
    ...locale,
    commandPalette: {
        ...locale.commandPalette,
        commands: { ...locale.commandPalette?.commands, ...extra },
    },
});
