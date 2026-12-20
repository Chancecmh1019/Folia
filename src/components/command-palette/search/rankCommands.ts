import { getAvailableCommandPaletteCommands } from '../commandRegistry';
import { getCommandFrequencyBonus } from '../commandFrequency';
import { DEFAULT_LANDING_COMMAND_IDS } from '../commands';
import type { CommandPaletteCommand, CommandPaletteContext, CommandPaletteMatch } from '../types';
import { getCommandSearchIndex, type CommandSearchEntry } from './commandSearchIndex';
import { scoreSubsequence } from './fuzzyScore';
import { normalizeSearchText, splitWords } from './normalize';

// src/components/command-palette/search/rankCommands.ts
// 命令面板的排序：分檔匹配 + 落地列表。取代原來的 commandMatching.ts。
//
// 四個既有檔位（exact/prefix/input/contains）語義逐字保留，只是詞源從手寫 keywords 換成了
// 索引裡的觸發詞。新增的 fuzzy 是**最低檔**：今天能匹配上的一律仍落在 1-4 檔，模糊匹配只可能
// 出現在它們之下。這是構造性保證，不依賴迴歸測試去發現排序倒退。

const MAX_COMMAND_MATCHES = 10;

const MATCH_QUALITY = {
    fuzzy: 0,
    contains: 1,
    prefix: 2,
    input: 3,
    exact: 4,
} as const;

const NO_MATCH = -1;

/**
 * 弱訊號的同檔扣分。檔位不變（否則今天能匹配的東西會掉檔），只在檔內讓位。
 *
 * 標題詞：從標題機械切出來的單詞，弱於有人專門寫下的同義詞。
 * 首字母：兩三個字母，碰撞率最高，最弱。
 */
const TITLE_WORD_PENALTY = 20;
const INITIALS_PENALTY = 25;
const MIN_INITIALS_QUERY_LENGTH = 2;
const MIN_FUZZY_QUERY_LENGTH = 2;
const MAX_FUZZY_SCORE = 50;

/** 模糊檔只對純 ASCII 查詢開放：CJK 查詢要麼子串命中，要麼子序列結果純屬噪聲。 */
const ASCII_QUERY = /^[a-z0-9 ]+$/;

type RankedCommandPaletteMatch = CommandPaletteMatch & {
    matchQuality: number;
};

// 空輸入時先顯示最近使用，再是宣告的落地集合，最後按註冊順序補齊。把落地集合顯式宣告出來，
// 是為了讓「面板剛開啟時顯示什麼」不取決於某條命令恰好排在分組檔案的哪一行。
const buildLandingCommands = (
    filteredCommands: CommandPaletteCommand[],
    recentCommandIds: string[],
): CommandPaletteMatch[] => {
    const recentCommands = recentCommandIds
        .map(commandId => filteredCommands.find(command => command.id === commandId))
        .filter((command): command is CommandPaletteCommand => command !== undefined);
    const taken = new Set(recentCommands.map(command => command.id));

    const landingCommands = DEFAULT_LANDING_COMMAND_IDS
        .map(commandId => filteredCommands.find(command => command.id === commandId))
        .filter((command): command is CommandPaletteCommand => command !== undefined && !taken.has(command.id));
    landingCommands.forEach(command => taken.add(command.id));

    const remaining = filteredCommands.filter(command => !taken.has(command.id));

    return [...recentCommands, ...landingCommands, ...remaining]
        .slice(0, MAX_COMMAND_MATCHES)
        .map((command, index) => ({
            command,
            score: recentCommandIds.includes(command.id) ? 130 - index : 100 - index,
            input: '',
        }));
};

/**
 * `input` 檔命中後，問號後面剩下的那段使用者輸入。
 *
 * 按**詞數**切而不是按字元長度切。原實現是 `query.trim().slice(keyword.length)`，拿原始查詢按
 * 原始關鍵詞的長度去切：查詢裡有摺疊空白（`search   touhou`）或關鍵詞自身含多餘空白時，偏移就錯了。
 * 數詞法對這兩種情況都免疫，同時保留使用者輸入的原始大小寫。
 */
const sliceInputAfterTerm = (query: string, term: string): string => {
    const termWordCount = splitWords(term).length;
    return query.trim().split(/\s+/).slice(termWordCount).join(' ');
};

