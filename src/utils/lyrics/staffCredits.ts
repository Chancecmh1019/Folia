import type { Line } from '../../types';

// src/utils/lyrics/staffCredits.ts
// 識別歌詞開頭的製作人員（staff / credits）塊。
// 這一層刻意不復用使用者的通用過濾正則：通用過濾器是全曲、無條件的使用者指令，
// staff 識別則依賴內建詞表 + 位置約束，兩者語義不同，混用會互相破壞。

// 詞表來自實際歌詞檔案裡出現過的署名欄位，保持寬鬆；誤傷主要靠下面的
// “冒號 + 冒號前片段很短 + 只看開頭塊”三重約束來壓制。
const STAFF_ROLE_KEYWORDS = [
    '作词', '作曲', '词', '曲', '编曲', '制作人', '演唱', '吉他', '贝斯', '混音', '母带', '录音',
    '监制', '出品', '策划', '统筹', '设计', '宣传', '运营', '总监', '鸣谢', '工作室', '版权', '发行',
    '艺人统筹', '制作总监', '总顾问', '出品人', '总监制', '战略', '视觉', '资产管理', '总策划',
    '音乐总监', '制作统筹', '音乐版权', '创意顾问', '平面设计', '宣传物料', '黑胶设计', '项目总统筹',
    '艺人协力', '项目协力', '策略行销', '视觉统筹', '媒介', '宣传营销', '联合出品', '协办单位',
    '宣发合作伙伴', '独家短视频平台', '主题歌音乐专辑工作团队', '工作室负责人', '协作', '平面摄影师',
    '海报设计团队', '企划', '和声编写', '画师', '场景画师', 'PV底图', '美工', '题字', '视频',
    '人声后期', 'PV', '封面', '单曲封面', '单曲封面及标准字设计', '单曲封面摄影', '歌词字幕', '歌手', '原唱',
    // 常見補充：和聲 / 絃樂 / 鍵盤 / 鼓 與常見版權縮寫
    '和声', '弦乐', '键盘', '鼓', '制作',
    // 英文字段
    'Producer', 'Composer', 'Lyricist', 'Arranger', 'Vocal', 'Guitar', 'Bass',
    'Mixing', 'Mastering', 'Recording', 'Arrangement', 'Lyrics', 'Music',
];

// 無冒號但語義明確的英文署名寫法。
const STAFF_BY_PREFIX = /^\s*(?:produced|written|composed|arranged|mixed|mastered|recorded|performed)\s+by\s+\S/i;

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// 詞表必須錨在冒號前那段的開頭，且後面只允許跟「另一個詞表項」或英文別名，不允許接中文。
// 這條約束是為了擋住 “鼓起勇氣：向前走” 這種正文：`鼓` 命中了，但後面是中文續寫，
// 說明它是一句話而不是一個欄位名。反過來 “錄音棚 Recording Studio：…” 這類詞表列不全的
// 寫法交給下面的結構續接處理，不靠放寬詞表來兜。
const KEYWORD_GROUP = `(?:${STAFF_ROLE_KEYWORDS.map(escapeRegExp).join('|')})`;
// 雙語欄位既可能用空格分開，也可能直接拼接（“歌詞字幕Subtitles”）。
const LATIN_ALIAS = `(?:\\s*[A-Za-z][A-Za-z0-9 .&'/-]*)?`;
// 分隔符可有可無，“詞曲：X” 和 “混音/母帶：X” 都是常見寫法。
const BUILT_IN_STAFF_PATTERN =
    `^\\s*[\\[（(【]?\\s*${KEYWORD_GROUP}(?:\\s*[/、&+,，·・和]?\\s*${KEYWORD_GROUP})*${LATIN_ALIAS}\\s*[\\]）)】]?\\s*[:：]\\s*\\S`;

// UI 裡展示的自定義示例，不是內建規則本身（內建規則太長，貼出來沒有參考價值）。
export const LYRIC_STAFF_PATTERN_EXAMPLE = '^(?:作词|作曲|编曲|制作人|混音|母带)\\s*[:：]';

const builtInStaffRegex = new RegExp(BUILT_IN_STAFF_PATTERN, 'i');

