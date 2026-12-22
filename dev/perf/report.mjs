import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT } from './rig.mjs';
import { BASELINE_COMMAND, LARGE_VIEWPORT, NOISE_SCENARIOS, OUTSIDE_LOAD, SCENARIOS, SCREEN_RATE_SHARE, VIEWPORT, baselinePlan } from './scenarios.mjs';

// dev/perf/report.mjs
// Turns a folder of results from dev/perf/run.mjs into the table people read (in Chinese).
//
//   node dev/perf/report.mjs <results folder> <table.md> [--heading "<a line put at the very top>"]
//
// The folder holds one sub-folder per profile (laptop, old, host, and laptop-<large viewport>),
// one JSON per scenario in each, `_check.json` per profile, `noise.json` / `truth.json` when
// those checks were run, and `_run.json` (which runs wrote into the folder, and whether they
// finished). Whatever is missing is left out of the table; a folder with nothing in it gives a
// page that only says how to take the baseline. A folder without `_run.json`, or with a run in it
// that did not finish, is said so at the top of the table.
//
// The graphics-card classes come from claude-notes/perf/顯示卡換算.md (figures collected from search
// summaries and marked unverified there): this file only applies that table's lines.

const PROFILE_ORDER = ['laptop', 'old', 'host'];
const PROFILE_WORDS = {
    laptop: '所有程序只許用 4 個小核',
    old: '所有程序只許用 2 個小核',
    host: '不限制（只作參照）',
};
const LIMIT_WORDS = { processors: '處理器', 'held processors': '限定的核', 'graphics card': '顯示卡', 'frame rate': '視窗的幀率沒跟著螢幕' };
/** A scenario that ran at less than this share of its profile's empty-page frame rate is marked: its per-frame numbers do not compare with full-rate rows. */
const FULL_RATE_SHARE = 0.95;

/** The lines of 顯示卡換算.md: the share of this RTX 4090 at 1920x1080 and 60 frames a second that each class of graphics can carry. */
const GRAPHICS_CLASSES = [
    [1, 'UHD 620 一檔的老核顯'],
    [2, 'UHD 770'],
    [4, 'Iris Xe'],
    [6, 'Radeon 680M'],
    [10, '核顯吃力'],
    [Infinity, '要獨立顯示卡'],
];

const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const readIfThere = file => (fs.existsSync(file) ? readJson(file) : null);
const fixed = (value, digits = 2) => (typeof value === 'number' && Number.isFinite(value) ? value.toFixed(digits) : '—');
const middle = (result, name) => result?.summary?.[name]?.median;

const readProfile = (folder) => {
    if (!fs.existsSync(folder)) {
        return null;
    }
    const results = {};
    fs.readdirSync(folder).filter(name => name.endsWith('.json') && !name.startsWith('_')).forEach((name) => {
        const result = readJson(path.join(folder, name));
        results[result.scenario.id] = result;
    });
    return { check: readIfThere(path.join(folder, '_check.json')), results };
};

const graphicsClass = (percentAt60) => {
    if (typeof percentAt60 !== 'number') {
        return '—';
    }
    return GRAPHICS_CLASSES.find(([limit]) => percentAt60 <= limit)[1];
};

const disturbedWords = result => (result.disturbed ? `是（${result.disturbedBy.map(limit => LIMIT_WORDS[limit] ?? limit).join('、')}）` : '');

/** A scenario's frame rate as a share of its profile's empty-page frame rate; marked when it is short of full rate. */
const rateWords = (result, emptyRate) => {
    const rate = middle(result, 'frames.perSecond');
    if (typeof rate !== 'number' || !emptyRate) {
        return '—';
    }
    const share = rate / emptyRate;
    return share < FULL_RATE_SHARE ? `**${fixed(share * 100, 0)}%，不滿**` : `${fixed(share * 100, 0)}%`;
};