const scoreEntry = (
    entry: CommandSearchEntry,
    normalizedQuery: string,
    rawQuery: string,
    frequencyCounts: Record<string, number>,
): RankedCommandPaletteMatch | null => {
    let tier: number = NO_MATCH;
    let score = 0;
    let input = '';
    let matchedTermLength = 0;
    // A command that takes no input reads the words after a term as more of its name: each must be in its text.
    const restFoundInText = (term: string) => splitWords(normalizedQuery.slice(term.length))
        .every(word => entry.haystack.includes(word));

    /**
     * `allowExact` 是標題詞與同義詞的分界線。
     *
     * 輸入 `queue` 不是命令「Panel: queue」的精確匹配，只是命中了它標題裡的一個詞——所以標題詞
     * 最高只到 prefix 檔。光靠檔內扣分不夠：比較器先比檔、再比 recency、最後才比分數，所以只要
     * 標題詞能進 exact 檔，一條最近用過的 `panel-queue` 就會壓過 `queue` 命令本身。
     */
    const scoreTerms = (terms: string[], penalty: number, allowExact: boolean) => {
        for (const term of terms) {
            if (normalizedQuery === term) {
                tier = Math.max(tier, allowExact ? MATCH_QUALITY.exact : MATCH_QUALITY.prefix);
                score = Math.max(score, (allowExact ? 120 : 100 - term.length) - penalty);
            } else if (term.startsWith(normalizedQuery)) {
                tier = Math.max(tier, MATCH_QUALITY.prefix);
                score = Math.max(score, 100 - term.length - penalty);
            } else if (normalizedQuery.startsWith(`${term} `) && (entry.command.requiresInput || restFoundInText(term))) {
                tier = Math.max(tier, MATCH_QUALITY.input);
                score = Math.max(score, 90 + term.length + (entry.command.requiresInput ? 20 : 0) - penalty);
                if (term.length > matchedTermLength) {
                    matchedTermLength = term.length;
                    input = sliceInputAfterTerm(rawQuery, term);
                }
            } else if (term.includes(normalizedQuery)) {
                tier = Math.max(tier, MATCH_QUALITY.contains);
                score = Math.max(score, 60 - term.indexOf(normalizedQuery) - penalty);
            }
        }
    };

    scoreTerms(entry.triggers, 0, true);
    scoreTerms(entry.titleWords, TITLE_WORD_PENALTY, false);

    if (normalizedQuery.length >= MIN_INITIALS_QUERY_LENGTH) {
        for (const initial of entry.initials) {
            if (normalizedQuery === initial) {
                tier = Math.max(tier, MATCH_QUALITY.exact);
                score = Math.max(score, 120 - INITIALS_PENALTY);
            } else if (initial.startsWith(normalizedQuery)) {
                tier = Math.max(tier, MATCH_QUALITY.prefix);
                score = Math.max(score, 100 - initial.length - INITIALS_PENALTY);
            }
        }
    }

    // 觸發詞都沒到 contains 檔時，再看整段語料（本地化 title/description + 拼音文本）。
    if (tier < MATCH_QUALITY.contains) {
        const at = entry.haystack.indexOf(normalizedQuery);
        if (at >= 0) {
            tier = MATCH_QUALITY.contains;
            score = Math.max(score, 55 - Math.min(at, 40));
        } else {
            // 幾個詞分開打（「停用 某平臺」「某平臺 匹配」）：每個詞都在語料裡也算 contains，比整段連著出現的低一檔分。
            // 單個 ASCII 字母在很多命令的語料裡都能碰上，不算詞（留給 fuzzy 檔）；一個漢字算。
            const words = splitWords(normalizedQuery);
            const meaningful = (word: string) => word.length >= 2 || /[^\p{ASCII}]/u.test(word);
            if (words.length > 1 && words.every(meaningful) && words.every(word => entry.haystack.includes(word))) {
                tier = MATCH_QUALITY.contains;
                score = Math.max(score, 45 - Math.min(entry.haystack.indexOf(words[0]), 30));
            }
        }
    }

    if (tier === NO_MATCH) {
        const condensed = normalizedQuery.replace(/ /g, '');
        if (ASCII_QUERY.test(normalizedQuery) && condensed.length >= MIN_FUZZY_QUERY_LENGTH) {
            // 逐欄位取最高分。絕不能對拼接串打分——見 fuzzyScore.ts 的說明。
            let best: number | null = null;
            for (const target of entry.fuzzyTargets) {
                const fuzzy = scoreSubsequence(target, condensed);
                if (fuzzy !== null && (best === null || fuzzy > best)) {
                    best = fuzzy;
                }
            }
            if (best !== null) {
                tier = MATCH_QUALITY.fuzzy;
                score = Math.min(MAX_FUZZY_SCORE, best);
            }
        }
    }

    if (tier === NO_MATCH) {
        return null;
    }

    // 頻次加成只加在這裡，也就是比較器的第三個鍵。它跨不了檔，也壓不過 recency ——
    // 比較器第二步在任一方出現在最近列表裡時就短路了，第三步只在雙方都不在最近列表時才執行。
    const bonus = getCommandFrequencyBonus(frequencyCounts, entry.command.id);
    return { command: entry.command, score: score + bonus, input, matchQuality: tier };
};