// 無冒號的署名寫法（“編曲 某某”“Music by Foo”）：詞表項必須是第一個空白前的整段，後面再跟內容。
// 只給“純音樂提示語旁邊的署名”這類整段判定用，不參與開頭塊的檢測，避免正文裡“鼓 聲音”之類誤傷。
const SPACED_STAFF_REGEX = new RegExp(`^\\s*${KEYWORD_GROUP}(?:\\s*[/、&+,，·・和]\\s*${KEYWORD_GROUP})*\\s+\\S`, 'i');

export const isSpacedStaffLine = (line: Line): boolean => SPACED_STAFF_REGEX.test(line.fullText?.trim() || '');

export const getLyricStaffPatternError = (pattern?: string | null): string | null => {
    const normalized = pattern?.trim() || '';
    if (!normalized) {
        return null;
    }

    try {
        new RegExp(normalized, 'i');
        return null;
    } catch (error) {
        return error instanceof Error ? error.message : 'Invalid regular expression';
    }
};

// 空 pattern = 用內建詞表；填了就整體替換內建規則（位置約束仍然生效）。
export const createStaffCreditMatcher = (pattern?: string | null): ((line: Line) => boolean) => {
    const normalized = pattern?.trim() || '';
    let custom: RegExp | null = null;

    if (normalized) {
        try {
            custom = new RegExp(normalized, 'i');
        } catch {
            custom = null;
        }
    }

    return (line: Line): boolean => {
        const text = line.fullText?.trim() || '';
        if (!text) {
            return false;
        }

        if (custom) {
            return custom.test(text);
        }

        return builtInStaffRegex.test(text) || STAFF_BY_PREFIX.test(text);
    };
};

export interface StaffCreditBlock {
    /** 詞表或結構規則判定為署名的行下標。 */
    staffIndexes: number[];
    /** 塊實際佔據的全部行下標，含塊內和塊尾的分隔符行，以及吸收進來的行。 */
    memberIndexes: number[];
    /**
     * 塊後第一條真正的歌詞行下標；塊後面沒有歌詞時為 null。
     * 檢測階段只在「整首都是署名」時才是 null，吸收階段還可能因為塊吃到陣列末尾而取不到。
     */
    firstLyricIndex: number | null;
    /** 塊之前被容忍跳過的行數（通常是標題行）。 */
    headerLineCount: number;
    /** 吸收進塊的相鄰行下標，升序；detectLeadingStaffBlock 恆為空，由 absorbAdjacentLines 填充。 */
    absorbedIndexes: number[];
}

// 只有符號、標點或裝飾字元的短行（"#"、"//"、"---"），署名塊之間常用來分隔。
const FILLER_REGEX = /^[^\p{L}\p{N}]+$/u;

// 匯出給吸收邏輯複用：塊裡哪幾行算「真正的歌詞」必須只有一個判據，
// 兩邊各判一次遲早會算出不同的 firstLyricIndex。
export const isFillerLine = (line: Line): boolean => {
    const text = line.fullText?.trim() || '';
    return !text || (text.length <= 8 && FILLER_REGEX.test(text));
};

// 詞表永遠列不全樂器和職位（指揮、絞絃琴、斯瓦希里語顧問……），所以詞表只負責起頭，
// 之後靠結構繼續：緊挨著署名行、且是「欄位名＋冒號＋內容」形狀的行同樣算署名。
//
// 欄位名放到 60 字元是因為雙語署名很長（"斯瓦希里語顧問 Swahili Language Consultant"、
// "印第安笛 Native American Flute / 排簫 Pan Flute / 蓋那笛 Quena"），卡在 24 會把整條鏈
// 從中間截斷。放寬的安全邊界不在長度上，而在這條規則本身只作用於開頭塊、必須緊鄰詞表
// 命中、且塊尾至少要連著兩條——正文裡的 "他說：我愛您" 三條都過不了。
// 排除句讀符號：欄位名不會帶句號問號，帶了就是一句話。
const COLON_SHAPED_REGEX = /^[^:：，。！？；…!?]{1,60}[:：]\s*\S/;

export const isColonShaped = (line: Line): boolean => COLON_SHAPED_REGEX.test(line.fullText?.trim() || '');

// 標題行經常佔據第 0 行（"歌名 - 歌手"），所以不能直接從 index 0 起要求命中。
const isHeaderLike = (line: Line, meta: { title?: string; artist?: string }): boolean => {
    const text = line.fullText?.trim() || '';
    if (!text) {
        return true;
    }

    if (/\s[-–—]\s/.test(text)) {
        return true;
    }

    return Boolean(
        (meta.title && text.includes(meta.title.trim())) ||
        (meta.artist && text.includes(meta.artist.trim()))
    );
};