const TABLE_HEAD = [
    '| 畫面 | 每秒幀數 | 幀率是空頁面的百分之幾 | 每幀指令碼毫秒 | 每幀樣式與佈局毫秒 | 每幀主執行緒合計毫秒 | 每秒主執行緒毫秒（實際幀率下量到的） | 60 Hz 螢幕上每秒主執行緒毫秒，至少（每幀 × 60；括號裡是它佔一秒的百分之幾） | 幀間隔 p95（毫秒） | 長幀數（8 秒內） | 占用 RTX 4090 的百分比（實際幀率下量到的 / 每秒 60 幀時至少） | 按「至少」那個數，最低哪一檔顯示卡帶得動 | 視訊記憶體 MB | 記憶體 MB（合計（頁面程序 / 顯示卡程序）） | 受打擾 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |',
];
const TABLE_COLUMNS = TABLE_HEAD[1].split('|').length - 2;

const scenarioRow = (result, emptyRate) => {
    if (result.error) {
        return `| ${[result.scenario.label, `沒量成：${String(result.error).slice(0, 80)}`, ...new Array(TABLE_COLUMNS - 2).fill('—')].join(' | ')} |`;
    }
    const value = name => middle(result, name);
    return `| ${[
        result.scenario.label,
        fixed(value('frames.perSecond'), 0),
        rateWords(result, emptyRate),
        fixed(value('perFrame.scriptMs')),
        fixed(value('perFrame.styleAndLayoutMs')),
        fixed(value('perFrame.totalMs')),
        fixed(value('perSecond.totalMs'), 0),
        `${fixed(value('perSecondAt60.totalMs'), 0)}（${fixed(value('perFrame.budgetPercent'), 0)}%）`,
        fixed(value('frames.p95Ms'), 1),
        fixed(value('longFrames.count'), 0),
        `${fixed(value('gpu.percent'), 1)}% / ${fixed(value('gpu.percentAt60'), 1)}%`,
        graphicsClass(value('gpu.percentAt60')),
        fixed(value('videoMemoryMb'), 0),
        `${fixed(value('workingSetMb.total'), 0)}（${fixed(value('workingSetMb.renderer'), 0)} / ${fixed(value('workingSetMb.gpuProcess'), 0)}）`,
        disturbedWords(result),
    ].join(' | ')} |`;
};

const NOISE_COLUMNS = [
    ['frames.perSecond', '每秒幀數', 1],
    ['perFrame.scriptMs', '每幀指令碼毫秒', 3],
    ['perFrame.styleAndLayoutMs', '每幀樣式與佈局毫秒', 3],
    ['perFrame.totalMs', '每幀主執行緒合計毫秒', 3],
    ['perSecond.totalMs', '每秒主執行緒毫秒（實際幀率下量到的）', 1],
    ['perSecondAt60.totalMs', '60 Hz 螢幕上每秒主執行緒毫秒，至少', 1],
    ['frames.p95Ms', '幀間隔 p95', 2],
    ['longFrames.count', '長幀數', 0],
    ['gpu.percent', '占用 RTX 4090 的百分比（實際幀率下量到的）', 2],
    ['gpu.percentAt60', '占用 RTX 4090 的百分比（每秒 60 幀時至少）', 2],
    ['videoMemoryMb', '視訊記憶體 MB', 0],
    ['workingSetMb.total', '記憶體 MB', 0],
];

/**
 * What `_run.json` and the result files say about where the numbers come from: lines for the very
 * top of the table. A folder nobody recorded a run for, a run that did not finish and results of
 * more than one commit are each said in bold.
 */
