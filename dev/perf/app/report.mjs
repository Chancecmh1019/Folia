import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// dev/perf/app/report.mjs
// Writes a folder of results of dev/perf/app/run.mjs as one table in plain Chinese.
//   node dev/perf/app/report.mjs <results folder> <table.md>

const PROFILES = ['host', 'laptop', 'old'];
const PROFILE_LABEL = { host: 'host（不限）', laptop: 'laptop（4 個小核）', old: 'old（2 個小核）' };
const BASELINE_COMMAND = 'node dev/perf/app/run.mjs --baseline';
/** What `run.mjs --baseline --plan` prints with its own settings (3 cold and 5 warm launches, 2 launches of 5 rounds, 2 memory series). */
const BASELINE_MINUTES = 117;

const readJson = file => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
/** A number as the table prints it. (A time a hair under zero, in the frame the input arrived in, is printed as 0, not as "-0".) */
const shown = (value, digits = 0) => (typeof value === 'number' ? value.toFixed(digits).replace(/^-(0(?:\.0+)?)$/, '$1') : '—');

/**
 * "中位數（最小～最大）" of one number of a summary; "—" when it was never measured. `expected` is
 * the count the table gives for the row or the column: a cell that rests on fewer says on how many.
 */
const cell = (summary, name, digits = 0, expected = null) => {
    const entry = summary?.[name];
    if (!entry || entry.median === null || entry.runs === 0) {
        return '—';
    }
    const fewer = expected !== null && typeof entry.runs === 'number' && entry.runs < expected ? `〔${entry.runs} 次〕` : '';
    return `${entry.min === entry.max ? shown(entry.median, digits) : `${shown(entry.median, digits)}（${shown(entry.min, digits)}～${shown(entry.max, digits)}）`}${fewer}`;
};
const runsOf = (summary, name) => summary?.[name]?.runs ?? 0;

/**
 * What a result was meant to hold and does not: launches, start-ups or series that failed while
 * others of the same kind were measured, and single switches or steps that failed inside one.
 * Each entry is `{ what, planned, measured, errors }` (`planned` null for single steps). An empty
 * list: everything that was asked for is there. Used by the runner (what it files as measured only
 * in part) and by the table.
 */
export const shortfalls = (result) => {
    const lost = [];
    if (!result || result.error) {
        return lost;
    }
    Object.entries(result.kinds ?? {}).forEach(([kind, entry]) => {
        if (entry.errors?.length) {
            lost.push({ what: `${kind} start-ups`, planned: entry.runs.length + entry.errors.length, measured: entry.runs.length, errors: entry.errors });
        }
    });
    if (result.failedLaunches?.length) {
        lost.push({ what: 'launches', planned: (result.launches ?? 0) + result.failedLaunches.length, measured: result.launches ?? 0, errors: result.failedLaunches });
    }
    const failedSeries = (result.series ?? []).filter(entry => entry.error);
    if (failedSeries.length) {
        lost.push({ what: 'series', planned: result.series.length, measured: result.series.length - failedSeries.length, errors: failedSeries.map(entry => entry.error) });
    }
    const inside = [...(result.failures ?? []), ...(result.series ?? []).flatMap(entry => entry.failures ?? [])];
    if (inside.length) {
        lost.push({ what: 'single steps', planned: null, measured: null, errors: inside });
    }
    return lost;
};

const LOST_WHAT = { 'cold start-ups': '冷啟動', 'warm start-ups': '熱啟動', launches: '整組的啟動', series: '記憶體的整組' };
/** The same as one bold sentence for the table, or nothing. */
const lostText = (result) => {
    const lost = shortfalls(result);
    if (!lost.length) {
        return '';
    }
    const errorsOf = entry => entry.errors.slice(0, 3).map(text => String(text).replace(/\s+/g, ' ').slice(0, 160)).join('；');
    return `**${lost.map(entry => (entry.planned === null
        ? `有 ${entry.errors.length} 步沒量成：${errorsOf(entry)}`
        : `${LOST_WHAT[entry.what] ?? entry.what}計劃 ${entry.planned} 次，只量成 ${entry.measured} 次，沒量成的：${errorsOf(entry)}`)).join('。')}。**`;
};

/**
 * Growth per round from a series' readings: the slope of the straight line through them, each
 * reading at its own round. With `lateOnly`, through the readings of the second half of the rounds.
 */
