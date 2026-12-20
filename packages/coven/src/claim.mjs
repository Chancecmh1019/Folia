import crypto from 'node:crypto';
import { catalogueLabel } from './catalogue.mjs';
import { covenPath, gh, ghApiLines, isDryRun, nowIso, parseArgs, prLabel, readJson, requireSupervisor, saveState, splitList } from './common.mjs';
// packages/coven/src/claim.mjs
// `coven:` 認領協議（plan/coven-semi-auto-plan.md 第 4 節）：多位維護者各自跑監控 session 時，不處理同一條。
// 一條認領從頭到尾只用同一條評論，狀態變了就編輯它。判定只看維護者（OWNER、MEMBER、COLLABORATOR）發的評論，
// 按 claimId 而不是賬號區分，所以同一位維護者開兩個監控 session 也不會撞車。用法見 usage（coven claim --help）。
// 幹跑（狀態檔案 dryRun，或配置 hd0Confirmed 為 false）時評論只記在 .coven/state.json 的 dryComments 裡，GitHub 上什麼都不發。

export const usage = () => [
    'coven claim status                          范围里每条现在归谁（读认领评论）',
    'coven claim claim [--items <条目,…>]         认领空闲的条目：发评论 → 再读一次 → 输了就让出（D830）',
    'coven claim renew                           续租自己的认领；一小时内续过的只核对、不改评论',
    'coven claim set (--task <任务> | --items <条目,…>) --state <状态> [--pr <号>] [--code Dxxx]',
    '                                            改认领状态（一般由 coven state、coven pr 代劳）',
    'coven claim release                         释放所有没完成的认领（一般由 coven state finish 代劳）',
    '',
    `状态：${SETTABLE_STATES.join('、')}；blocked 要带 --code，working 要带 --pr。`,
    '加 --dry-run 只记在本地，不写 GitHub。',
].join('\n');

export const MAINTAINER_ASSOCIATIONS = new Set(['OWNER', 'MEMBER', 'COLLABORATOR']);
export const CLAIM_STATES = ['claimed', 'working', 'blocked', 'handed-off', 'released', 'done'];
/** coven claim set 能改成的狀態（轉交 handed-off 要指定接手人，v1 不支援）。 */
export const SETTABLE_STATES = ['claimed', 'working', 'blocked', 'released', 'done'];
/** 佔著條目的狀態：租約內別人不能接。 */
export const ACTIVE_STATES = new Set(['claimed', 'working', 'blocked', 'handed-off']);