/**
 * 對**已過濾**的命令列表排序。
 *
 * 從 getCommandPaletteMatches 拆出來，好讓已經算過可用集的呼叫方（面板 hook）把結果直接遞進來，
 * 而不是讓這裡再問一次登入檔——那一次多餘的可用性掃描原本每次擊鍵都在跑。
 */
export const rankCommands = (
    query: string,
    filteredCommands: CommandPaletteCommand[],
    recentCommandIds: string[] = [],
    locale = 'en',
    frequencyCounts: Record<string, number> = {},
): CommandPaletteMatch[] => {
    const normalizedQuery = normalizeSearchText(query);

    if (!normalizedQuery) {
        return buildLandingCommands(filteredCommands, recentCommandIds);
    }

    const index = getCommandSearchIndex(filteredCommands, locale);

    const recentCommandRanks = new Map<string, number>();
    recentCommandIds.forEach((commandId, position) => {
        if (!recentCommandRanks.has(commandId)) {
            recentCommandRanks.set(commandId, position);
        }
    });

    const matches = index.entries
        .map(entry => scoreEntry(entry, normalizedQuery, query, frequencyCounts))
        .filter((match): match is RankedCommandPaletteMatch => match !== null)
        .sort((a, b) => {
            if (a.matchQuality !== b.matchQuality) {
                return b.matchQuality - a.matchQuality;
            }

            const aRecentRank = recentCommandRanks.get(a.command.id);
            const bRecentRank = recentCommandRanks.get(b.command.id);
            if (aRecentRank !== undefined || bRecentRank !== undefined) {
                if (aRecentRank === undefined) return 1;
                if (bRecentRank === undefined) return -1;
                if (aRecentRank !== bRecentRank) return aRecentRank - bRecentRank;
            }

            return b.score - a.score || a.command.title.localeCompare(b.command.title);
        });

    return matches.slice(0, MAX_COMMAND_MATCHES);
};

/** 公開入口，簽名不變：先解出可用集，再排序。 */
export const getCommandPaletteMatches = (
    query: string,
    context?: CommandPaletteContext,
    recentCommandIds: string[] = [],
): CommandPaletteMatch[] => rankCommands(query, getAvailableCommandPaletteCommands(context), recentCommandIds);

/**
 * 不截斷、不含模糊檔的命中集合，按登入檔順序。
 *
 * 給設定側欄的搜尋用：它問的是「哪些設定命令認得這個詞」，要的是全集而不是面板裡的前十條；
 * 模糊檔在這裡只會把不相干的分割槽拉進結果，所以只收子串及以上的命中。
 */
export const matchCommandsExactly = (
    query: string,
    commands: CommandPaletteCommand[],
    locale = 'en',
): CommandPaletteCommand[] => {
    const normalizedQuery = normalizeSearchText(query);
    if (!normalizedQuery) {
        return [];
    }
    return getCommandSearchIndex(commands, locale).entries
        .filter(entry => (scoreEntry(entry, normalizedQuery, query, {})?.matchQuality ?? NO_MATCH) > MATCH_QUALITY.fuzzy)
        .map(entry => entry.command);
};