const slope = (readings, name, lateOnly = false) => {
    const from = lateOnly ? Math.ceil((readings.length - 1) / 2) : 0;
    const points = readings.map((entry, index) => [index, entry[name]]).filter(([index, value]) => index >= from && typeof value === 'number');
    if (points.length < 3) {
        return null;
    }
    const meanX = points.reduce((sum, [x]) => sum + x, 0) / points.length;
    const meanY = points.reduce((sum, [, y]) => sum + y, 0) / points.length;
    const under = points.reduce((sum, [x]) => sum + (x - meanX) ** 2, 0);
    return under ? points.reduce((sum, [x, y]) => sum + (x - meanX) * (y - meanY), 0) / under : null;
};
/** The same over several series: "median（lowest～highest）". */
const growthCell = (series, readingsName, name, digits, lateOnly = false) => {
    const values = series.map(entry => slope(entry[readingsName] ?? [], name, lateOnly)).filter(value => value !== null).sort((left, right) => left - right);
    if (values.length === 0) {
        return '—';
    }
    const middle = values.length % 2 ? values[values.length >> 1] : (values[values.length / 2 - 1] + values[values.length / 2]) / 2;
    // A series with too few readings of this kind gave no slope: the cell says how many did.
    const fewer = values.length < series.length ? `〔${values.length} 次〕` : '';
    return `${values.length === 1 ? shown(middle, digits) : `${shown(middle, digits)}（${shown(values[0], digits)}～${shown(values[values.length - 1], digits)}）`}${fewer}`;
};

const table = (header, rows) => [
    `| ${header.join(' | ')} |`,
    `| ${header.map((_, index) => (index === 0 ? '---' : '---:')).join(' | ')} |`,
    ...rows.map(row => `| ${row.join(' | ')} |`),
].join('\n');

const DISTURBED = { processors: '處理器被別的程式佔著', 'held processors': '限定的那幾個核被別的程式佔著', 'graphics card': '顯示卡被別的程式佔著', 'frame rate': '視窗沒跟著螢幕的重新整理率', 'no counter lines': '取樣器沒有資料', 'processors not checked at the end': '結束時沒能再查一遍程序限在哪幾個核' };
const disturbedText = list => (list?.length ? list.map(name => DISTURBED[name] ?? name).join('、') : '沒有');

const STARTUP_MILESTONES = [
    ['entryScript', '主程序開始跑指令碼'],
    ['mainScriptEvaluated', 'main.cjs 從頭跑到尾'],
    ['appReady', '主程序就緒（Electron 的 ready）'],
    ['windowCreated', '窗口建好'],
    ['navigationStart', '頁面開始載入'],
    ['firstPaint', '視窗第一次有畫面（啟動畫面的底色）'],
    ['firstScreen', '應用的第一屏掛上頁面'],
    ['firstContentfulPaint', '第一次畫出文字或圖'],
    ['splashGone', '啟動畫面完全消失'],
    ['picturesIn', '首頁的封面到齊'],
    ['homeUsable', '首頁可用（封面到齊，主執行緒安靜滿 1 秒）'],
];

const STARTUP_WHERE = [
    ['electronToEntryScript', 'Electron 自己起來（程序建立到開始跑指令碼）'],
    ['mainScript', '跑 main.cjs（含它 require 的全部模組）'],
    ['mainScriptToReady', 'main.cjs 跑完到 ready'],
    ['readyToWindow', 'ready 到建窗口（建窗口前等的那几步）'],
    ['windowToNavigation', '建視窗到頁面開始載入'],
    ['navigationToFirstScreen', '頁面開始載入到第一屏掛上'],
    ['firstScreenToUsable', '第一屏掛上到首頁可用'],
    ['longTasksBeforeFirstScreen', '第一屏之前，主執行緒被佔住的長任務合計'],
    ['longTasksAfterFirstScreen', '第一屏之后到可用，長任務合計'],
    ['longestTask', '最長的一個長任務'],
    ['modsListTook', '問主程序要模組列表（bootFolium 等的那一步）'],
    ['ipcTimeBeforeFirstScreen', '第一屏之前所有 IPC 在主程序裡花的時間合計'],
    ['recorderMs', '其中量具自己：到首頁可用為止，它在頁面主執行緒上花的時間合計'],
];

const SONG_ROWS = [
    ['titleMs', '新歌名出現'],
    ['soundMs', '第一聲（audio 元素真的在走）'],
    ['lyricMs', '新歌的第一個詞出現（它排在歌的第 0.2 秒）'],
    ['lyricLateMs', '第一個詞晚了多少（它出現的那一幀，歌自己的時鐘走到了第幾毫秒，減去 200）'],
    ['coverMs', '新封面出現'],
    ['sourceSetMs', '其中：新音源交給 audio 元素'],
    ['canPlayMs', '其中：audio 元素說可以播了'],
    ['playCalledMs', '其中：應用呼叫 play()'],
    ['sourceToPlayCalledMs', '音源給了以後，等了多久才調 play()'],
    ['playCalledToCanPlayMs', '調了 play() 以后，audio 元素又過多久才能播'],
    ['longestTaskMs', '期間最長的主執行緒任務'],
    ['frames.p95Ms', '期間幀間隔 p95'],
    ['frames.worstMs', '期間最長的一幀'],
    ['frames.overTwiceFrameTime', '超過兩幀時間的幀數'],
    ['recorder.perFrameWaitingMs', '其中量具自己：還在等上面的東西出現時，它每幀看一遍頁面花的主執行緒時間', 2],
    ['recorder.whileWaitingMs', '其中量具自己：這些幀合計', 1],
];

