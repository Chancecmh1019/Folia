// packages/coven/src/catalogue.mjs
// Coven 的代號按古典樂譜編目：一次真跑是一個作品號 Op. n，幹跑是 WoO n（沒有作品號的作品，沒正式發表），
// 執行裡的任務是 No. k，planner 起的名字做標題；範圍用音樂體裁起名；風險級在給人看的地方配速度術語。
// 顯示名給人讀（`Op. 3 No. 2 "lyric-match-sources"`），機器名進分支、檔名和 id（`op3-no2`），兩者在這裡互轉。
// 號只增不回收：放棄的執行、釋放的任務，號都不再用。真跑佔號時除了整合分支還推一個永久的標籤 coven-op<n>，
// 分支合完刪掉以後，別的維護者在別的檢出裡取號也看得到這個號用過。

export const BRANCH_PREFIX = 'coven/';
export const TAG_PREFIX = 'coven-';

const RUN_ID = /^(op|woo)([1-9]\d{0,4})$/;
const TASK_ID = /^((?:op|woo)[1-9]\d{0,4})-no([1-9]\d{0,3})$/;
/** planner 起的標題、範圍名裡體裁後面的標題：小寫字母、數字和連字元。 */
export const TITLE = /^[a-z0-9][a-z0-9-]{0,47}$/;

/** 一次執行的機器名：真跑 op<n>，幹跑 woo<n>。 */
export const runIdOf = ({ dryRun, number }) => `${dryRun ? 'woo' : 'op'}${number}`;

/** @returns {{ kind: 'op'|'woo', number: number } | null} */
export function parseRunId(run) {
    const match = RUN_ID.exec(String(run ?? ''));
    return match ? { kind: /** @type {'op'|'woo'} */ (match[1]), number: Number(match[2]) } : null;
}

export const isRunId = run => parseRunId(run) !== null;

/** 任務的機器名：<執行>-no<k>。 */
export const taskIdOf = (run, number) => `${run}-no${number}`;

/** @returns {{ run: string, number: number } | null} */
export function parseTaskId(task) {
    const match = TASK_ID.exec(String(task ?? ''));
    return match ? { run: match[1], number: Number(match[2]) } : null;
}

export const isTaskId = task => parseTaskId(task) !== null;

/** `op3` → `Op. 3`，`woo2` → `WoO 2`；認不出的原樣返回。 */
export function runLabel(run) {
    const parsed = parseRunId(run);
    if (!parsed) return String(run);
    return parsed.kind === 'op' ? `Op. ${parsed.number}` : `WoO ${parsed.number}`;
}

/**
 * `op3-no2` → `Op. 3 No. 2`，帶標題時 `Op. 3 No. 2 "lyric-match-sources"`；認不出的原樣返回。
 * @param {string} task
 * @param {string|null} [title]
 */
export function taskLabel(task, title = null) {
    const parsed = parseTaskId(task);
    if (!parsed) return String(task);
    return `${runLabel(parsed.run)} No. ${parsed.number}${title ? ` "${title}"` : ''}`;
}

/** 認領評論、PR 正文裡的代號：有任務寫任務，沒有寫執行。 */
export const catalogueLabel = ({ run, task }) => (task ? taskLabel(task) : run ? runLabel(run) : '');

export const integrationBranchOf = run => `${BRANCH_PREFIX}${run}`;
/** 佔號的標籤：不要刪，刪了這個號就可能被再用一次。 */
export const catalogueTagOf = run => `${TAG_PREFIX}${run}`;
export const taskBranchOf = task => `${BRANCH_PREFIX}${task}`;
export const isIntegrationBranch = branch => typeof branch === 'string' && branch.startsWith(BRANCH_PREFIX) && isRunId(branch.slice(BRANCH_PREFIX.length));
export const isTaskBranch = branch => typeof branch === 'string' && branch.startsWith(BRANCH_PREFIX) && isTaskId(branch.slice(BRANCH_PREFIX.length));