const MARKER = /<!--\s*coven:v1\s+(\{[\s\S]*?\})\s*-->/;
const FIRST_LINE = /^coven:\s*(claimed|working|blocked|handed-off|released|done)\b(.*)$/i;
/** 手寫認領首行裡的條目：適配層給了 key 的樣子（itemKeyPattern）就按它認，否則認反引號包起來的第一個 token。 */
const BACKTICKED = /`([^`\s]+)`/;
const ACTION_LABELS = { refactor: '重构', 'issue-to-pr': 'issue → PR', sort: '分拣', fix: '就地修复', rewrite: '重写', issue: 'Aeolian Composer · issue', review: 'Aeolian Composer · PR 评审' };

/**
 * 一條有效的認領（從評論裡讀出來的）。
 * @typedef {{ commentId: number|string, author: string, createdAt: string, state: string, owner: string, claimId: string, item: string,
 *   action: string|null, scope: string|null, leaseUntil: string, pr: number|string|null, code: string|null,
 *   takeover: { owner: string, claimId: string } | null, manual: boolean }} Claim
 * @typedef {{ item: string, status: 'free'|'held'|'done', holder: Claim|null, conflicts: Claim[], expired: Claim[] }} ClaimResolution
 */

export const newClaimId = () => crypto.randomBytes(4).toString('hex').slice(0, 6);

const timeOf = value => Date.parse(value);

/**
 * 讀一條評論。不是 `coven:` 開頭的返回 null；是的話返回認領，格式不對的帶 problem。
 * 沒有隱藏標記的（維護者手寫的 `coven: claimed @自己`）按首行解析，租約從最後編輯時間起算。
 * @param {{ id: number|string, author: string, association: string, createdAt: string, updatedAt?: string, body: string }} comment
 * @param {{ leaseHours: number, defaultItem?: string | null, itemPattern?: RegExp | null }} options
 */
export function parseClaimComment(comment, { leaseHours, defaultItem = null, itemPattern = null }) {
    const body = String(comment.body ?? '').replace(/\r\n/g, '\n');
    const firstLine = body.trimStart().split('\n')[0].trim();
    const line = FIRST_LINE.exec(firstLine);
    if (!/^coven:/i.test(firstLine)) return null;
    const base = { commentId: comment.id, author: comment.author, createdAt: comment.createdAt };
    const fallbackLease = new Date(timeOf(comment.updatedAt ?? comment.createdAt) + leaseHours * 3600_000).toISOString();
    const marker = MARKER.exec(body);
    if (marker) {
        let data;
        try {
            data = JSON.parse(marker[1]);
        } catch {
            return { ...base, problem: '隐藏标记不是合法的 JSON' };
        }
        if (!CLAIM_STATES.includes(data.state)) return { ...base, problem: `不认识的状态 ${data.state}` };
        const item = data.item ?? defaultItem;
        if (!item) return { ...base, problem: '标记里没有 item' };
        const leaseUntil = data.leaseUntil && !Number.isNaN(timeOf(data.leaseUntil)) ? data.leaseUntil : fallbackLease;
        return {
            ...base,
            state: data.state,
            owner: data.owner ?? comment.author,
            claimId: String(data.claimId ?? `comment-${comment.id}`),
            item,
            action: data.action ?? null,
            scope: data.scope ?? null,
            leaseUntil,
            pr: data.pr ?? null,
            code: data.code ?? null,
            takeover: data.takeover ?? null,
            manual: false,
        };
    }
    if (!line) return { ...base, problem: '首行不是 coven: <状态> @维护者' };
    const mentions = [...line[2].matchAll(/@([\w-]+)/g)].map(match => match[1]);
    const prMatch = /PR #(\d+)/.exec(line[2]);
    const state = line[1].toLowerCase();
    const item = defaultItem ?? (itemPattern ? itemPattern.exec(line[2])?.[0] : null) ?? BACKTICKED.exec(line[2])?.[1] ?? null;
    if (!item) return { ...base, problem: '手写的认领没写条目' };
    return {
        ...base,
        state,
        // handed-off 寫成 @甲 → @乙，接手的是最後一個
        owner: (state === 'handed-off' ? mentions.at(-1) : mentions[0]) ?? comment.author,
        claimId: `comment-${comment.id}`,
        item,
        action: null,
        scope: null,
        leaseUntil: fallbackLease,
        pr: prMatch ? Number(prMatch[1]) : null,
        code: /\((D\d{3})\)/.exec(line[2])?.[1] ?? null,
        takeover: null,
        manual: true,
    };
}

/** 先按評論建立時間，同一秒的按評論 id（GitHub 的評論 id 遞增；幹跑的模擬評論排在真評論後面）。 */
function compareComments(a, b) {
    const byTime = timeOf(a.createdAt) - timeOf(b.createdAt);
    if (byTime !== 0) return byTime;
    const numberA = typeof a.id === 'number' ? a.id : Number.POSITIVE_INFINITY;
    const numberB = typeof b.id === 'number' ? b.id : Number.POSITIVE_INFINITY;
    return numberA !== numberB ? numberA - numberB : String(a.id).localeCompare(String(b.id));
}

/**
 * 認領判定（純函式）：輸入一個 issue 上的全部評論，輸出每個條目歸誰。
 * - 只認維護者的評論，別人發的 `coven:` 評論記進 ignored（D831）。
 * - 有 done 的條目算完成。
 * - 被別的認領在 takeover 裡點名接手的，視為讓出（過期後又續租也不算數）。
 * - 租約內的有效認領裡，評論建立得最早的持有條目，其餘記進 conflicts（D830）。
 * - 租約過期的記進 expired（D832），條目算空閒。
 * @param {Array<{ id: number|string, author: string, association: string, createdAt: string, updatedAt?: string, body: string }>} comments
 * @param {{ now: number|string, leaseHours: number, defaultItem?: string|null, itemPattern?: RegExp|null }} options
 * @returns {{ items: Map<string, ClaimResolution>, ignored: Array<{ code: string|null, commentId: number|string, author: string, reason: string }> }}
 */
export function resolveClaims(comments, { now, leaseHours, defaultItem = null, itemPattern = null }) {
    const nowMs = typeof now === 'number' ? now : timeOf(now);
    const ignored = [];
    /** @type {Claim[]} */
    const claims = [];
    for (const comment of [...comments].sort(compareComments)) {
        const claim = parseClaimComment(comment, { leaseHours, defaultItem, itemPattern });
        if (!claim) continue;
        if (!MAINTAINER_ASSOCIATIONS.has(String(comment.association).toUpperCase())) {
            ignored.push({ code: 'D831', commentId: comment.id, author: comment.author, reason: '不是维护者发的 coven: 评论' });
            continue;
        }
        if ('problem' in claim) {
            ignored.push({ code: null, commentId: comment.id, author: comment.author, reason: claim.problem });
            continue;
        }
        claims.push(claim);
    }
    const superseded = new Set(claims.filter(claim => claim.state !== 'released' && claim.takeover?.claimId).map(claim => `${claim.item}\u0000${claim.takeover.claimId}`));
    const byItem = new Map();
    for (const claim of claims) {
        if (!byItem.has(claim.item)) byItem.set(claim.item, []);
        byItem.get(claim.item).push(claim);
    }
    const items = new Map();
    for (const [item, list] of byItem) {
        const done = list.find(claim => claim.state === 'done');
        if (done) {
            items.set(item, { item, status: 'done', holder: done, conflicts: [], expired: [] });
            continue;
        }
        const active = list.filter(claim => ACTIVE_STATES.has(claim.state) && !superseded.has(`${item}\u0000${claim.claimId}`));
        const live = active.filter(claim => timeOf(claim.leaseUntil) > nowMs);
        const expired = active.filter(claim => timeOf(claim.leaseUntil) <= nowMs);
        const [holder = null, ...conflicts] = live;
        items.set(item, { item, status: holder ? 'held' : 'free', holder, conflicts, expired });
    }
    return { items, ignored };
}

export const resolutionOf = (resolved, item) => resolved.items.get(item) ?? { item, status: 'free', holder: null, conflicts: [], expired: [] };

function formatLease(iso, { timeZone, timeZoneLabel }) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone, month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
        .formatToParts(new Date(iso)).map(part => [part.type, part.value]));
    return `${parts.month}-${parts.day} ${parts.hour}:${parts.minute}（${timeZoneLabel}）`;
}

/**
 * 認領評論的正文：一行給人看的，加一個給指令碼讀的隱藏標記。只寫賬號、代號（作品號，分進任務後是任務號）、動作、條目、範圍名、租約，
 * 不寫本機路徑、主機名、session id、花費。
 */
export function renderClaimComment(claim, config) {
    const action = ACTION_LABELS[claim.action] ?? claim.action ?? '';
    const catalogue = catalogueLabel(claim);
    const subject = `${catalogue ? `${catalogue} · ` : ''}${action} \`${claim.item}\``.trim();
    const lease = `租约至 ${formatLease(claim.leaseUntil, config)}`;
    const takeover = claim.takeover ? ` · 接手 @${claim.takeover.owner} 的过期认领` : '';
    const head = {
        claimed: `coven: claimed @${claim.owner} · ${subject} · ${lease}${takeover}`,
        working: `coven: working @${claim.owner} (${prLabel(claim.pr)}) · ${subject} · ${lease}`,
        blocked: `coven: blocked @${claim.owner} (${claim.code}) · ${subject} · ${lease}`,
        'handed-off': `coven: handed-off @${claim.from} → @${claim.owner} · ${subject} · ${lease}`,
        released: `coven: released @${claim.owner} · ${subject}`,
        done: `coven: done @${claim.owner} · ${subject}${claim.pr ? ` (${prLabel(claim.pr)})` : ''}`,
    }[claim.state];
    if (!head) throw new Error(`不认识的认领状态 ${claim.state}`);
    const marker = {
        state: claim.state, owner: claim.owner, claimId: claim.claimId, item: claim.item, action: claim.action ?? null,
        scope: claim.scope ?? null, ...(claim.run ? { run: claim.run } : {}), ...(claim.task ? { task: claim.task } : {}), leaseUntil: claim.leaseUntil,
        ...(claim.pr ? { pr: claim.pr } : {}), ...(claim.code ? { code: claim.code } : {}),
        ...(claim.from ? { from: claim.from } : {}), ...(claim.takeover ? { takeover: claim.takeover } : {}),
    };
    return `${head}\n<!-- coven:v1 ${JSON.stringify(marker)} -->`;
}