const SONG_KINDS = [
    ['nextOnPlayer', '在播放頁按下一首 / 上一首（Ctrl+→ / Ctrl+←）'],
    ['playFromHome', '在首頁的專輯頁點播放（同時切到播放頁）'],
    ['firstPlay', '啟動後第一次點播放'],
    ['nextOnHome', '在首頁的專輯頁按下一首 / 上一首（應用會自己切到播放頁）'],
];

const SWITCH_LABEL = {
    homeToPlayer: '首頁 → 播放頁',
    playerToHome: '播放頁 → 首頁',
    openSettings: '開啟設定',
    closeSettings: '關掉設定',
    openSearch: '搜索（在搜尋框按回車）',
    closeSearch: '關掉搜尋頁',
    homeToCollection: '首頁 → 專輯頁',
    collectionToHome: '專輯頁 → 首頁',
    homeToLattice: '首頁 → 歌單牆',
    latticeToHome: '歌單牆 → 首頁',
};

const POINT_LABEL = ['啟動後空閒 30 秒（沒有回收）', '在播放頁放了 60 秒（沒有回收）', '換了 20 次歌（剛回收過頁面的 JS 堆）', '切了 20 輪頁面（剛回收過頁面的 JS 堆）', '回到首頁，暫停，空閒 20 秒，再回收一次頁面的 JS 堆之后'];