/**
 * 下一個作品號：已經用過的名字（遠端和本地的分支、佔號標籤、.coven/runs/ 下的執行記錄）裡同一類的最大號加 1。
 * 名字可以是 `refs/heads/coven/op3`、`refs/tags/coven-op3`、`op3`、`op3.json`、`op3-no2` 這樣的，只看開頭的執行名。
 * @param {string[]} usedNames
 * @param {boolean} dryRun 幹跑數 WoO，真跑數 Op.
 */
export function nextRunNumber(usedNames, dryRun) {
    const kind = dryRun ? 'woo' : 'op';
    let top = 0;
    for (const name of usedNames) {
        const bare = String(name).replace(/^refs\/(?:heads|tags)\//, '').replace(/^coven[/-]/, '');
        const match = /^(op|woo)([1-9]\d{0,4})(?![0-9])/.exec(bare);
        if (match && match[1] === kind) top = Math.max(top, Number(match[2]));
    }
    return top + 1;
}

/** 這次執行裡下一個 No.：已登記任務的最大號加 1（釋放、blocked 的任務也佔著號）。 */
export function nextTaskNumber(run, taskIds) {
    let top = 0;
    for (const id of taskIds) {
        const parsed = parseTaskId(id);
        if (parsed?.run === run) top = Math.max(top, parsed.number);
    }
    return top + 1;
}

/**
 * 範圍名用的音樂體裁，按這次清理的性質挑。範圍名是 `<體裁>` 或 `<體裁>-<標題>`，例如 `fugue-boundaries`。
 * 以後有新的清理性質，往這裡加一個體裁。
 */
export const GENRES = {
    fugue: { label: 'Fugue', use: '理清几个模块之间的依赖：边界违规、循环依赖（基线条目）' },
    etude: { label: 'Étude', use: '机械、重复的格式清理（lint 抑制之类）' },
    variations: { label: 'Variations', use: '同一种改法用在许多处' },
    interlude: { label: 'Interlude', use: '两次大运行之间的零星小修' },
    prelude: { label: 'Prelude', use: '给后面的运行铺路：先挪文件、拆模块' },
    suite: { label: 'Suite', use: '一个功能目录里几类问题打包清理' },
    rondo: { label: 'Rondo', use: '反复出现的老问题再清一遍' },
    sonata: { label: 'Sonata', use: '一个模块较大的结构整理' },
};

/** @returns {{ genre: string, title: string|null } | null} */
export function parseScopeName(name) {
    const match = /^([a-z]+)(?:-(.+))?$/.exec(String(name ?? ''));
    if (!match || !GENRES[match[1]]) return null;
    if (match[2] !== undefined && !TITLE.test(match[2])) return null;
    return { genre: match[1], title: match[2] ?? null };
}

/** `fugue-boundaries` → `Fugue "boundaries"`；認不出的（舊的範圍名）原樣返回。 */
export function scopeLabel(name) {
    const parsed = parseScopeName(name);
    if (!parsed) return String(name);
    return `${GENRES[parsed.genre].label}${parsed.title ? ` "${parsed.title}"` : ''}`;
}

/** 範圍名的格式要求，給報錯用。 */
export const scopeNameHelp = () => `范围名写成 <体裁> 或 <体裁>-<标题>（标题用小写字母、数字和连字符），体裁可选：\n${Object.entries(GENRES).map(([key, genre]) => `  ${key.padEnd(10)} ${genre.label}：${genre.use}`).join('\n')}`;

/** 風險級配的速度術語：越危險越慢。只用在給人看的最終註解上（PR 正文、契約展示、執行總結），檢查和程式碼仍然用 R0–R4。 */
export const TEMPOS = { R0: 'Presto', R1: 'Allegro', R2: 'Andante', R3: 'Adagio', R4: 'Grave' };

/** `R2` → `Andante（R2）`。 */
export const tempoLabel = risk => (TEMPOS[risk] ? `${TEMPOS[risk]}（${risk}）` : String(risk));

/** PR 標題末尾帶上代號：`refactor(stores): …` → `refactor(stores): … [Op. 3 No. 2]`。已經帶了就不重複加。 */
export function titleWithCatalogue(title, task) {
    const tag = `[${taskLabel(task)}]`;
    const trimmed = String(title).trim();
    return trimmed.endsWith(tag) ? trimmed : `${trimmed} ${tag}`;
}