// ---- 讀寫 GitHub（真跑走 gh，幹跑記在狀態檔案裡） ----

const COMMENT_JQ = '.[] | {id, author: .user.login, association: .author_association, createdAt: .created_at, updatedAt: .updated_at, body}';

/** 評論的讀寫介面。幹跑時寫只進 state.dryComments，讀是“真評論（如果有跟蹤 issue）+ 模擬評論”。 */
export function githubIo(state, config, { dryRun, readRemote = true, persist = () => {} }) {
    // 每寫一次 GitHub 就落盤：中途出錯時，已經發出去的評論在狀態檔案裡有記錄，重跑能認回來
    const log = (entry) => {
        state.github.push({ at: nowIso(), dryRun, ...entry });
        persist();
    };
    return {
        dryRun,
        persist,
        list(issue) {
            const remote = readRemote && issue ? ghApiLines(`repos/${config.repo}/issues/${issue}/comments`, COMMENT_JQ) : [];
            return [...remote, ...state.dryComments.filter(comment => comment.issue === issue)];
        },
        create(issue, body) {
            if (dryRun) {
                const at = nowIso();
                const comment = { id: `dry-${state.dryComments.length + 1}`, issue, author: state.owner, association: 'OWNER', createdAt: at, updatedAt: at, body };
                state.dryComments.push(comment);
                log({ action: 'comment.create', issue, commentId: comment.id });
                return comment;
            }
            const created = JSON.parse(gh(['api', '-X', 'POST', `repos/${config.repo}/issues/${issue}/comments`, '-f', `body=${body}`]));
            log({ action: 'comment.create', issue, commentId: created.id, url: created.html_url });
            return { id: created.id, createdAt: created.created_at };
        },
        edit(issue, commentId, body) {
            if (dryRun) {
                const comment = state.dryComments.find(entry => entry.id === commentId);
                if (comment) Object.assign(comment, { body, updatedAt: nowIso() });
            } else {
                gh(['api', '-X', 'PATCH', `repos/${config.repo}/issues/comments/${commentId}`, '-f', `body=${body}`]);
            }
            log({ action: 'comment.edit', issue, commentId });
        },
    };
}

