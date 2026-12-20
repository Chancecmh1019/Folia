import { PINYIN_BY_PHRASE } from 'virtual:folia-command-pinyin';
import en from '../../../i18n/locales/en';
import zhTW from '../../../i18n/locales/zh-TW';
import type { CommandPaletteCommand } from '../types';
import { normalizeSearchText, splitWords } from './normalize';

// src/components/command-palette/search/commandSearchIndex.ts
// 把命令登入檔編譯成檢索用的索引：每條命令一份預規範化的觸發詞、拼音首字母和語料。
//
// 這取代了原來「只掃 command.keywords，且每次擊鍵把全部約 780 個關鍵詞重新規範化一遍」的做法。
// 現在關鍵詞只承載**人寫的同義詞**，檢索主體是本地化 title/description 加建置期生成的拼音。
//
// 語料的語言策略（見計劃）：
//   - 恆定入索引：手寫同義詞、英文 title/description、zh-CN 文案派生的拼音
//   - 隨當前語言變：該語言的 title/description
// 拼音是獨立的一條常開車道，與介面語言無關——英文介面下打 shezhi 一樣要能命中。

type LocaleCommandText = Record<string, { title?: string; description?: string }>;

const LOCALE_COMMAND_TEXT: Record<string, LocaleCommandText> = {
    en: ((en as any).commandPalette?.commands ?? {}) as LocaleCommandText,
    'zh-TW': ((zhTW as any).commandPalette?.commands ?? {}) as LocaleCommandText,
};

const CJK = /[一-鿿㐀-䶿]/;

/** 觸發詞最短要求：英文標題裡的單字/雙字詞（of、to、a）當觸發詞只會製造噪聲。 */
const MIN_TITLE_WORD_LENGTH = 3;

export type CommandSearchEntry = {
    command: CommandPaletteCommand;
    /**
     * 參與 exact / prefix / input / contains 四檔的觸發詞，全額計分。來源都是「有人刻意寫下的
     * 檢索詞」：手寫同義詞、同義詞的拼音、以及完整的本地化標題。已規範化、去重、按長度升序。
     */
    triggers: string[];
    /**
     * 從標題裡切出來的單詞。走同樣的四檔，但**扣分**。
     *
     * 不扣分會出事：`Panel: queue` 切出的 `queue` 會和 `queue` 命令自己寫的同義詞 `queue` 打成
     * 平手（都是 exact、都是 120 分），最後由標題的字典序決定誰排前面——`Panel: queue` <
     * `Queue`，於是輸入 queue 排第一的是面板而不是佇列。`search` / `player` 也是同一個坑。
     * 從標題裡機械切出來的詞，本來就該弱於有人專門寫下的別名。
     */
    titleWords: string[];
    /** 拼音首字母。只參與 prefix/exact，且查詢至少 2 個字元，見 rankCommands。 */
    initials: string[];
    /** contains 檔的語料。欄位之間用 ' | ' 隔開，避免子串跨欄位假命中。 */
    haystack: string;
    /**
     * 模糊檔的語料，**逐欄位分開**：標題和觸發詞各是一條，不含 description。
     *
     * 拼成一整串會讓子序列匹配失去意義——某條命令的標題+同義詞+拼音拼起來後，光拼音裡就有
     * 12 個 z，`zzzzzzzzzzzz` 於是成了它的合法子序列。逐欄位打分再取最高，既保住了語義，
     * 也讓長度懲罰回到有效量級。
     */
    fuzzyTargets: string[];
    /** 取代 command.keywords[0]：UI 上那個等寬提示 chip 和「全部命令」點選回填都用它。 */
    primaryTerm: string;
};

export type CommandSearchIndex = {
    entries: CommandSearchEntry[];
    /**
     * 觸發詞 -> 命令，登入檔順序。空格轉 pill 的效果每次原始擊鍵都會跑（不在 120ms 防抖後面），
     * 必須是 O(1) 查表而不是掃登入檔。
     */
    triggerIndex: Map<string, CommandPaletteCommand[]>;
    byId: Map<string, CommandSearchEntry>;
};

const localeText = (locale: string, commandId: string) => LOCALE_COMMAND_TEXT[locale]?.[commandId];

const pinyinOf = (phrase: string) => PINYIN_BY_PHRASE[phrase];

const pushUnique = (sink: Set<string>, value: string | undefined | null) => {
    if (!value) {
        return;
    }
    const normalized = normalizeSearchText(value);
    if (normalized) {
        sink.add(normalized);
    }
};