export const writeAppReport = (folder, file) => {
    const setup = readJson(path.join(folder, '_setup.json'));
    const run = readJson(path.join(folder, '_run.json'));
    const last = run?.runs?.[run.runs.length - 1] ?? null;
    const load = (profile, area) => readJson(path.join(folder, profile, `${area}.json`));
    const have = PROFILES.filter(profile => fs.existsSync(path.join(folder, profile)));
    const lines = [];
    const push = (...text) => lines.push(...text, '');

    const isTrial = last ? last.trial !== false : true;
    push(`# ${isTrial ? '應用試跑' : '應用底數'}：啟動、換歌、切頁面、記憶體`);
    if (isTrial) {
        push('**這是試跑的數，不是底數。** 量的時候這臺電腦有人在用，別的程式也在跑。這些數只用來看量具能不能用、各項大概在什麼量級，不能拿來判斷一次改動是變快還是變慢。');
        push(`底數要等電腦空著的時候量，一條命令：\`${BASELINE_COMMAND}\`。它約跑 ${BASELINE_MINUTES} 分鐘，開始前會先說要多久，電腦忙的時候不會開始。`);
    }
    /** Whether a result file was written by the folder's last run: told by the run it names, or (files of the first version of the tool) by its commit. */
    const fromLastRun = result => !result || !last || (result.run ? result.run === last.startedAt : result.commit === last.commit);
    /** Per profile, under a section: what failed altogether, what an earlier run left in the folder, and what is missing from a result. */
    const notesOf = (what, profile, result, { withError = true } = {}) => [
        withError && result?.error ? `**${profile} 的${what}没量成：${String(result.error).replace(/\s+/g, ' ').slice(0, 300)}**` : '',
        fromLastRun(result) ? '' : `**${profile} 的${what}不是最後這次執行量的：是提交 \`${String(result.commit ?? '?').slice(0, 8)}\`${result.run ? `、開始於 ${result.run} ` : ' '}的那次執行留下的。**`,
        lostText(result) && `${profile} 的${what}：${lostText(result)}`,
    ].filter(Boolean).join(' ');
    const pushNotes = (what, results, options) => have.map(profile => notesOf(what, profile, results[profile], options)).filter(Boolean).forEach(text => push(text));

    if (last) {
        const partial = (last.partial ?? []).map(entry => entry.name);
        push(`量的是提交 \`${(last.commit ?? '').slice(0, 8)}\`${last.dirty ? '（工作區還有沒提交的改動）' : ''}，開始於 ${last.startedAt}，${last.finished ? '跑完了' : '**沒有跑完**'}。命令：\`${last.commandLine}\`。${last.failed.length ? `**沒量成的：${last.failed.join('、')}。**` : ''}${partial.length ? `**只量成一部分的：${partial.join('、')}（少了什麼寫在各節裡）。**` : ''}${last.notPlaced ? `**結果資料夾沒能改成正式的名字，還在 ${path.basename(folder)}。**` : ''}`);
        const earlier = have.flatMap(profile => ['startup', 'songs', 'pages', 'memory'].filter(area => !fromLastRun(load(profile, area))).map(area => `${profile}/${area}`));
        if (run.runs.length > 1 || earlier.length) {
            push(`這個資料夾被用過 ${run.runs.length} 次。更早的執行：${run.runs.slice(0, -1).map(entry => `提交 \`${(entry.commit ?? '').slice(0, 8)}\`，開始於 ${entry.startedAt}，量了 ${(entry.measured ?? []).join('、') || '（沒有）'}`).join('；') || '（沒有記下來）'}。${earlier.length ? `**下面這些不是最後這次執行量的，各節裡標了出來：${earlier.join('、')}。「先看這幾個數」裡用到它們的也一樣。**` : '下面的數都是最後這次執行量的。'}`);
        }
    }
    if (setup) {
        push(`電腦：${setup.machine.cpuName}，${setup.machine.logicalProcessors} 個邏輯處理器，${setup.machine.memoryGb} GB 記憶體，${setup.machine.videoCard}，屏幕 ${setup.machine.screen}。應用：Electron 加上 \`vite build\` 的正式建置（${setup.build.dist.files} 個檔案，指令碼共 ${(setup.build.dist.jsBytes / 1048576).toFixed(1)} MB）。窗口 1920×1080，縮放 1，放在屏幕外面，不出聲。`);
        push(`曲庫：${setup.library.songs} 首 96 秒的歌，分在 ${setup.library.albums} 張專輯裡，每首帶歌詞、翻譯和自己的封面；量記憶體時再加 ${setup.library.sketches} 首 2 秒的短曲（${setup.library.sketchAlbums} 張專輯）。全部是算出來的，沒有真的音樂。`);
    }

    const startupOf = profile => readJson(path.join(folder, profile, 'startup.json'))?.kinds?.warm?.summary;
    const songsOf = profile => readJson(path.join(folder, profile, 'songs.json'))?.summary?.nextOnPlayer;
    const memoryOf = profile => readJson(path.join(folder, profile, 'memory.json'))?.summary;
    const each = (read, name, digits = 0) => have.map(profile => `${profile} ${shown(read(profile)?.[name]?.median, digits)}`).join('，');
    push('## 先看這幾個數');
    push([
        `- 平常開啟應用，到首頁可用（毫秒）：${each(startupOf, 'milestones.homeUsable')}。其中到窗口建好：${each(startupOf, 'milestones.windowCreated')}。`,
        `- 在播放頁按下一首，到第一聲（毫秒）：${each(songsOf, 'soundMs')}；到新歌名出現：${each(songsOf, 'titleMs')}。`,
        `- 全部程序的私有記憶體（MB），啟動後空閒時：${each(memoryOf, 'point1.processes.total.private')}；換 20 次歌、切 20 輪頁面之後：${each(memoryOf, 'point4.processes.total.private')}；回到首頁回收之後：${each(memoryOf, 'point5.processes.total.private')}。`,
    ].join('\n'));

    push('## 怎麼讀這張表');
    push([
        '- 三檔是同一臺電腦上的三種限制：`host` 不限；`laptop` 把應用的所有程序限制在 4 個小核上；`old` 限制在 2 個小核上。用來看在普通電腦上大概什麼樣。',
        '- 每格是「中位數（最小～最大）」。同一件事量了幾次寫在表頭（切頁面寫在「次數」那一列）。兩次改動之間的差別，比這個「最小～最大」的範圍還小，就不算差別。',
        '- 一格後面帶〔n 次〕的，是這一格只有 n 次量到了數，比表頭或「次數」那一列寫的少。',
        '- 時間的單位都是毫秒，記憶體是 MB。「—」是一次也沒量到。',
        '- 應用被關在一個臨時資料夾裡跑，**連不上網**。走到聯網那一步的地方，請求是立刻失敗的，真聯網會更慢。所以凡是標了「下限」的數，真實使用只會比它大。',
    ].join('\n'));

    // ---------------------------------------------------------------------------------------------
    push('## 1 啟動');
    push('從 Windows 建立應用程序那一刻算起，到下面每件事發生，各是多少毫秒。「熱」是平常再開啟。「冷」是先清掉上一次啟動留下的顯示卡快取（編譯好的著色器）和網路響應快取再開啟；**指令碼在冷和熱裡都要重新編譯**（頁面是從 file:// 載入的，Chromium 不給它存編譯好的指令碼），所以冷和熱只差在顯示卡快取上，「冷」不等於應用更新之後第一次開啟。曲庫是那 24 首歌，停在首頁的「資料夾」頁。');
    const startup = Object.fromEntries(have.map(profile => [profile, load(profile, 'startup')]));
    const startupColumns = have.flatMap(profile => ['cold', 'warm'].filter(kind => startup[profile]?.kinds?.[kind]?.runs?.length).map(kind => ({ profile, kind, summary: startup[profile].kinds[kind].summary, runs: startup[profile].kinds[kind].runs.length })));
    if (startupColumns.length) {
        const header = ['到這件事發生（毫秒）', ...startupColumns.map(column => `${column.profile} ${column.kind === 'cold' ? '冷' : '熱'}（${column.runs} 次）`)];
        push(table(header, STARTUP_MILESTONES.map(([name, label]) => [label, ...startupColumns.map(column => cell(column.summary, `milestones.${name}`, 0, column.runs))])));
        push('時間花在哪（每一行是一段的長度，毫秒）：');
        push(table(header.map((text, index) => (index === 0 ? '这一段' : text)), STARTUP_WHERE.map(([name, label]) => [label, ...startupColumns.map(column => cell(column.summary, `where.${name}`, ['modsListTook', 'ipcTimeBeforeFirstScreen', 'recorderMs'].includes(name) ? 1 : 0, column.runs))])));
        const sample = startupColumns.find(column => column.kind === 'warm') ?? startupColumns[0];
        const firstRun = startup[sample.profile].kinds[sample.kind].runs[0];
        push(`main.cjs 里最慢的几个 require（${sample.profile} ${sample.kind === 'cold' ? '冷' : '热'}，第 1 次）：${firstRun.detail.slowestRequires.slice(0, 6).map(entry => `\`${entry.request.replace(/^.*node_modules[\\/]/, '').replace(/\\/g, '/')}\` ${entry.ms} 毫秒`).join('，')}。`);
        push(`启动时页面载入了 ${firstRun.where.scriptsLoaded} 个脚本文件，共 ${(firstRun.where.scriptBytesLoaded / 1048576).toFixed(2)} MB；最大的几个：${firstRun.detail.scripts.slice(0, 6).map(script => `\`${script.name.replace('assets/', '')}\` ${(script.bytes / 1024).toFixed(0)} KB`).join('，')}。`);
        push(`註冊了的 service worker：${firstRun.where.serviceWorkers} 個。首頁上的圖要到齊才算可用：算可用的那一刻窗口裡有幾張（括號裡是各次啟動的最少到最多），${startupColumns.map(column => `${column.profile} ${column.kind === 'cold' ? '冷' : '熱'} ${cell(column.summary, 'where.picturesShown')}`).join('，')}；要等夠 ${shown(firstRun.where.picturesWanted)} 張（備好檔案時數出來的）。`);
        push(`启动时被拦下的联网请求（这一步在真联网时要花时间，所以「主进程就绪」之后和联网有关的事都是**下限**）：${Object.entries(firstRun.detail.refused).map(([host, count]) => `${host.replace(/^\w+ /, '')}（${count} 次）`).join('，') || '没有'}。`);
        push(`有沒有受打擾：${have.map(profile => `${profile} ${disturbedText(startup[profile]?.disturbedBy)}`).join('；')}。`);
    } else {
        push('沒有量成。');
    }
    pushNotes('啟動', startup);

    // ---------------------------------------------------------------------------------------------
    push('## 2 換歌');
    push('從按鍵或點選那一刻算起（事件自己帶的時間），到下面每件事第一次成立的那一幀。歌都是本地的 WAV，從本地歌換到本地歌。新歌名、第一個詞、新封面的「出現」，是它在播放頁上了、而且首頁那一層已經淡到一半以下（或者已經不在）的那一幀：從首頁的專輯頁開始的那幾種，播放頁起初是被首頁蓋著的。');
    const songs = Object.fromEntries(have.map(profile => [profile, load(profile, 'songs')]));
    SONG_KINDS.forEach(([kind, label]) => {
        const columns = have.filter(profile => songs[profile]?.summary?.[kind]);
        if (!columns.length) {
            return;
        }
        push(`### ${label}`);
        const rows = SONG_ROWS.filter(([name]) => columns.some(profile => songs[profile].summary[kind][name]));
        push(table(['毫秒', ...columns.map(profile => `${profile}（${runsOf(songs[profile].summary[kind], 'soundMs')} 次）`)],
            rows.map(([name, text, digits = 0]) => [text, ...columns.map(profile => cell(songs[profile].summary[kind], name, digits, runsOf(songs[profile].summary[kind], 'soundMs')))])));
    });
    have.forEach((profile) => {
        const medians = songs[profile]?.launchMedians?.nextOnPlayer?.soundMs;
        if (medians && medians.length > 1) {
            push(`${profile} 檔量了 ${medians.length} 次啟動，每次啟動自己的中位數（播放頁按下一首到第一聲）：${medians.map(value => shown(value)).join('、')} 毫秒。兩次啟動之間的差別比一次啟動裡面幾次之間的大，比較改動前後要看這個。`);
        }
    });
    pushNotes('換歌', songs);
    if (have.some(profile => songs[profile]?.summary)) {
        push(`換歌這條路上沒有聯網的請求被攔（歌有本地歌詞和封面，不去網上匹配）；如果一首歌沒有歌詞或封面，應用會去網上找，那時這些數是**下限**。有沒有受打擾：${have.map(profile => `${profile} ${disturbedText(songs[profile]?.disturbedBy)}`).join('；')}。`);
    }

    // ---------------------------------------------------------------------------------------------
    push('## 3 切頁面');
    push('從點選或按鍵那一刻算起。切的時候有一首歌在放。');
    push([
        '- 「第一幀」：開啟一個頁面（首頁→播放頁、開啟設定、搜索、首頁→專輯頁、首頁→歌單牆、播放頁→首頁）時，是新頁面第一次出現的那一幀；退回下面的頁面（關掉設定、關掉搜尋頁、專輯頁→首頁、歌單牆→首頁）時，是蓋在上面的那個頁面開始動或開始變淡的那一幀。',
        '- 「內容到齊」：新頁面要用的東西也到了（比如首頁的封面都載入了）。不用等東西的切換是「—」。',
        '- 「停穩」：被盯著的那個頁面（開啟時是新頁面，退回時是離開的那個頁面）最後一次變位置、大小、透明度的時刻。每次至少錄 2.5 秒；錄到最後 200 毫秒它還在變的那一次沒有這個數，這一格後面的〔n 次〕就是有數的次數。',
        '- 幀間隔算到最後一次看到它變為止。',
    ].join('\n'));
    const pages = Object.fromEntries(have.map(profile => [profile, load(profile, 'pages')]));
    have.forEach((profile) => {
        const result = pages[profile];
        if (!result) {
            return;
        }
        push(`### ${PROFILE_LABEL[profile]}`);
        if (result.error) {
            push(notesOf('切頁面', profile, result));
            return;
        }
        // 內容到齊 only exists for the switches that wait for something: no count is expected of the others.
        push(table(['切換', '次數', '第一幀', '內容到齊', '停穩', '最長任務', '幀間隔 p95', '最長一幀', '超兩幀時間的幀數'],
            result.switches.map(entry => [
                SWITCH_LABEL[entry.id] ?? entry.id,
                String(entry.runs.length),
                cell(entry.summary, 'firstFrameMs', 0, entry.runs.length),
                cell(entry.summary, 'contentMs', 0, entry.runs.some(one => one.contentMs !== null) ? entry.runs.length : null),
                cell(entry.summary, 'settledMs', 0, entry.runs.length),
                cell(entry.summary, 'longestTaskMs', 0, entry.runs.length),
                cell(entry.summary, 'frames.p95Ms', 1, entry.runs.length),
                cell(entry.summary, 'frames.worstMs', 0, entry.runs.length),
                cell(entry.summary, 'frames.overTwiceFrameTime', 0, entry.runs.length),
            ])));
        // One value for every launch the series was taken in.
        const launches = result.ofEachLaunch ?? [result];
        push(`空閒時視窗每秒 ${launches.map(launch => shown(launch.idleFrameRate)).join('、')} 幀（螢幕的一幀是 ${setup ? (1000 / setup.machine.screenRefreshRate).toFixed(1) : '?'} 毫秒，「超兩幀時間」就是超過它的兩倍）。切頁面的時候應用佔顯示卡 3D 引擎 ${launches.map(launch => shown(launch.gpuPercent, 1)).join('、')}%${launches.length > 1 ? `（${launches.length} 次啟動各一個數）` : ''}。受打擾：${disturbedText(result.disturbedBy)}。`);
        const notes = notesOf('切頁面', profile, result);
        if (notes) {
            push(notes);
        }
    });
    push('搜尋會去問線上平臺，這裡連不上網，所以「搜索」那一行只有本地結果，是**下限**。「最長任務」寫 0 的意思是沒有超過 50 毫秒的任務（瀏覽器只報 50 毫秒以上的）。');

    // ---------------------------------------------------------------------------------------------
    push('## 4 記憶體');
    push('每一檔是一次單獨的啟動（記憶體的讀數受同一次啟動裡先前做過什麼影響，所以不和別的測量混在一起）。曲庫是 324 首。五個固定的點各讀一次：');
    const memory = Object.fromEntries(have.map(profile => [profile, load(profile, 'memory')]));
    have.forEach((profile) => {
        const result = memory[profile];
        if (!result) {
            return;
        }
        const seriesCount = result.series.filter(entry => !entry.error).length;
        push(`### ${PROFILE_LABEL[profile]}（${seriesCount} 次）`);
        const notes = notesOf('記憶體', profile, result);
        if (notes) {
            push(notes);
        }
        if (result.error) {
            return;
        }
        const point = index => `point${index + 1}`;
        push(table(['在這個時候', '全部程序 私有記憶體', '全部程序 工作集', '頁面程序 私有記憶體', '顯示卡程序 私有記憶體', '視訊記憶體', 'JS 堆（在用）', 'DOM 節點', '事件監聽器'],
            POINT_LABEL.map((label, index) => [
                label,
                cell(result.summary, `${point(index)}.processes.total.private`, 0, seriesCount),
                cell(result.summary, `${point(index)}.processes.total.workingSet`, 0, seriesCount),
                cell(result.summary, `${point(index)}.processes.renderer.private`, 0, seriesCount),
                cell(result.summary, `${point(index)}.processes.gpuProcess.private`, 0, seriesCount),
                cell(result.summary, `${point(index)}.processes.videoMemory`, 0, seriesCount),
                cell(result.summary, `${point(index)}.page.jsHeapUsed`, 1, seriesCount),
                cell(result.summary, `${point(index)}.page.domNodes`, 0, seriesCount),
                cell(result.summary, `${point(index)}.page.listeners`, 0, seriesCount),
            ])));
        push('強制回收只回收頁面主執行緒的 JS 堆：worker、主程序、顯示卡程序的都不回收，程序的私有記憶體在回收之後也不會馬上還給系統。所以上表里只有后三列（JS 堆、DOM 節點、事件監聽器）在第 3、4、5 點是「還被拿著不放的」；私有記憶體、工作集和視訊記憶體在每個點都還含著沒還回去的。');
        push('每做一輪漲多少（把各輪的讀數連成一條直線，取它的斜率）。每個讀數前都回收過頁面的 JS 堆，所以前三列漲的是頁面還拿著不放的；後三列是程序的數，含著別的程序沒回收的。「后半段」只用後一半輪次的讀數：換歌是在一張專輯的 4 首歌裡來回，頭幾輪在填快取，全程的斜率會把填快取算成漲；後半段還在漲的才是每多做一輪真的多佔的。');
        push(table(['每一輪漲', '回收后的 JS 堆（MB）', 'DOM 節點（個）', '事件監聽器（個）', '頁面程序私有記憶體（MB）', '全部程序私有記憶體（MB）', '視訊記憶體（MB）'],
            [['songReadings', '每換一次歌，全程', false], ['songReadings', '每換一次歌，后半段', true], ['pageReadings', '每切一輪頁面（6 次切換），全程', false], ['pageReadings', '每切一輪頁面，后半段', true]].map(([name, label, lateOnly]) => {
                const good = result.series.filter(entry => !entry.error);
                return [
                    label,
                    growthCell(good, name, 'jsHeapHeld', 3, lateOnly),
                    growthCell(good, name, 'domNodes', 1, lateOnly),
                    growthCell(good, name, 'listeners', 1, lateOnly),
                    growthCell(good, name, 'rendererPrivate', 2, lateOnly),
                    growthCell(good, name, 'totalPrivate', 2, lateOnly),
                    growthCell(good, name, 'videoMemory', 2, lateOnly),
                ];
            })));
        push(`程序記憶體每 5 輪讀一次，所以后三列全程只有 5 個點、后半段只有 3 個點。受打擾：${disturbedText(result.disturbedBy)}。`);
    });

    // ---------------------------------------------------------------------------------------------
    const truth = readJson(path.join(folder, 'truth.json'));
    push('## 5 量具准不准');
    if (truth) {
        push(`做法：同樣的換歌（${truth.profile} 檔，播放頁上按下一首，各 ${truth.runsEach} 次），一組照常，另一組在按鍵之後從頁面外面把主執行緒佔住 ${truth.heldMs} 毫秒。量出來的數應該漲這麼多：`);
        push(table(['毫秒', '照常', `占住 ${truth.heldMs} 毫秒`, '漲了'], [
            ['第一聲', shown(truth.nextOnPlayer.soundMs.plain), shown(truth.nextOnPlayer.soundMs.held), shown(truth.nextOnPlayer.soundMs.rise)],
            ['新歌名出現', shown(truth.nextOnPlayer.titleMs.plain), shown(truth.nextOnPlayer.titleMs.held), shown(truth.nextOnPlayer.titleMs.rise)],
            ['新歌的歌詞出現', shown(truth.nextOnPlayer.lyricMs.plain), shown(truth.nextOnPlayer.lyricMs.held), shown(truth.nextOnPlayer.lyricMs.rise)],
            ['新音源交給 audio 元素', shown(truth.nextOnPlayer.sourceSetMs.plain), shown(truth.nextOnPlayer.sourceSetMs.held), shown(truth.nextOnPlayer.sourceSetMs.rise)],
            ['最長的主執行緒任務', shown(truth.nextOnPlayer.longestTaskMs.plain), shown(truth.nextOnPlayer.longestTaskMs.held), shown(truth.nextOnPlayer.longestTaskMs.rise)],
        ]));
        push(`受打擾：${disturbedText(truth.disturbedBy)}。${fromLastRun(truth) ? '' : `**這項校驗不是最後這次執行做的：是提交 \`${String(truth.commit ?? '?').slice(0, 8)}\` 的那次執行留下的。**`}`);
    } else {
        push('這一輪沒有做這項校驗。');
    }
    // What the recorder itself costs (run.mjs --recorder): only when it was measured into this folder.
    const recorder = Object.fromEntries(have.map(profile => [profile, load(profile, 'recorder')]));
    const withRecorder = have.filter(profile => recorder[profile]?.summary);
    if (withRecorder.length) {
        push('量具自己的開銷。同樣的換歌（播放頁上按下一首 / 上一首，同一次啟動裡輪流著來）：一半照常錄，量具每幀看一遍頁面；一半不逐幀看，只留一直開著的事件監聽。audio 元素自己的事件和瀏覽器報的長任務不用看頁面就有，兩種都有，差的就是「逐幀看」加上去的。每格是「照常錄 / 不逐幀看」的中位數（括號裡是最小～最大）：');
        push(table(['毫秒', ...withRecorder.map(profile => `${profile}（各 ${runsOf(recorder[profile].summary.bare, 'playingEventMs')} 次）`)],
            [['sourceSetMs', '新音源交給 audio 元素'], ['playCalledMs', '應用呼叫 play()'], ['playingEventMs', 'audio 元素的 playing 事件'], ['longestTaskMs', '期間最長的主執行緒任務']]
                .map(([name, text]) => [text, ...withRecorder.map(profile => `${cell(recorder[profile].summary.withLooks, name)} / ${cell(recorder[profile].summary.bare, name)}`)])));
        push(`量具自己計的時（照常錄的那一半）：還在等聲音、歌名、歌詞、封面出現的那些幀裡，每幀看一遍花 ${withRecorder.map(profile => `${profile} ${cell(recorder[profile].summary.withLooks, 'recorder.perFrameWaitingMs', 2)}`).join('，')} 毫秒，一次換歌合計 ${withRecorder.map(profile => `${profile} ${cell(recorder[profile].summary.withLooks, 'recorder.whileWaitingMs', 1)}`).join('，')} 毫秒；這些都算在上面各表的時間裡。受打擾：${withRecorder.map(profile => `${profile} ${disturbedText(recorder[profile].disturbedBy)}`).join('；')}。`);
        pushNotes('量具開銷', recorder);
    }

    push('## 6 這些數沒有包括什麼');
    push([
        '- 聲音真的從喇叭出來的那一刻。「第一聲」是 audio 元素開始走的時刻，視窗是靜音的，音效卡那一段沒有量。',
        '- 畫面真的顯示到螢幕上的那一刻。「第一幀」是頁面做出這一幀的時刻，之后合成、上屏還有不到一幀的時間。',
        '- 聯網。線上歌曲、線上歌詞匹配、登入狀態、更新檢查都沒有量。',
        '- 壓縮格式的解碼。測試歌是 WAV，不用解碼；MP3、FLAC 會多一點。',
        '- 使用者自己的設定。量的是新使用者的預設設定：預設的歌詞樣式和背景，模組關著，沒有登入任何平臺。',
        '- 60 Hz 的屏幕。這臺電腦的螢幕不是 60 Hz，幀間隔是按它自己的重新整理率算的。',
    ].join('\n'));

    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${lines.join('\n').trimEnd()}\n`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [folder, file] = process.argv.slice(2);
    if (!folder || !file) {
        console.error('usage: node dev/perf/app/report.mjs <results folder> <table.md>');
        process.exit(1);
    }
    writeAppReport(path.resolve(folder), path.resolve(file));
    console.log(`[perf] table written to ${path.resolve(file)}`);
}
