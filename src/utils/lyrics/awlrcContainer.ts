// src/utils/lyrics/awlrcContainer.ts
// 解析洛雪音樂（LX Music）寫在 LRC 末尾的 `[awlrc:lrc:B64,tlrc:B64,rlrc:B64,awlrc:B64]` 容器。
// 四個鍵對應洛雪內部的 lyric / tlyric / rlyric / lxlyric，其中 lxlyric 是逐字歌詞。
// 洛雪匯出時會把原文、翻譯、羅馬音按 `\n\n` 依次拼成正文分塊（各塊時間戳都從頭重來）再附上本容器，
// 正文只是給不認識容器的播放器看的降級檢視，容器才是權威資料，因此命中容器時直接取容器、跳過正文。
// 參考：lx-music-desktop src/renderer/worker/download/lrcTool.ts

// Matches LX Music's own container probe (`/\[awlrc:(.+)\]/`) — unanchored, so the tag is found
// wherever the writer put it. Base64 payloads contain no `]`, so the greedy group stays inside the tag.
const AWLRC_CONTAINER_REGEX = /\[awlrc:(.+)\]/;
const CJK_SCRIPT_REGEX = /[\u3400-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/gu;
const LATIN_LETTER_REGEX = /[A-Za-z]/g;

export interface AwlrcContainerTracks {
    /** 洛雪 `lyric`：逐行原文，無逐字時軸。 */
    lrc?: string;
    /** 洛雪 `tlyric`：翻譯軌。 */
    tlrc?: string;
    /** 洛雪 `rlyric`：羅馬音軌；漢字音譯會在提取階段被丟棄，不會出現在這裡。 */
    rlrc?: string;
    /** 洛雪 `lxlyric`：逐字時軸軌，`[mm:ss.ms]<相對行首偏移ms,時長ms>text` 形式。 */
    awlrc?: string;
}

/** base64 解碼，相容 worker/瀏覽器（無 Buffer）與 Node 測試環境。 */
const decodeBase64Utf8 = (value: string): string => {
    let padded = value.trim();
    while (padded.length % 4 !== 0) {
        padded += '=';
    }

    if (typeof Buffer !== 'undefined') {
        return Buffer.from(padded, 'base64').toString('utf8');
    }

    return new TextDecoder('utf-8').decode(Uint8Array.from(atob(padded), char => char.charCodeAt(0)));
};

/**
 * `rlrc` 的語義在酷狗側不固定：日文歌放拉丁羅馬音，韓文歌放漢字諧音音譯（例：슬퍼하지마 -> 絲跑哈幾嗎）。
 * 音譯軌在本專案裡沒有承載位置——副字幕只有 translation/romanization 兩檔，掛上去會讓"羅馬音"標籤名不副實，
 * 因此直接丟棄。逐行判定會被原文夾帶的英文單詞幹擾，所以按整軌字元構成統計。
 */
const isHanTransliteration = (track: string): boolean => {
    const cjkCount = (track.match(CJK_SCRIPT_REGEX) || []).length;
    const latinCount = (track.match(LATIN_LETTER_REGEX) || []).length;
    return cjkCount > latinCount;
};

/**
 * 從 LRC 正文裡取出 `[awlrc:...]` 容器並解碼其中各軌。
 * 未命中容器、或所有軌都解碼失敗時返回 null，呼叫方應回退到常規 LRC 流程。
 */
export const extractAwlrcContainer = (content?: string): AwlrcContainerTracks | null => {
    const containerMatch = content?.match(AWLRC_CONTAINER_REGEX);
    if (!containerMatch) {
        return null;
    }

    const tracks: AwlrcContainerTracks = {};
    let decodedAny = false;

    for (const segment of containerMatch[1].split(',')) {
        const separatorIndex = segment.indexOf(':');
        if (separatorIndex <= 0) {
            continue;
        }

        const key = segment.slice(0, separatorIndex);
        if (key !== 'lrc' && key !== 'tlrc' && key !== 'rlrc' && key !== 'awlrc') {
            continue;
        }

        try {
            const decoded = decodeBase64Utf8(segment.slice(separatorIndex + 1));
            if (decoded.trim()) {
                tracks[key] = decoded;
                decodedAny = true;
            }
        } catch (error) {
            console.warn(`[awlrcContainer] Failed to decode "${key}" track:`, error);
        }
    }

    if (tracks.rlrc && isHanTransliteration(tracks.rlrc)) {
        delete tracks.rlrc;
    }

    return decodedAny ? tracks : null;
};