/** 把一段可能含 CJK 的文本的全拼與首字母分別投進兩個桶。 */
const pushPinyin = (fullSink: Set<string>, initialsSink: Set<string>, phrase: string | undefined) => {
    if (!phrase || !CJK.test(phrase)) {
        return;
    }
    const entry = pinyinOf(phrase);
    if (!entry) {
        return;
    }
    pushUnique(fullSink, entry.full);
    pushUnique(initialsSink, entry.initials);
};

const buildEntry = (command: CommandPaletteCommand, locale: string): CommandSearchEntry => {
    const triggers = new Set<string>();
    const titleWords = new Set<string>();
    const initials = new Set<string>();
    const haystackParts: string[] = [];
    const fuzzyParts: string[] = [];

    // 1. 手寫同義詞。中文同義詞是拼音的來源，所以必須活著（見 codemod 的保留規則）。
    command.keywords.forEach(keyword => {
        pushUnique(triggers, keyword);
        pushPinyin(triggers, initials, keyword);
    });

    const englishText = localeText('en', command.id);
    // A command whose text is made at run time (a source's name in it, a mod's label) has no row in the build-time
    // tables: its title and description as they read now stand for the current language (the entry is rebuilt
    // when the language changes, and such commands are made anew when their text does).
    const runtimeText = command.textSource === 'runtime' ? { title: command.title, description: command.description } : undefined;
    const activeText = runtimeText ?? (locale === 'en' ? undefined : localeText(locale, command.id));
    const chineseText = localeText('zh-TW', command.id);

    // 2. 英文標題恆定入索引：刪掉手寫英文別名後，中文介面下仍要能用英文搜到。
    if (englishText?.title) {
        pushUnique(triggers, englishText.title);
        splitWords(normalizeSearchText(englishText.title))
            .map(word => word.replace(/[^a-z0-9+.-]/g, ''))
            .filter(word => word.length >= MIN_TITLE_WORD_LENGTH)
            .forEach(word => titleWords.add(word));
        haystackParts.push(englishText.title);
        fuzzyParts.push(englishText.title);
    }
    if (englishText?.description) {
        haystackParts.push(englishText.description);
    }

    // 3. 當前語言的文案。
    if (activeText?.title) {
        pushUnique(triggers, activeText.title);
        haystackParts.push(activeText.title);
        fuzzyParts.push(activeText.title);
    }
    if (activeText?.description) {
        haystackParts.push(activeText.description);
    }

    // 4. 拼音是常開車道，不看當前語言：中文文案的全拼與首字母始終可檢索。
    pushPinyin(triggers, initials, chineseText?.title);
    const chineseTitlePinyin = chineseText?.title ? pinyinOf(chineseText.title) : undefined;
    const chineseDescriptionPinyin = chineseText?.description ? pinyinOf(chineseText.description) : undefined;
    if (chineseTitlePinyin) {
        haystackParts.push(chineseTitlePinyin.full);
        fuzzyParts.push(chineseTitlePinyin.full);
    }
    if (chineseDescriptionPinyin) {
        haystackParts.push(chineseDescriptionPinyin.full);
    }

    const byLength = (a: string, b: string) => a.length - b.length || a.localeCompare(b);
    const triggerList = [...triggers].sort(byLength);
    // 已經是全額觸發詞的，不必再在扣分檔裡出現一次。
    const titleWordList = [...titleWords].filter(word => !triggers.has(word)).sort(byLength);
    fuzzyParts.push(...triggerList, ...titleWordList);
    const fuzzyTargets = [...new Set(fuzzyParts.map(normalizeSearchText).filter(Boolean))];

    /**
     * 行上那個等寬提示 chip 顯示的就是它，語義是「把這段原樣打進去就能精確命中這條命令」。
     *
     * 必須先看英文標題，不能從 triggerList 裡挑：triggerList 按長度升序排，而生成的拼音縮寫
     * 幾乎總是最短的那個，於是 chip 會顯示 `fmms`、`xuanzekeshihua`、`mg pv` 這種東西。
     * 英文標題本身就是全額觸發詞（上面 pushUnique 進去的），所以拿它當提示詞既是人能讀的英文，
     * 也保證打進去精確命中。
     *
     * 退一步才用人寫的英文同義詞，且**按作者寫下的順序**取——不是按長度。再退一步才是 id。
     * 生成的拼音永遠不會進這個欄位：這裡根本不看 triggerList。
     */
    const englishTitleTerm = normalizeSearchText(englishText?.title ?? '');
    const authoredAsciiKeyword = command.keywords
        .map(keyword => normalizeSearchText(keyword))
        .find(keyword => keyword && /^[a-z0-9][a-z0-9 .+-]*$/.test(keyword));

    return {
        command,
        triggers: triggerList,
        titleWords: titleWordList,
        initials: [...initials].sort(byLength),
        haystack: normalizeSearchText(haystackParts.join(' | ')),
        fuzzyTargets,
        primaryTerm: englishTitleTerm || authoredAsciiKeyword || command.id,
    };
};