/** 條目的認領評論發在哪：issue / PR 條目發在它自己那裡，基線和 lint 條目發在跟蹤 issue 上。 */
export function claimTargetOf(item, state) {
    const own = /^(?:issue|pr):(\d+)$/.exec(item);
    return own ? Number(own[1]) : state.trackingIssue;
}

const leaseFrom = (nowMs, hours) => new Date(nowMs + hours * 3600_000).toISOString();

/**
 * 認領一批條目：讀一次 → 空閒的逐條發認領 → 再讀一次 → 輸掉的（更早的有效認領出現了）編輯成 released。
 * 已經是自己（同一個 claimId）持有的跳過；別人持有的、已完成的記進 skipped。
 * @returns {{ won: string[], skipped: Array<{ item: string, reason: string, holder?: object }> }}
 */
export function claimItems({ keys, state, config, io, now = Date.now(), itemPattern = null }) {
    const won = [];
    const skipped = [];
    const posted = [];
    const byIssue = groupByTarget(keys, state, io.dryRun);
    for (const [issue, itemKeys] of byIssue) {
        const before = resolveClaims(io.list(issue), { now, leaseHours: config.leaseHours, defaultItem: defaultItemOf(issue, itemKeys), itemPattern });
        for (const key of itemKeys) {
            const mine = state.items[key];
            const resolution = resolutionOf(before, key);
            if (resolution.status === 'done') {
                skipped.push({ item: key, reason: '已完成', holder: resolution.holder });
                continue;
            }
            if (resolution.status === 'held') {
                if (mine?.claimId && resolution.holder.claimId === mine.claimId) {
                    // 上次發出評論後沒來得及記下評論 id（中途出錯）：按 claimId 認回來
                    if (!mine.commentId) Object.assign(mine, { commentId: resolution.holder.commentId, issue, claim: { state: resolution.holder.state } });
                    won.push(key);
                } else skipped.push({ item: key, reason: `@${resolution.holder.owner} 持有到 ${resolution.holder.leaseUntil}`, holder: resolution.holder });
                continue;
            }
            const expired = resolution.expired[0];
            const claim = {
                state: 'claimed', owner: state.owner, claimId: newClaimId(), item: key, action: mine?.action ?? 'refactor', scope: state.scope, run: state.run, task: mine?.task ?? null,
                leaseUntil: leaseFrom(now, config.leaseHours),
                ...(expired ? { takeover: { owner: expired.owner, claimId: expired.claimId } } : {}),
            };
            // 先把 claimId 落盤再發評論：發出去之後出錯，重跑時能按 claimId 認回這條評論，不會留下佔 12 小時的孤兒認領
            // 發出去之前記成 pending：評論真沒發出去的話，規劃、匯入、續租都不會把它當成已認領
            state.items[key] = { ...mine, claimId: claim.claimId, commentId: null, issue, claim: { state: 'pending' }, takeover: claim.takeover ?? null };
            io.persist?.();
            const comment = io.create(issue, renderClaimComment(claim, config));
            state.items[key].commentId = comment.id;
            state.items[key].claim = { state: 'claimed' };
            posted.push({ issue, key, claim });
        }
    }
    // 再讀一次：兩邊同時認領時，評論建立得早的贏
    for (const [issue, entries] of groupPosted(posted)) {
        const after = resolveClaims(io.list(issue), { now, leaseHours: config.leaseHours, defaultItem: defaultItemOf(issue, entries.map(entry => entry.key)), itemPattern });
        for (const { key, claim } of entries) {
            const holder = resolutionOf(after, key).holder;
            if (holder?.claimId === claim.claimId) {
                won.push(key);
                continue;
            }
            io.edit(issue, state.items[key].commentId, renderClaimComment({ ...claim, state: 'released' }, config));
            state.items[key].claim = { state: 'released' };
            skipped.push({ item: key, reason: holder ? `D830：@${holder.owner} 的认领更早，已让出` : 'D830：再读时没看到自己的认领，已让出', holder });
        }
    }
    return { won, skipped };
}