export interface DetectStaffBlockOptions {
    /** 允許跳過的開頭非 staff 行數上限（標題行等）。 */
    maxHeaderLines?: number;
    /** 一個塊至少要有幾條署名行才算數；單行塊留給它原樣顯示更安全。 */
    minStaffLines?: number;
    /** 結構續接生效前，至少需要幾條詞表命中的行來確立「這裡是署名塊」。 */
    minDictionaryHits?: number;
    /** 塊尾靠結構續接進來的行至少要連著幾條；孤零零一條更可能是正文。 */
    minTrailingStructuralRun?: number;
    meta?: { title?: string; artist?: string };
}

interface AcceptedLine {
    index: number;
    /** 詞表直接命中，而不是靠相鄰結構續接進來的。 */
    fromDictionary: boolean;
    /** 這一行之前累積的分隔符行。 */
    leadingFiller: number[];
}

export const detectLeadingStaffBlock = (
    lines: Line[],
    isStaffLine: (line: Line) => boolean,
    options: DetectStaffBlockOptions = {}
): StaffCreditBlock | null => {
    const maxHeaderLines = options.maxHeaderLines ?? 2;
    const minStaffLines = options.minStaffLines ?? 2;
    const minDictionaryHits = options.minDictionaryHits ?? 2;
    const minTrailingStructuralRun = options.minTrailingStructuralRun ?? 2;
    const meta = options.meta ?? {};

    let cursor = 0;
    let headerLineCount = 0;

    while (cursor < lines.length && !isStaffLine(lines[cursor])) {
        if (isFillerLine(lines[cursor])) {
            cursor += 1;
            continue;
        }

        if (headerLineCount >= maxHeaderLines || !isHeaderLike(lines[cursor], meta)) {
            return null;
        }

        headerLineCount += 1;
        cursor += 1;
    }

    if (cursor >= lines.length) {
        return null;
    }

    const accepted: AcceptedLine[] = [];
    let dictionaryHits = 0;
    let pendingFiller: number[] = [];
    let scan = cursor;

    while (scan < lines.length) {
        const line = lines[scan];

        if (isFillerLine(line)) {
            pendingFiller.push(scan);
            scan += 1;
            continue;
        }

        const fromDictionary = isStaffLine(line);
        const isStructural = dictionaryHits >= minDictionaryHits && isColonShaped(line);

        if (!fromDictionary && !isStructural) {
            break;
        }

        if (fromDictionary) {
            dictionaryHits += 1;
        }

        accepted.push({ index: scan, fromDictionary, leadingFiller: pendingFiller });
        pendingFiller = [];
        scan += 1;
    }

    // 塊尾只有一條結構續接進來的行時把它退回去：“他說：我愛您” 和 “指揮 Conductor：X”
    // 在結構上沒有區別，區別在於後者總是成片出現，前者是孤立的一句正文。
    let trailingStructural = 0;
    while (
        trailingStructural < accepted.length &&
        !accepted[accepted.length - 1 - trailingStructural].fromDictionary
    ) {
        trailingStructural += 1;
    }

    if (trailingStructural > 0 && trailingStructural < minTrailingStructuralRun) {
        accepted.length -= trailingStructural;
        pendingFiller = [];
    }

    // 單行塊一律不處理：孤零零一條署名既不會刷屏，誤判的代價卻是刪掉一句真歌詞。
    if (accepted.length < minStaffLines) {
        return null;
    }

    const staffIndexes = accepted.map(entry => entry.index);
    const memberIndexes = accepted.flatMap(entry => [...entry.leadingFiller, entry.index]);

    // 塊尾緊跟的分隔符行隨塊一起處理，否則隱藏署名後會剩下一串孤立的 "#"。
    memberIndexes.push(...pendingFiller);

    const lastMemberIndex = memberIndexes[memberIndexes.length - 1];
    let firstLyricIndex: number | null = null;
    for (let index = lastMemberIndex + 1; index < lines.length; index += 1) {
        if (!isFillerLine(lines[index])) {
            firstLyricIndex = index;
            break;
        }
    }

    return { staffIndexes, memberIndexes, firstLyricIndex, headerLineCount, absorbedIndexes: [] };
};
