'use strict';

// HiFi 主程序的錯誤碼：建帶碼的 Error、認碼，給日誌用的說明去掉查詢串，把 mpv 的日誌行和 end-file 歸到錯誤碼。

/** 和 src/types/hifi.ts 的 HifiErrorCode 成員一致；主程序只回傳碼，文案在渲染端。 */
const HIFI_ERROR_CODES = Object.freeze([
    'MPV_NOT_FOUND',
    'MPV_TOO_OLD',
    'MPV_SPAWN_FAILED',
    'MPV_CRASHED',
    'IPC_TIMEOUT',
    'CIRCUIT_OPEN',
    'DEVICE_BUSY',
    'DEVICE_UNAVAILABLE',
    'SOURCE_UNREACHABLE',
    'SOURCE_REJECTED',
    'FORMAT_UNSUPPORTED',
    'LOAD_FAILED',
    'INVALID_REQUEST',
    'UNSUPPORTED_PLATFORM',
    'INSTALL_FAILED',
    'INSTALL_CHECKSUM_MISMATCH',
    'INSTALL_CANCELLED',
    'UNKNOWN',
]);

const MAX_DETAIL_CHARS = 300;

// 獨佔裝置被別的程式佔著：WASAPI 的 AUDCLNT_E_DEVICE_IN_USE、ALSA hw 的 EBUSY、CoreAudio 的 hog mode。
const DEVICE_BUSY_PATTERN = /AUDCLNT_E_DEVICE_IN_USE|Device or resource busy|device (is )?(busy|in use)|exclusive mode.*(busy|in use|denied)|hog ?mode/i;
// PipeWire / PulseAudio 的流連不上輸出節點（別的流獨佔著它、節點沒了）：mpv 不報錯，丟幀快進到結尾，像是放完了。
const STREAM_LOST_PATTERN = /no target node available|Stream in error state|dropping frame due to pin disconnect/i;
// 上面那幾行出自這幾個模組（丟幀那行記在 ao 名下）。
const STREAM_LOST_PREFIX = /^ao(\/(pipewire|pulse))?$/;
// 只有報失敗的級別才算數；我們只訂閱了 warn 以上，這裡再擋一次 info / v / debug。
const FAILURE_LOG_LEVELS = new Set(['fatal', 'error', 'warn']);
const FORMAT_UNSUPPORTED_PATTERN = /unrecognized file format|no audio or video data played|Failed to recognize/i;

const isHifiErrorCode = value => typeof value === 'string' && HIFI_ERROR_CODES.includes(value);

/** 只給日誌的說明：去掉 URL 的使用者資訊、查詢串和片段（Navidrome 的 stream 地址在查詢串裡帶 u/t/s），合併空白，最多 300 字。 */
const sanitizeDetail = text => {
    if (text === null || text === undefined) return '';
    const raw = text instanceof Error ? text.message : String(text);
    return raw
        .replace(/\/\/[^\s/?#@]*@/g, '//')
        .replace(/[?#][^\s"'<>]*/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_DETAIL_CHARS);
};

/** 帶錯誤碼的 Error：`.code` 是 HifiErrorCode（認不出的碼記作 UNKNOWN），`.hifiDetail` 是去敏後的說明。 */
const createHifiError = (code, detail) => {
    const errorCode = isHifiErrorCode(code) ? code : 'UNKNOWN';
    const hifiDetail = sanitizeDetail(detail);
    const error = new Error(hifiDetail ? `${errorCode}: ${hifiDetail}` : errorCode);
    error.code = errorCode;
    if (hifiDetail) error.hifiDetail = hifiDetail;
    return error;
};

const toHifiErrorCode = (error, fallback = 'UNKNOWN') => {
    if (isHifiErrorCode(error)) return error;
    if (error && isHifiErrorCode(error.code)) return error.code;
    return isHifiErrorCode(fallback) ? fallback : 'UNKNOWN';
};

/** 這條 mpv log-message 說的是 PipeWire / PulseAudio 的流連不上輸出：mpv 這時照樣往下放，聲音全丟掉。 */
const isOutputStreamLost = line => {
    if (!line || typeof line.text !== 'string') return false;
    if (typeof line.level === 'string' && !FAILURE_LOG_LEVELS.has(line.level)) return false;
    return STREAM_LOST_PREFIX.test(typeof line.prefix === 'string' ? line.prefix : '') && STREAM_LOST_PATTERN.test(line.text);
};

/** 一條 mpv log-message 能說明的錯誤碼；目前只認出“裝置被佔用”（含流連不上輸出），其餘為 null。 */
const classifyLogLine = line => {
    if (!line || typeof line.text !== 'string') return null;
    if (typeof line.level === 'string' && !FAILURE_LOG_LEVELS.has(line.level)) return null;
    return DEVICE_BUSY_PATTERN.test(line.text) || isOutputStreamLost(line) ? 'DEVICE_BUSY' : null;
};

/**
 * end-file 的錯誤碼；reason 不是 error 時為 null。來源橋記下的錯（sourceErrorCode）優先，因為 mpv 只看得到
 * 127.0.0.1 斷了；音訊輸出起不來時看最近的日誌分清“被佔用”和“不可用”。fileError 也收 mpv 原樣的 file_error。
 */
const classifyEndFile = (endFile, recentLogLines = [], sourceErrorCode = null) => {
    if (!endFile || endFile.reason !== 'error') return null;
    if (isHifiErrorCode(sourceErrorCode)) return sourceErrorCode;
    const rawFileError = endFile.fileError ?? endFile.file_error;
    const fileError = typeof rawFileError === 'string' ? rawFileError : '';
    const lines = Array.isArray(recentLogLines) ? recentLogLines : [];
    if (/audio output initialization failed/i.test(fileError)) {
        return lines.some(line => classifyLogLine(line) === 'DEVICE_BUSY') ? 'DEVICE_BUSY' : 'DEVICE_UNAVAILABLE';
    }
    if (/loading failed/i.test(fileError)) return 'SOURCE_UNREACHABLE';
    if (FORMAT_UNSUPPORTED_PATTERN.test(fileError)) return 'FORMAT_UNSUPPORTED';
    if (lines.some(line => typeof line?.text === 'string' && FORMAT_UNSUPPORTED_PATTERN.test(line.text))) {
        return 'FORMAT_UNSUPPORTED';
    }
    return 'LOAD_FAILED';
};

module.exports = {
    HIFI_ERROR_CODES,
    isHifiErrorCode,
    createHifiError,
    toHifiErrorCode,
    sanitizeDetail,
    isOutputStreamLost,
    classifyLogLine,
    classifyEndFile,
};