function groupByTarget(keys, state, dryRun) {
    const groups = new Map();
    for (const key of keys) {
        const issue = claimTargetOf(key, state);
        if (!issue && !dryRun) throw new Error('配置里没有 trackingIssue：不属于某个 issue 或 PR 的条目，认领要发在跟踪 issue 上');
        if (!groups.has(issue)) groups.set(issue, []);
        groups.get(issue).push(key);
    }
    return groups;
}

function groupPosted(posted) {
    const groups = new Map();
    for (const entry of posted) {
        if (!groups.has(entry.issue)) groups.set(entry.issue, []);
        groups.get(entry.issue).push(entry);
    }
    return groups;
}

/** issue / PR 條目上手寫的認領不用寫條目；跟蹤 issue 上的要寫。 */
const defaultItemOf = (issue, keys) => (keys.length === 1 && /^(?:issue|pr):/.test(keys[0]) ? keys[0] : null);

/**
 * 改自己的認領：續租（state 不變、租約往後推）或換狀態（working / blocked / done / released）。
 * 改之前先判定一次：條目已經不歸自己（被接手、被更早的認領佔了）就不改，記進 lost。
 * 只續租、不換狀態時，一小時內續過（或改過狀態）的不再改評論，記進 fresh：監控 session 每次被喚醒都續租，
 * 每次都編輯的話，評論的編輯歷史和審計日誌全是噪音（Op. 1：33 分鐘編輯了 9 次，5 次只是續租，最近兩次只隔 16 秒）。
 * 只跳過剛續過的，續租之後租約總還剩 leaseHours 減一小時以上：監控 session 等維護者一晚上，認領也不會提前過期。
 * @returns {{ updated: string[], lost: Array<{ item: string, holder: Claim|null }>, fresh: string[] }}
 */
