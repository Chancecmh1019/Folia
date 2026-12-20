// dev/probes/libraryBehavior/probeLog.ts
// 行為探針的兩本賬：上游請求（假 provider、Navidrome 墊片）和宿主收到的回撥（播放、入隊、重新整理）。
// 用例只讀這兩本賬做語義斷言，所以 renderer 換成別的形態時同一批斷言仍然成立。

export type ProbeRequest = {
    seq: number;
    provider: string;
    op: string;
    target?: string;
    offset?: number;
    limit?: number;
    ids?: string[];
    outcome: 'ok' | 'error';
};

export type ProbeCallKind =
    | 'playSong'
    | 'openStagePlayer'
    | 'playAll'
    | 'addAllToQueue'
    | 'addSongToQueue'
    | 'addLocalSongToQueue'
    | 'addNavidromeSongsToQueue'
    | 'refreshUser'
    | 'refreshLocalSongs'
    | 'statusMessage'
    // 全域性 toast 通道（useStatusMessageStore）上出現的每一條：歌手頁的入隊提示、假佇列自己的提示都走它。
    | 'toast'
    // 以下幾種只有首頁探針會記：開啟集合（宿主收到的描述）、經由探針替身的服務呼叫、搜尋提交。
    | 'openCollection'
    | 'service'
    | 'searchCommitted'
    // 回到播放頁（宿主的 onBackToPlayer：bravais 左上角的隱藏式返回、首頁縫裡的「回到播放頁」）。
    | 'backToPlayer'
    // fb3：暫停 / 繼續（宿主的播放開關：正在播放的卡片上的播放鍵）與進入播放檢視（bravais 聚焦卡的「進入」）。
    | 'togglePlayback'
    | 'enterPlaybackView'
    // bravais 右下角工具面板：前往 Lattice（宿主的 onOpenLattice）、佇列洗牌 / 生成主題 / 音量預覽（牆面工具宿主 wallToolsHost）。
    | 'openLattice'
    | 'shuffleQueue'
    | 'generateTheme'
    | 'previewVolume'
    // 牆面工具宿主的其餘動作：前往播放頁、開啟設定與佇列編輯（佇列浮島用；ids 是歌的 playback key，detail 是下標 / 歌單名）。
    | 'openPlayer'
    | 'openSettings'
    | 'playQueueSong'
    | 'playQueueSongNext'
    | 'moveQueueSongToEnd'
    | 'removeQueueSong'
    | 'moveQueueSong'
    | 'clearQueue'
    | 'saveQueueAsPlaylist';

export type ProbeCall = {
    seq: number;
    kind: ProbeCallKind;
    /** 播放/入隊涉及的歌曲（playback key 或本地/Navidrome 原始 id）。 */
    ids: string[];
    /** playSong 的上下文佇列。 */
    queueIds?: string[];
    /** playAll：隨機播放（宿主拿到的是要打亂的那批，順序仍是原順序）。 */
    shuffle?: boolean;
    text?: string;
    /** statusMessage 的型別（success / info / error）；playSong 是否來自私人 FM。 */
    status?: string;
    isFm?: boolean;
    /** addAllToQueue：呼叫方要求靜默（不彈佇列自己的 toast）；假佇列實際收下的條數。 */
    suppressToast?: boolean;
    accepted?: number;
    /** openCollection：集合身份鍵；service：服務名。 */
    key?: string;
    /** openCollection 的描述摘要、service 的引數（都可 JSON 序列化）。 */
    detail?: unknown;
};

type ProbeLogState = {
    requests: ProbeRequest[];
    calls: ProbeCall[];
    version: number;
};

let state: ProbeLogState = { requests: [], calls: [], version: 0 };
let seq = 0;
const listeners = new Set<() => void>();

const publish = (next: Partial<ProbeLogState>) => {
    state = { ...state, ...next, version: state.version + 1 };
    listeners.forEach(listener => listener());
};

export const recordProbeRequest = (request: Omit<ProbeRequest, 'seq'>): void => {
    seq += 1;
    publish({ requests: [...state.requests, { ...request, seq }] });
};

export const recordProbeCall = (call: Omit<ProbeCall, 'seq'>): void => {
    seq += 1;
    publish({ calls: [...state.calls, { ...call, seq }] });
};

export const clearProbeRequests = (): void => publish({ requests: [] });
export const clearProbeCalls = (): void => publish({ calls: [] });
export const getProbeLog = (): ProbeLogState => state;

export const subscribeProbeLog = (listener: () => void): (() => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};
