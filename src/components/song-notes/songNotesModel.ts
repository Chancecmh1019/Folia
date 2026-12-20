import type { SongResult } from '../../types';

// src/components/song-notes/songNotesModel.ts
// 歌曲的本地評論（來源 folium-compound#177 的「音樂筆記」模組，做進本體，計劃見 plan/music-notes-integration-plan.md）：
// 一首歌 = 歌這一層的一組標籤 + 一串評論。評論一條一條地寫，帶 at（秒）的就是時間軸註釋，在進度條上畫刻痕。
// 這裡是不碰資料庫的純函式：標籤怎麼規整、評論的上限、摘要怎麼算、兩種排序、時刻怎麼寫。單測直接測它們。

/** 一首歌最多幾個標籤、幾條評論；一條評論、一個標籤最多幾個字。 */
export const SONG_NOTE_MAX_TAGS = 32;
export const SONG_NOTE_MAX_COMMENTS = 1000;
export const SONG_NOTE_MAX_TEXT = 10_000;
export const SONG_NOTE_MAX_TAG_LENGTH = 64;

/** 一條評論。at 是掛在歌裡的位置（秒）；沒有 at 就是普通的正文。 */
export type SongNoteComment = {
    id: string;
    /** getPlaybackSongKey。 */
    songKey: string;
    text: string;
    at?: number;
    createdAt: number;
    editedAt?: number;
};

/** 卡片上顯示的那一條（不帶 songKey）。 */
export type SongNoteCommentPreview = Pick<SongNoteComment, 'id' | 'text' | 'at' | 'createdAt'>;

/** songs 表的一行：一首寫過評論或打過標籤的歌。標籤和評論都刪光了，這一行就刪掉。 */
export type SongNoteRow = {
    /** getPlaybackSongKey，主鍵。 */
    key: string;
    /** toStoredSongSnapshot：不在任何列表裡也能顯示、能播放。 */
    song: SongResult;
    /** 標籤的 key（規整後的小寫），按打上的先後；multiEntry 索引。 */
    tags: string[];
    /** 每個標籤是什麼時候打上的（標籤組裡按它排，第二階段用）。 */
    tagAddedAt: Record<string, number>;
    commentCount: number;
    timedCount: number;
    latestComment?: SongNoteCommentPreview;
    updatedAt: number;
};

/** tags 表的一行：一個標籤的寫法與它在所有標籤裡的先後。 */
export type SongNoteTag = {
    /** 規整後的小寫，主鍵。 */
    key: string;
    /** 第一次打上時的寫法（大小寫照使用者寫的）。 */
    name: string;
    order: number;
    createdAt: number;
};

/** 規整一個標籤：去掉開頭的 #、首尾空白，中間的空白併成一個，截到上限。規整完是空的返回 null。 */
export const normalizeTagName = (raw: string): string | null => {
    const name = raw.replace(/^[#＃\s]+/u, '').replace(/\s+/gu, ' ').trim();
    if (!name) return null;
    return Array.from(name).slice(0, SONG_NOTE_MAX_TAG_LENGTH).join('');
};

/** 標籤的 key：規整後轉小寫（「Rock」和「rock」是同一個標籤）。 */
export const tagKeyOf = (name: string): string => name.toLocaleLowerCase();

/** 規整評論的字：去掉首尾空白（中間的換行留著），截到上限。 */
export const normalizeCommentText = (raw: string): string => Array.from(raw.trim()).slice(0, SONG_NOTE_MAX_TEXT).join('');

/** 規整時刻：不是有限數、是負數的當沒有；保留一位小數。 */
export const normalizeCommentAt = (at: number | null | undefined): number | undefined => {
    if (typeof at !== 'number' || !Number.isFinite(at) || at < 0) return undefined;
    return Math.round(at * 10) / 10;
};

/** 一條評論能不能留下：有字，或者掛著時刻（圖釘按 Esc 只留一道刻痕，不寫字）。 */
export const isKeepableComment = (text: string, at: number | undefined): boolean => text.length > 0 || at !== undefined;

/** 按一串評論重算這首歌的摘要：幾條、幾條掛著時刻、最新的一條（有字的優先）。 */
export const summarizeComments = (comments: readonly SongNoteComment[]): Pick<SongNoteRow, 'commentCount' | 'timedCount' | 'latestComment'> => {
    let timedCount = 0;
    let latest: SongNoteComment | undefined;
    let latestWithText: SongNoteComment | undefined;
    for (const comment of comments) {
        if (comment.at !== undefined) timedCount += 1;
        if (!latest || comment.createdAt >= latest.createdAt) latest = comment;
        if (comment.text && (!latestWithText || comment.createdAt >= latestWithText.createdAt)) latestWithText = comment;
    }
    const pick = latestWithText ?? latest;
    return {
        commentCount: comments.length,
        timedCount,
        latestComment: pick ? { id: pick.id, text: pick.text, ...(pick.at !== undefined ? { at: pick.at } : {}), createdAt: pick.createdAt } : undefined,
    };
};

/** 兩種排序：按寫的時間（舊的在上，新寫的貼著輸入框）；按時間軸（掛著時刻的按時刻，沒掛的放在最後，按寫的時間）。 */
export type SongNoteSort = 'written' | 'timeline';

export const sortComments = (comments: readonly SongNoteComment[], sort: SongNoteSort): SongNoteComment[] => {
    const byWritten = (a: SongNoteComment, b: SongNoteComment) => a.createdAt - b.createdAt || a.id.localeCompare(b.id);
    if (sort === 'written') return [...comments].sort(byWritten);
    return [...comments].sort((a, b) => {
        if (a.at !== undefined && b.at !== undefined) return a.at - b.at || byWritten(a, b);
        if (a.at !== undefined) return -1;
        if (b.at !== undefined) return 1;
        return byWritten(a, b);
    });
};

/** 時刻寫成 mm:ss（一小時以上 h:mm:ss），和進度條上的時間同一種寫法。 */
export const formatNoteAt = (seconds: number): string => {
    const total = Math.max(0, Math.floor(seconds));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const rest = String(total % 60).padStart(2, '0');
    return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${String(minutes).padStart(2, '0')}:${rest}`;
};

/** 刻痕在進度條上的位置（0–1）：只隨歌長和評論變，不隨播放進度變。歌長未知、時刻超出歌長的不畫。 */
export const timelineMarks = (comments: readonly SongNoteComment[], duration: number): { id: string; at: number; ratio: number; text: string }[] => {
    if (!Number.isFinite(duration) || duration <= 0) return [];
    return comments
        .filter((comment): comment is SongNoteComment & { at: number } => comment.at !== undefined && comment.at <= duration)
        .sort((a, b) => a.at - b.at)
        .map(comment => ({ id: comment.id, at: comment.at, ratio: comment.at / duration, text: comment.text }));
};

/** 新評論的 id：時間加隨機，同一毫秒寫兩條也不撞。 */
export const newCommentId = (now = Date.now()): string => (
    `${now.toString(36)}-${(typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : Math.random().toString(36).slice(2)).slice(0, 12)}`
);