export function updateClaims({ keys, state, config, io, change = {}, now = Date.now(), itemPattern = null }) {
    const updated = [];
    const lost = [];
    const fresh = [];
    const renewOnly = Object.keys(change).length === 0;
    const leaseMs = config.leaseHours * 3600_000;
    const freshAbove = leaseMs - Math.min(3600_000, leaseMs / 2);
    const relevant = keys.filter(key => state.items[key]?.commentId && ACTIVE_STATES.has(state.items[key].claim?.state));
    for (const [issue, itemKeys] of groupByTarget(relevant, state, io.dryRun)) {
        const resolved = resolveClaims(io.list(issue), { now, leaseHours: config.leaseHours, defaultItem: defaultItemOf(issue, itemKeys), itemPattern });
        const revived = [];
        for (const key of itemKeys) {
            const mine = state.items[key];
            const resolution = resolutionOf(resolved, key);
            const holder = resolution.holder;
            // 自己的租約過期了、也沒人接手（監控 session 停了一晚）：原地續上，不另發一條評論
            const ownExpired = !holder && resolution.expired.some(claim => claim.claimId === mine.claimId);
            if (holder?.claimId !== mine.claimId && !ownExpired) {
                lost.push({ item: key, holder });
                continue;
            }
            if (renewOnly && holder && timeOf(holder.leaseUntil) - now > freshAbove) {
                fresh.push(key);
                continue;
            }
            const next = { ...mine.claim, ...change };
            if (ownExpired && ACTIVE_STATES.has(next.state)) revived.push(key);
            const claim = {
                state: next.state, owner: state.owner, claimId: mine.claimId, item: key, action: mine.action ?? 'refactor', scope: state.scope, run: state.run, task: mine.task ?? null,
                leaseUntil: leaseFrom(now, config.leaseHours), pr: next.pr ?? null, code: next.state === 'blocked' ? next.code : null,
                ...(mine.takeover ? { takeover: mine.takeover } : {}),
            };
            io.edit(issue, mine.commentId, renderClaimComment(claim, config));
            mine.claim = { state: claim.state, ...(claim.pr ? { pr: claim.pr } : {}), ...(claim.code ? { code: claim.code } : {}) };
            updated.push(key);
        }
        if (revived.length === 0) continue;
        // 續上之後再讀一次：同一時間有人點名接手了它，就讓出
        const after = resolveClaims(io.list(issue), { now, leaseHours: config.leaseHours, defaultItem: defaultItemOf(issue, itemKeys), itemPattern });
        for (const key of revived) {
            const mine = state.items[key];
            const holder = resolutionOf(after, key).holder;
            if (holder?.claimId === mine.claimId) continue;
            const claim = { state: 'released', owner: state.owner, claimId: mine.claimId, item: key, action: mine.action ?? 'refactor', scope: state.scope, run: state.run, task: mine.task ?? null, leaseUntil: leaseFrom(now, config.leaseHours) };
            io.edit(issue, mine.commentId, renderClaimComment(claim, config));
            mine.claim = { state: 'released' };
            updated.splice(updated.indexOf(key), 1);
            lost.push({ item: key, holder });
        }
    }
    return { updated, lost, fresh };
}

/**
 * 這些條目裡，現在不歸這個監控 session（claimId）持有的。開 PR、推送之前先查。
 * @returns {Array<{ item: string, holder: Claim|null }>}
 */
export function unheldItems({ keys, state, config, io, now = Date.now(), itemPattern = null }) {
    const result = [];
    for (const [issue, itemKeys] of groupByTarget(keys, state, io.dryRun)) {
        const resolved = resolveClaims(io.list(issue), { now, leaseHours: config.leaseHours, defaultItem: defaultItemOf(issue, itemKeys), itemPattern });
        for (const key of itemKeys) {
            const holder = resolutionOf(resolved, key).holder;
            if (!state.items[key]?.claimId || holder?.claimId !== state.items[key].claimId) result.push({ item: key, holder });
        }
    }
    return result;
}

/** 一個任務（planner 分的組）包含的條目。 */
export const keysOfTask = (state, task) => Object.keys(state.items).filter(key => state.items[key].task === task);

// ---- 命令行 ----