const provenanceLines = (dataDir, results) => {
    const lines = [];
    const runs = readIfThere(path.join(dataDir, '_run.json'))?.runs ?? null;
    if (!runs) {
        lines.push('> **這個資料夾裡沒有 `_run.json`：不知道這些結果是哪一次執行寫的，也不知道那次跑完了沒有。**');
    } else {
        const open = runs.filter(run => !run.finished);
        if (open.length) {
            const why = open.map(run => (run.stoppedBy ? `被 ${run.stoppedBy} 停下` : run.error ? `出錯停下：${String(run.error).slice(0, 80)}` : '沒有寫下結束（被殺掉，或者還在跑）')).join('；');
            lines.push(`> **這個資料夾裡有沒跑完的執行（${why}）：這張表不全，不能當底數。**`);
        }
        const failed = runs.reduce((sum, run) => sum + (run.scenariosFailed ?? 0), 0);
        if (failed) {
            lines.push(`> **有 ${failed} 次沒量成**（表裡寫著「沒量成」的行，或噪聲、校驗裡的某一次）。`);
        }
        lines.push(`> 写进这个文件夹的运行：${runs.map(run => `\`${run.commandLine}\`（${String(run.startedAt).slice(0, 16).replace('T', ' ')} UTC 开始，${run.finished ? '跑完' : '没跑完'}）`).join('；')}。`);
    }
    const offRate = results.filter(result => result.disturbedBy?.includes('frame rate'));
    if (offRate.length) {
        const rates = offRate.map(result => result.emptyFrameRate);
        lines.push(`> **${offRate.length === results.length ? '這些結果' : `其中 ${offRate.length} 個結果`}是在視窗沒跟著螢幕重新整理率的時候量的**（空窗口每秒 ${fixed(Math.min(...rates), 0)}${Math.min(...rates) === Math.max(...rates) ? '' : ` 到 ${fixed(Math.max(...rates), 0)}`} 幀，屏幕每秒刷新 ${offRate[0].screenRefreshRate} 次；螢幕關掉以後就是這樣）。它們「每幀」的數不能和螢幕亮著時量的比。`);
    }
    const commits = [...new Set(results.map(result => (result.commit ? `${result.commit.slice(0, 8)}${result.dirty ? '（當時工作區還有沒提交的改動）' : ''}` : '沒有記下提交')))];
    if (commits.length) {
        lines.push(`> 量的是哪個提交：${commits.join('、')}。${commits.length > 1 ? '**表裡混著不止一份程式碼的結果。**' : ''}`);
    }
    // An empty quoted line between two keeps each statement a paragraph of its own.
    return lines.flatMap((line, index) => (index ? ['>', line] : [line]));
};

const labelOf = id => SCENARIOS.find(scenario => scenario.id === id)?.label ?? id;

/** Writes the table for one folder of results. */
export const writeReport = (dataDir, outFile, { heading } = {}) => {
    const profiles = Object.fromEntries(PROFILE_ORDER.map(name => [name, readProfile(path.join(dataDir, name))]));
    const large = readProfile(path.join(dataDir, `laptop-${LARGE_VIEWPORT.width}x${LARGE_VIEWPORT.height}x${LARGE_VIEWPORT.deviceScale}`));
    const noise = readIfThere(path.join(dataDir, 'noise.json'));
    const truth = readIfThere(path.join(dataDir, 'truth.json'));
    const plan = baselinePlan();
    const measured = PROFILE_ORDER.filter(name => profiles[name] && Object.keys(profiles[name].results).length > 0);
    const anyCheck = PROFILE_ORDER.map(name => profiles[name]?.check).find(Boolean);
    const lines = [];
    const push = (...text) => lines.push(...text);

    // A heading marks a table that is no baseline (a trial run): it is said in the title and first of all.
    push(`# ${heading ? '試跑（不是底數）' : '畫面底數'}：每個歌詞樣式和背景每一幀花多少`, '');
    if (heading) {
        push(`> **${heading}**`, '');
    }
    push('## 怎麼跑出這張表', '');
    push(`電腦空著的時候（沒有遊戲、沒有別的測試在跑），在 ${ROOT.replaceAll(path.sep, '/')} 這個資料夾裡跑這一條命令：`, '', '```', BASELINE_COMMAND, '```', '');
    push(`它一次跑完全部 ${plan.all.length} 個畫面和三檔，大約 ${plan.minutes} 分鐘（有視窗被打擾要重放時更久）。開始前它先說要多久；別的程式佔著處理器或顯示卡時它不開始。螢幕關著的話它會把螢幕點亮，一直亮到跑完（視窗的幀率跟著螢幕走，螢幕關著量出來的數不一樣）。跑的時候資料先寫在 \`claude-notes/perf/data/baseline.partial/\`，全部跑完才改名成 \`baseline/\`（原來的 \`baseline/\` 改名成 \`baseline-replaced-<日期時間>/\`，不會混在一起），再把這張表寫進 \`claude-notes/perf/畫面底數.md\`。`, '');

    if (measured.length === 0) {
        push('## 底數還沒有跑', '', '這裡現在沒有數字。跑完上面那條命令，這個檔案會被整張表替換。', '');
        if (fs.existsSync(dataDir)) {
            // A folder that is there without one result in it: a run that was stopped at its start.
            push(...provenanceLines(dataDir, []), '');
        }
        fs.mkdirSync(path.dirname(outFile), { recursive: true });
        fs.writeFileSync(outFile, `${lines.join('\n')}\n`);
        return;
    }

    push(`数据在 \`${path.relative(path.dirname(outFile), dataDir).replaceAll(path.sep, '/')}/\`，写表的时间 ${new Date().toISOString().slice(0, 16).replace('T', ' ')}（UTC）。`, '');
    push(...provenanceLines(dataDir, [...measured.flatMap(name => Object.values(profiles[name].results)), ...Object.values(large?.results ?? {})]), '');

    // The PC, the engine and the profiles.
    if (anyCheck) {
        const { profile } = anyCheck;
        push('## 這臺電腦和量的方式', '');
        push(`- 電腦：${profile.cpuName}（${profile.logicalProcessors} 個邏輯處理器${profile.hasSlowCores ? `，其中小核是第 ${profile.slowProcessors[0]} 到 ${profile.slowProcessors[profile.slowProcessors.length - 1]} 個` : ''}），記憶體 ${profile.memoryGb} GB，顯示卡 ${profile.videoCard}，屏幕 ${profile.screen}。`);
        push(`- 引擎：專案自己的 Electron（${anyCheck.engine}），顯示卡驅動報的名字：${anyCheck.glRenderer}。`);
        push(`- 畫面大小：${VIEWPORT.width}×${VIEWPORT.height}，縮放 ${VIEWPORT.deviceScale}。窗口放在屏幕外面，不搶焦點，靜音。`);
        const offScreenRate = anyCheck.disturbedBy?.includes('frame rate');
        push(`- 實際幀率：空頁面每秒 ${fixed(anyCheck.emptyPage.framesPerSecond, 0)} 幀（幀間隔 p95 ${fixed(anyCheck.emptyPage.p95Ms, 1)} 毫秒），${offScreenRate ? `**沒有跟著這塊螢幕的重新整理率走（屏幕每秒刷新 ${profile.screenRefreshRate} 次；螢幕關掉以後就是這樣）**` : '跟這塊螢幕的重新整理率走'}。沒有找到不改渲染方式就讓視窗每秒只出 60 幀的辦法，所以表裡先給「每一幀」的數，再給兩個「每秒」的數。`);
        push('- 「每秒主執行緒毫秒（實際幀率下量到的）」是 DevTools 的原始數除以時間，沒有假設。「60 Hz 屏幕上每秒，至少」是每幀的數 × 60：按時間而不是按幀做的活（每句歌詞、每個字做一次的，定時器，自己有幀率的畫布）在這裡被比 60 更多的幀攤薄了，所以它只是下限。60 Hz 螢幕上真正要花的在這兩個數之間。幀率不到 60 的行，這兩個數大小反過來，真正的數仍在兩者之間。顯示卡佔用的兩個數同理：實際幀率下量到的，和 × 60 ÷ 實際幀率（至少）。');
        push(`- 「幀率是空頁面的百分之幾」低于 ${FULL_RATE_SHARE * 100}% 的行標了「不滿」：這個畫面自己把幀率拉低了，同樣的活攤到的幀數和滿幀率的行不一樣，它「每幀」的幾列不能和滿幀率的行比，要比就比「每秒主執行緒毫秒（實際幀率下量到的）」。空頁面的幀率來自同一檔的 \`_check.json\`；沒有它的檔這一列是「—」。`);
        push(`- 每個畫面單獨啟動一次引擎、載入一次頁面，放同一段歌（第 40 到 48 秒）三遍，表裡是三遍的中位數。之後單獨重跑一個畫面，和它在這一輪裡的條件一樣。`);
        push(`- 「受打擾」：量的時候別的程式佔了超過 ${OUTSIDE_LOAD.ofAllProcessors * 100}% 的全部處理器，或超過 ${OUTSIDE_LOAD.ofHeldProcessors * 100}% 的限定的核，或它們的顯示卡 3D 佔用超過 ${OUTSIDE_LOAD.gpuPercent}%。被打擾的視窗會重放，最多多放 4 遍；還是躲不開的畫面在最後一列標出來，它的數不能當底數用。另一种是「視窗的幀率沒跟著螢幕」：空視窗每秒出的幀不到螢幕重新整理率的 ${SCREEN_RATE_SHARE * 100}%（螢幕關掉以後，視窗改由定時器帶著走，這臺電腦上是每秒 128 幀），這樣量出來的「每幀」的數和螢幕亮著時量的不是一回事。`);
        push('');
        push('## 三檔', '');
        push('| 檔 | 條件 | 單執行緒基準（毫秒）：7 次的中位數 / 最快一次 | 比 host 慢几倍（按中位數） | 檢查時受打擾 |', '| --- | --- | --- | --- | --- |');
        const hostMedian = profiles.host?.check?.benchmark.medianMs;
        PROFILE_ORDER.forEach((name) => {
            const check = profiles[name]?.check;
            if (!check) {
                return;
            }
            const held = check.profile.heldProcessors ? `（第 ${check.profile.heldProcessors.join('、')} 個邏輯處理器）` : '';
            push(`| ${name} | ${PROFILE_WORDS[name]}${held} | ${fixed(check.benchmark.medianMs, 0)} / ${fixed(check.benchmark.bestMs, 0)} | ${hostMedian ? fixed(check.benchmark.medianMs / hostMedian, 2) : '沒有 host 可比'} | ${check.disturbed ? `是（${check.disturbedBy.map(limit => LIMIT_WORDS[limit] ?? limit).join('、')}）` : ''} |`);
        });
        push('', '一檔就是「只許用哪幾個核」，別的什麼都不加（以前 old 檔還用 DevTools 把主執行緒降速 2 倍，現在不用了：那個降速自己佔掉大半個核，又壓不慢短任務）。一檔有多慢，看「單執行緒基準」這一列：在一臺真機器上開啟這個頁面跑同一段基準，時間和哪一檔接近，那一檔就相當於那臺機器。', '');
        push('限核只能壓處理器。顯示卡壓不了，所以量的是它被占了百分之几（Windows 自己的「GPU Engine」計數器，3D 引擎），再按 `顯示卡換算.md` 那張表折成別的顯示卡。', '');
    }

    // Noise and the two checks.
    push('## 噪聲和校驗', '');
    if (noise) {
        const ids = NOISE_SCENARIOS.filter(id => noise.scenarios[id]);
        push(`同一個畫面重新啟動、重量 ${noise.runsEach} 次，下面是各次結果裡最大的減最小的（括號裡是它佔中位數的百分之幾）。${noise.profile} 檔。${noise.failedRuns ? `**有 ${noise.failedRuns} 次沒量成，沒算在裡面。**` : ''}${noise.disturbedRuns ? `**${noise.disturbedRuns} 次是在受打擾時量的，這組噪聲偏大，不能當空閒時的噪聲用。**` : ''}`, '');
        push(`| 列 | ${ids.map(id => `${labelOf(id)}：中位數 | 最大減最小`).join(' | ')} |`, `| --- | ${ids.map(() => '--- | ---').join(' | ')} |`);
        NOISE_COLUMNS.forEach(([name, words, digits]) => {
            push(`| ${words} | ${ids.map((id) => {
                const entry = noise.scenarios[id][name];
                return entry ? `${fixed(entry.median, digits)} | ${fixed(entry.spread, digits)}（${fixed(entry.spreadPercent, 0)}%）` : '— | —';
            }).join(' | ')} |`);
        });
        push('', '改動前後的差比這裡的「最大減最小」還小，就不能說變快了。', '');
    } else {
        push('噪聲還沒有量（`node dev/perf/run.mjs --noise`）。', '');
    }
    if (truth) {
        push(`- 量得准不准：從頁面外面給每一幀加 ${truth.addedMsPerFrame} 毫秒的空轉，「每幀指令碼毫秒」從 ${fixed(truth.scriptMsPerFrame.plain, 3)} 變成 ${fixed(truth.scriptMsPerFrame.withBusyLoop, 3)}，多了 ${fixed(truth.scriptMsPerFrame.rise, 3)} 毫秒（應該多 ${truth.addedMsPerFrame}）。幀率從每秒 ${fixed(truth.framesPerSecond.plain, 0)} 幀變成 ${fixed(truth.framesPerSecond.withBusyLoop, 0)} 幀。${truth.disturbed ? '量的時候受打擾。' : ''}`);
    }
    const heaviestGpu = measured.flatMap(name => Object.values(profiles[name].results)).filter(result => !result.error)
        .sort((left, right) => middle(right, 'gpu.percent') - middle(left, 'gpu.percent'))[0];
    if (anyCheck && heaviestGpu) {
        push(`- 顯示卡計數器是活的：空頁面讀到 ${fixed(anyCheck.emptyPage.gpuPercent, 2)}%，讀數最高的畫面（${heaviestGpu.scenario.label}，${heaviestGpu.profile} 檔）讀到 ${fixed(middle(heaviestGpu, 'gpu.percent'), 1)}%。`);
    }
    push('');

    // One table per profile, all in the laptop table's order: the costliest main thread first.
    const orderSource = profiles[measured[0]].results;
    const order = Object.values(orderSource)
        .sort((left, right) => (middle(right, 'perFrame.totalMs') ?? -1) - (middle(left, 'perFrame.totalMs') ?? -1))
        .map(result => result.scenario.id);
    measured.forEach((name) => {
        const { results, check } = profiles[name];
        const ids = [...order.filter(id => results[id]), ...Object.keys(results).filter(id => !order.includes(id))];
        const disturbedCount = ids.filter(id => results[id].disturbed).length;
        const emptyRate = check?.emptyPage.framesPerSecond;
        const shortCount = emptyRate ? ids.filter(id => middle(results[id], 'frames.perSecond') < emptyRate * FULL_RATE_SHARE).length : 0;
        push(`## ${name} 檔：${PROFILE_WORDS[name]}`, '');
        push(`${ids.length} 個畫面，按 ${measured[0]} 檔的「每幀主執行緒合計毫秒」從大到小排。${disturbedCount ? `**其中 ${disturbedCount} 個受打擾。**` : '沒有受打擾的。'}${emptyRate ? `這一檔空頁面每秒 ${fixed(emptyRate, 0)} 幀；${shortCount ? `**${shortCount} 個畫面幀率不滿，它們「每幀」的幾列不能和滿幀率的行比。**` : '沒有幀率不滿的。'}` : '這一檔沒有空頁面的幀率（跑的時候沒帶 --check），哪些行幀率不滿標不出來。'}`, '');
        push(...TABLE_HEAD);
        ids.forEach(id => push(scenarioRow(results[id], emptyRate)));
        push('');
    });

    if (large && profiles.laptop) {
        const basePixels = VIEWPORT.width * VIEWPORT.height * VIEWPORT.deviceScale ** 2;
        const largePixels = LARGE_VIEWPORT.width * LARGE_VIEWPORT.height * LARGE_VIEWPORT.deviceScale ** 2;
        push('## 顯示卡佔用隨畫素數怎麼漲（laptop 檔，顯示卡佔用最高的十個畫面）', '');
        push(`小的是 ${VIEWPORT.width}×${VIEWPORT.height} 縮放 ${VIEWPORT.deviceScale}（${fixed(basePixels / 1e6, 1)} 百万像素），大的是 ${LARGE_VIEWPORT.width}×${LARGE_VIEWPORT.height} 縮放 ${LARGE_VIEWPORT.deviceScale}（${fixed(largePixels / 1e6, 1)} 百万像素，${fixed(largePixels / basePixels, 1)} 倍）。占用都是按每秒 60 幀折算的（至少）；大畫面幀率掉得多的行，折算掉的也多，倍數只能當下限看。`, '');
        push('| 畫面 | 小畫面佔用（至少） | 大畫面佔用（至少） | 漲了幾倍 | 大畫面每秒幀數 | 大畫面視訊記憶體 MB | 受打擾 |', '| --- | --- | --- | --- | --- | --- | --- |');
        Object.values(large.results).filter(result => !result.error)
            .sort((left, right) => middle(right, 'gpu.percentAt60') - middle(left, 'gpu.percentAt60'))
            .forEach((result) => {
                const small = profiles.laptop.results[result.scenario.id];
                const smallShare = middle(small, 'gpu.percentAt60');
                const largeShare = middle(result, 'gpu.percentAt60');
                push(`| ${result.scenario.label} | ${fixed(smallShare, 1)}% | ${fixed(largeShare, 1)}% | ${smallShare ? fixed(largeShare / smallShare, 1) : '—'} | ${fixed(middle(result, 'frames.perSecond'), 0)} | ${fixed(middle(result, 'videoMemoryMb'), 0)} | ${disturbedWords(result) || (small?.disturbed ? '小畫面那次受打擾' : '')} |`);
            });
        push('');
    }

    // Where the long frames went.
    const withLongFrames = measured.flatMap(name => Object.values(profiles[name].results))
        .filter(result => !result.error && result.longFrameScripts?.length);
    if (withLongFrames.length) {
        push('## 長幀裡最費時間的指令碼', '', '只列出現過長幀（一幀超過 50 毫秒）的畫面。時間是三遍加起來的毫秒；函式名來自沒壓縮的建置。', '');
        push('| 畫面 | 檔 | 函式 @ 文件 | 次數 | 指令碼毫秒 | 其中被迫做樣式和佈局的毫秒 |', '| --- | --- | --- | --- | --- | --- |');
        withLongFrames.forEach((result) => {
            result.longFrameScripts.slice(0, 3).forEach((script) => {
                push(`| ${result.scenario.label} | ${result.profile} | \`${script.name}\` | ${script.count} | ${fixed(script.durationMs, 0)} | ${fixed(script.forcedStyleAndLayoutMs, 0)} |`);
            });
        });
        push('');
    }

    push('## 這張表沒量到的', '');
    push('- 顯示卡自己畫一幀用多久。量到的是它被占了百分之几，佔用很低時這個讀數不準。');
    push('- 真實的 60 Hz 屏幕。這裡每秒出的幀比 60 多，所以一句歌詞開始時只做一次的活，攤到每一幀上比 60 Hz 時少；表裡給的是 60 Hz 時的下限和實際幀率下量到的數，真正的數在兩者之間。');
    push('- 應用裡樣式外面那一圈：底部控制條和進度條、標題欄、主頁、面板、提示、整個 App 元件跟著每句歌詞重畫。清單在 `dev/perf/README.md`。');
    push('- 網路字型（量的時候不許連外網，中文襯線字型用的是系統裡的替代字型）。');
    push('');

    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    fs.writeFileSync(outFile, `${lines.join('\n')}\n`);
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const [dataDir, outFile, ...rest] = process.argv.slice(2);
    if (!dataDir || !outFile) {
        console.error('[perf] usage: node dev/perf/report.mjs <results folder> <table.md> [--heading "<text>"]');
        process.exit(1);
    }
    const headingAt = rest.indexOf('--heading');
    writeReport(path.resolve(dataDir), path.resolve(outFile), { heading: headingAt >= 0 ? rest[headingAt + 1] : undefined });
    console.log(`[perf] table written to ${path.resolve(outFile)}`);
}