/**
 * 條目快取：語言 -> 命令物件 -> 條目。
 *
 * 一條命令的條目內容**只由它自己的文案推導**——同義詞、拼音、本地化標題——和它當下是否可用
 * 毫無關係。而下面那層索引快取是按「可用命令陣列的身份」建的，可用集一變就是新陣列，於是
 * 整份索引重建：實測 3.1ms，其中約 93% 花在重新推導那 125 條條目的文本上，而這些條目裡
 * 通常有 120 多條一個字都沒變。
 *
 * 按命令物件快取之後，可用集變化只需要重新裝配 triggerIndex 和 byId 兩張查詢表，條目直接複用。
 * 可用集真正會變的時刻是首頁 ↔ 播放頁切換、設定開關這類導航動作（穩定播放期間不會變），
 * 頻率不高，但這份開銷本來就是純浪費。
 *
 * WeakMap 以命令物件為鍵：登入檔是模組常量，條目隨程序存活；測試裡臨時構造的命令陣列用完即被回收。
 */
const entryCacheByLocale = new Map<string, WeakMap<CommandPaletteCommand, CommandSearchEntry>>();

const getEntry = (command: CommandPaletteCommand, locale: string): CommandSearchEntry => {
    let byCommand = entryCacheByLocale.get(locale);
    if (!byCommand) {
        byCommand = new WeakMap();
        entryCacheByLocale.set(locale, byCommand);
    }

    const cached = byCommand.get(command);
    if (cached) {
        return cached;
    }

    const built = buildEntry(command, locale);
    byCommand.set(command, built);
    return built;
};

const buildCommandSearchIndex = (commands: CommandPaletteCommand[], locale: string): CommandSearchIndex => {
    const entries = commands.map(command => getEntry(command, locale));
    const triggerIndex = new Map<string, CommandPaletteCommand[]>();
    const byId = new Map<string, CommandSearchEntry>();

    entries.forEach(entry => {
        byId.set(entry.command.id, entry);
        entry.triggers.forEach(trigger => {
            const bucket = triggerIndex.get(trigger);
            if (bucket) {
                bucket.push(entry.command);
                return;
            }
            triggerIndex.set(trigger, [entry.command]);
        });
    });

    return { entries, triggerIndex, byId };
};

/**
 * 索引快取，照抄 queueEvaluation.ts 的形狀：命令陣列身份 -> 語言 -> 索引。
 *
 * 失效條件只有兩個，都寫在鍵裡：命令陣列換了例項（WeakMap，隨陣列一起回收），或介面語言變了
 * （每個語言一個條目，至多三個）。索引不依賴任何其它執行時狀態——尤其不依賴 context，
 * 所以換歌、調音量這些讓 context 重建的事件不會讓它失效（可用集不變時上游會返回同一個陣列）。
 *
 * 這一層未命中時的代價由上面的條目快取兜住：重建的只是兩張查詢表，不是 125 條條目的文本推導。
 */
const indexCache = new WeakMap<CommandPaletteCommand[], Map<string, CommandSearchIndex>>();

export const getCommandSearchIndex = (
    commands: CommandPaletteCommand[],
    locale = 'en',
): CommandSearchIndex => {
    let byLocale = indexCache.get(commands);
    if (!byLocale) {
        byLocale = new Map();
        indexCache.set(commands, byLocale);
    }

    const cached = byLocale.get(locale);
    if (cached) {
        return cached;
    }

    const built = buildCommandSearchIndex(commands, locale);
    byLocale.set(locale, built);
    return built;
};

/** 空格轉 pill 用：給定一個完整觸發詞，返回聲明瞭它的命令（登入檔順序）。 */
export const findCommandsByTrigger = (
    commands: CommandPaletteCommand[],
    term: string,
    locale = 'en',
): CommandPaletteCommand[] => (
    getCommandSearchIndex(commands, locale).triggerIndex.get(normalizeSearchText(term)) ?? []
);

/** UI 提示詞。索引裡沒有這條命令時回落到 id，絕不返回空串。 */
export const getCommandPrimaryTerm = (
    commands: CommandPaletteCommand[],
    command: CommandPaletteCommand,
    locale = 'en',
): string => getCommandSearchIndex(commands, locale).byId.get(command.id)?.primaryTerm ?? command.id;