function printStatus(state, config, io, itemPattern) {
    const keys = Object.keys(state.items);
    for (const [issue, itemKeys] of groupByTarget(keys, state, io.dryRun)) {
        const resolved = resolveClaims(io.list(issue), { now: Date.now(), leaseHours: config.leaseHours, defaultItem: defaultItemOf(issue, itemKeys), itemPattern });
        for (const note of resolved.ignored) console.log(`  忽略评论 ${note.commentId}（@${note.author}）：${note.code ? `${note.code} ` : ''}${note.reason}`);
        for (const key of itemKeys) {
            const resolution = resolutionOf(resolved, key);
            const holder = resolution.holder;
            const mine = holder && holder.claimId === state.items[key].claimId ? '（我）' : '';
            const who = holder ? `@${holder.owner}${mine} ${holder.state}${holder.pr ? ` ${prLabel(holder.pr)}` : ''}，租约至 ${formatLease(holder.leaseUntil, config)}` : '';
            console.log(`${resolution.status.padEnd(5)} ${key} ${who}`);
            for (const conflict of resolution.conflicts) console.log(`      D830 冲突：@${conflict.owner}（${conflict.claimId}）`);
            for (const expired of resolution.expired) console.log(`      D832 过期：@${expired.owner}（${expired.claimId}）`);
        }
    }
}

export async function run(host, argv) {
    const { root, config, adapter } = host;
    const itemPattern = adapter.itemKeyPattern ?? null;
    const { positional, options } = parseArgs(argv, ['dry-run'], ['items', 'task', 'state', 'pr', 'code']);
    const command = positional[0];
    const state = requireSupervisor(root);
    const dryRun = Boolean(options['dry-run']) || isDryRun(state, config);
    const io = githubIo(state, config, { dryRun, readRemote: Boolean(state.trackingIssue), persist: () => saveState(root, state) });
    const scope = readJson(covenPath(root, 'scopes', `${state.scope}.json`));
    const scopeKeys = scope.items.map(item => item.key);
    if (command === 'status') {
        printStatus(state, config, io, itemPattern);
        return;
    }
    if (command === 'claim') {
        const keys = options.items ? splitList(options.items) : scopeKeys;
        const unknown = keys.filter(key => !scopeKeys.includes(key));
        if (unknown.length > 0) throw new Error(`这些条目不在范围 ${state.scope} 里：${unknown.join('，')}`);
        for (const key of keys) state.items[key] ??= { action: scope.items.find(item => item.key === key).action, risk: scope.items.find(item => item.key === key).risk };
        const { won, skipped } = claimItems({ keys, state, config, io, itemPattern });
        saveState(root, state);
        console.log(`${dryRun ? '[干跑] ' : ''}认领到 ${won.length} 条，跳过 ${skipped.length} 条。`);
        for (const entry of skipped) console.log(`  跳过 ${entry.item}：${entry.reason}`);
        return;
    }
    const pick = () => (options.task ? keysOfTask(state, options.task) : options.items ? splitList(options.items) : Object.keys(state.items));
    if (command === 'set' && !options.task && !options.items) throw new Error('set 要写明改哪些：--task <任务> 或 --items <条目,…>');
    if (command === 'renew' || command === 'release' || command === 'set') {
        const change = command === 'release' ? { state: 'released' }
            : command === 'set' ? { state: options.state, ...(options.pr ? { pr: Number(options.pr) } : {}), ...(options.code ? { code: options.code } : {}) }
                : {};
        if (command === 'set' && !SETTABLE_STATES.includes(change.state)) throw new Error(`--state 只能是 ${SETTABLE_STATES.join('、')}`);
        if (change.state === 'blocked' && !change.code) throw new Error('blocked 要带 --code（D810–D813 等）');
        if (change.state === 'working' && !change.pr) throw new Error('working 要带 --pr');
        const { updated, lost, fresh } = updateClaims({ keys: pick(), state, config, io, change, itemPattern });
        saveState(root, state);
        console.log(`${dryRun ? '[干跑] ' : ''}改了 ${updated.length} 条认领${fresh.length > 0 ? `；${fresh.length} 条一小时内续过，没动评论` : ''}。`);
        for (const entry of lost) console.log(`  D830 ${entry.item} 已经不归这个监控 session：${entry.holder ? `@${entry.holder.owner} 持有` : '没有有效认领'}。停掉这条的工作，告诉维护者。`);
        return;
    }
    throw new Error(`用法：\n${usage()}`);
}
